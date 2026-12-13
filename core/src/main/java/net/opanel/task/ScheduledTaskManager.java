package net.opanel.task;

import com.cronutils.model.Cron;
import com.cronutils.model.CronType;
import com.cronutils.model.definition.CronDefinitionBuilder;
import com.cronutils.model.time.ExecutionTime;
import com.cronutils.parser.CronParser;
import net.opanel.OPanel;
import net.opanel.common.OPanelServer;
import net.opanel.exception.IllegalTaskCommandSyntaxException;
import net.opanel.exception.StorageWriteException;
import net.opanel.storage.Storage;
import net.opanel.storage.StorageKey;
import net.opanel.utils.Utils;

import java.time.Duration;
import java.time.ZonedDateTime;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.locks.ReentrantReadWriteLock;
import java.util.function.Consumer;

public class ScheduledTaskManager {
    private final OPanel plugin;
    private final List<ScheduledTask> tasks;
    private final Map<String, TaskFutureRef> taskFutureRefs = new HashMap<>();
    private boolean started;
    
    private final ReentrantReadWriteLock lock = new ReentrantReadWriteLock();
    private final ReentrantReadWriteLock.ReadLock readLock = lock.readLock();
    private final ReentrantReadWriteLock.WriteLock writeLock = lock.writeLock();

    private final ScheduledExecutorService executor = Executors.newScheduledThreadPool(
        Math.max(2, Runtime.getRuntime().availableProcessors() / 2)
    );
    private final CronParser cronParser = new CronParser(CronDefinitionBuilder.instanceDefinitionFor(CronType.UNIX));

    /** Future reference and identity token for one cron configuration */
    private static class TaskFutureRef {
        private ScheduledFuture<?> future;
    }

    @SuppressWarnings("unchecked")
    public ScheduledTaskManager(OPanel plugin) {
        this.plugin = plugin;
        tasks = new CopyOnWriteArrayList<>(
            (List<ScheduledTask>) Storage.get().getStoredData(StorageKey.SCHEDULED_TASKS)
        );
    }

    public void start() {
        writeLock.lock();
        try {
            if(started || executor.isShutdown()) return;

            for(ScheduledTask task : tasks) {
                Cron cron;
                try {
                    cron = cronParser.parse(task.getCron());
                } catch (IllegalArgumentException | NullPointerException e) {
                    plugin.logger.error("Skipping scheduled task '"+ task.getId() +"' because it has an invalid cron expression.");
                    continue;
                }
                scheduleTask(ExecutionTime.forCron(cron), task);
            }
            started = true;
        } finally {
            writeLock.unlock();
        }
    }

    // Should be called within write lock
    private void saveTasks(List<ScheduledTask> newTasks) throws StorageWriteException {
        Storage.get().setStoredData(StorageKey.SCHEDULED_TASKS, newTasks);
    }

    // Should be called within write lock
    private void updateStoredTask(ScheduledTask task, Consumer<ScheduledTask> update) throws StorageWriteException {
        ScheduledTask taskCopy = new ScheduledTask(
            task.getId(),
            task.getName(),
            task.getCron(),
            task.getCommands() == null ? null : new ArrayList<>(task.getCommands()),
            task.isEnabled()
        );
        update.accept(taskCopy);
        List<ScheduledTask> newTasks = new ArrayList<>(tasks);
        newTasks.set(newTasks.indexOf(task), taskCopy);
        saveTasks(newTasks);

        // Scheduled callbacks keep a reference to the original task.
        task.setName(taskCopy.getName());
        task.setCron(taskCopy.getCron());
        task.setCommands(taskCopy.getCommands());
        task.setEnabled(taskCopy.isEnabled());
    }

    // Should be called within write lock
    private void scheduleTask(ExecutionTime executionTime, ScheduledTask task) {
        TaskFutureRef existingFutureRef = taskFutureRefs.get(task.getId());
        if(existingFutureRef != null && existingFutureRef.future != null && !existingFutureRef.future.isDone()) {
            existingFutureRef.future.cancel(false);
        }

        TaskFutureRef futureRef = new TaskFutureRef();
        taskFutureRefs.put(task.getId(), futureRef);
        scheduleTask(executionTime, task, ZonedDateTime.now(), futureRef);
    }

    // Should be called within write lock
    private void scheduleTask(ExecutionTime executionTime, ScheduledTask task, ZonedDateTime after, TaskFutureRef futureRef) {
        // Prevent a stale callback from rescheduling a task
        // after its future reference was replaced or removed
        if(taskFutureRefs.get(task.getId()) != futureRef) return;

        Optional<ZonedDateTime> nextOptional = executionTime.nextExecution(after);
        if(nextOptional.isEmpty()) return;

        ZonedDateTime next = nextOptional.get();
        long timeout = Math.max(0, Duration.between(ZonedDateTime.now(), next).toNanos());
        
        futureRef.future = executor.schedule(() -> {
            OPanelServer server = plugin.getServer();
            if(server == null) return;

            List<String> commands;
            readLock.lock();
            try {
                // Only the current schedule can take a command snapshot.
                if(taskFutureRefs.get(task.getId()) != futureRef) return;

                commands = task.isEnabled() ? new ArrayList<>(task.getCommands()) : null;
            } finally {
                readLock.unlock();
            }

            if(commands != null) {
                TaskCommandExecutor.execute(server, commands);
            }
            if(Thread.currentThread().isInterrupted()) return;

            ZonedDateTime rescheduleAfter = ZonedDateTime.now();
            // Prevent an early callback or clock rollback from scheduling the same occurrence again.
            if(rescheduleAfter.isBefore(next)) {
                rescheduleAfter = next;
            }

            writeLock.lock();
            try {
                scheduleTask(executionTime, task, rescheduleAfter, futureRef);
            } finally {
                writeLock.unlock();
            }
        }, timeout, TimeUnit.NANOSECONDS);
    }

    public ScheduledTask createTask(String name, String cronExpression, List<String> commands) throws IllegalArgumentException, IllegalTaskCommandSyntaxException, StorageWriteException {
        writeLock.lock();
        try {
            TaskCommandParser.parse(commands); // parse commands first to catch the syntax error if it has
            Cron cron = cronParser.parse(cronExpression); // parse cron first to catch the syntax error if it has
            ExecutionTime executionTime = ExecutionTime.forCron(cron);
            ScheduledTask task = new ScheduledTask(
                Utils.generateRandomCharSequence(16, false),
                name,
                cronExpression,
                new ArrayList<>(commands),
                true
            );
            List<ScheduledTask> newTasks = new ArrayList<>(tasks);
            newTasks.add(task);
            saveTasks(newTasks);

            tasks.add(task);
            if(started) {
                scheduleTask(executionTime, task);
            }
            return task;
        } finally {
            writeLock.unlock();
        }
    }

    public void deleteTask(String id) throws StorageWriteException {
        writeLock.lock();
        try {
            ScheduledTask task = getTaskUnsafe(id);
            if(task == null) {
                throw new NoSuchElementException("Cannot find the task: " + id);
            }

            List<ScheduledTask> newTasks = new ArrayList<>(tasks);
            newTasks.remove(task);
            saveTasks(newTasks);

            TaskFutureRef futureRef = taskFutureRefs.remove(id);
            if(futureRef != null && futureRef.future != null && !futureRef.future.isDone()) {
                futureRef.future.cancel(false);
            }

            tasks.remove(task);
        } finally {
            writeLock.unlock();
        }
    }

    public List<ScheduledTask> getTasks() {
        readLock.lock();
        try {
            return new ArrayList<>(tasks);
        } finally {
            readLock.unlock();
        }
    }

    public ScheduledTask getTask(String id) {
        readLock.lock();
        try {
            return getTaskUnsafe(id);
        } finally {
            readLock.unlock();
        }
    }

    public ScheduledTask updateTask(
            String id,
            String name,
            String cronExpression,
            List<String> commands
    ) throws IllegalArgumentException, IllegalTaskCommandSyntaxException, StorageWriteException {
        writeLock.lock();
        try {
            ScheduledTask task = getTaskUnsafe(id);
            if(task == null) {
                throw new NoSuchElementException("Cannot find the task: " + id);
            }

            Objects.requireNonNull(name, "name");
            Objects.requireNonNull(commands, "commands");
            TaskCommandParser.parse(commands);
            Cron cron = cronParser.parse(cronExpression);
            ExecutionTime executionTime = ExecutionTime.forCron(cron);
            boolean cronChanged = !Objects.equals(task.getCron(), cronExpression);
            updateStoredTask(task, taskCopy -> {
                taskCopy.setName(name);
                taskCopy.setCron(cronExpression);
                taskCopy.setCommands(new ArrayList<>(commands));
            });
            if(started && cronChanged) {
                scheduleTask(executionTime, task);
            }
            return task;
        } finally {
            writeLock.unlock();
        }
    }

    private ScheduledTask getTaskUnsafe(String id) {
        for(ScheduledTask task : tasks) {
            if(task.getId().equals(id)) {
                return task;
            }
        }
        return null;
    }

    public void setTaskName(String id, String name) throws StorageWriteException {
        writeLock.lock();
        try {
            ScheduledTask task = getTaskUnsafe(id);
            if(task == null) {
                throw new NoSuchElementException("Cannot find the task: "+ id);
            }

            updateStoredTask(task, taskCopy -> taskCopy.setName(name));
        } finally {
            writeLock.unlock();
        }
    }

    public void setTaskCron(String id, String cronExpression) throws IllegalArgumentException, StorageWriteException {
        writeLock.lock();
        try {
            ScheduledTask task = getTaskUnsafe(id);
            if(task == null) {
                throw new NoSuchElementException("Cannot find the task: "+ id);
            }

            Cron cron = cronParser.parse(cronExpression); // parse cron first to catch the syntax error if it has
            ExecutionTime executionTime = ExecutionTime.forCron(cron);
            boolean cronChanged = !Objects.equals(task.getCron(), cronExpression);
            updateStoredTask(task, taskCopy -> taskCopy.setCron(cronExpression));
            if(started && cronChanged) {
                scheduleTask(executionTime, task);
            }
        } finally {
            writeLock.unlock();
        }
    }

    public void setTaskCommands(String id, List<String> commands) throws IllegalTaskCommandSyntaxException, StorageWriteException {
        writeLock.lock();
        try {
            ScheduledTask task = getTaskUnsafe(id);
            if(task == null) {
                throw new NoSuchElementException("Cannot find the task: "+ id);
            }

            TaskCommandParser.parse(commands); // parse commands first to catch syntax error if it has
            updateStoredTask(task, taskCopy -> taskCopy.setCommands(new ArrayList<>(commands)));
        } finally {
            writeLock.unlock();
        }
    }

    public void setTaskEnabled(String id, boolean enabled) throws StorageWriteException {
        writeLock.lock();
        try {
            ScheduledTask task = getTaskUnsafe(id);
            if(task == null) {
                throw new NoSuchElementException("Cannot find the task: "+ id);
            }

            updateStoredTask(task, taskCopy -> taskCopy.setEnabled(enabled));
        } finally {
            writeLock.unlock();
        }
    }

    public void shutdown() {
        writeLock.lock();
        try {
            for(TaskFutureRef futureRef : taskFutureRefs.values()) {
                if(futureRef.future != null && !futureRef.future.isDone()) {
                    futureRef.future.cancel(false);
                }
            }
            taskFutureRefs.clear();
            executor.shutdownNow();
            saveTasks(new ArrayList<>(tasks));
        } catch (StorageWriteException e) {
            plugin.logger.error("Failed to save scheduled tasks during shutdown: "+ e.getCause());
        } finally {
            writeLock.unlock();
        }
    }
}
