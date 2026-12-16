package net.opanel.task;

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

import java.io.IOException;
import java.time.ZonedDateTime;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;

public class ScheduledTaskManager {
    private static final int WORKER_COUNT = Math.max(2, Runtime.getRuntime().availableProcessors() / 2);

    private final OPanel plugin;
    private final Map<String, ScheduledTask> tasks = new LinkedHashMap<>();
    private final CronParser parser = new CronParser(CronDefinitionBuilder.instanceDefinitionFor(CronType.UNIX));
    private final boolean storageAvailable;

    private volatile boolean started;
    private volatile boolean shutdown;

    private final ScheduledThreadPoolExecutor timer = new ScheduledThreadPoolExecutor(
            1, createThreadFactory("opanel-task-timer")
    );
    private final ThreadPoolExecutor workers = new ThreadPoolExecutor(
            WORKER_COUNT,
            WORKER_COUNT,
            0L,
            TimeUnit.MILLISECONDS,
            new LinkedBlockingQueue<>(),
            createThreadFactory("opanel-task-worker")
    );
    private final AtomicInteger outstandingTasks = new AtomicInteger();

    private static ThreadFactory createThreadFactory(String name) {
        return runnable -> {
            Thread thread = new Thread(runnable, name);
            thread.setDaemon(true);
            return thread;
        };
    }

    public ScheduledTaskManager(OPanel plugin) {
        this.plugin = plugin;
        timer.setRemoveOnCancelPolicy(true);

        List<Task> stored = Storage.get().getStoredData(StorageKey.SCHEDULED_TASKS);
        storageAvailable = stored != null;
        if(stored == null) {
            plugin.logger.error("Cannot load tasks.json. Scheduled task writes are disabled to preserve the file.");
            return;
        }

        for(Task task : stored) {
            tasks.put(task.id(), new ScheduledTask(this, task));
        }
    }

    public synchronized void start() {
        if(started || shutdown) return;
        started = true;

        for(ScheduledTask runtime : tasks.values()) {
            Task task = runtime.getTask();
            if(!task.enabled()) continue;

            try {
                runtime.setTask(task, validateTask(task));
            } catch (RuntimeException e) {
                // Keep invalid definitions available for editing or deletion.
                reportFailure(task, "start", e);
            }
        }
    }

    public boolean isRunning() {
        return started && !shutdown;
    }

    public synchronized List<Task> getTasks() {
        return tasks.values().stream().map(ScheduledTask::getTask).toList();
    }

    public synchronized Task getTask(String id) {
        ScheduledTask runtime = tasks.get(id);
        return runtime == null ? null : runtime.getTask();
    }

    public synchronized Task createTask(
            String name,
            String cronExpression,
            List<String> commands
    ) throws StorageWriteException {
        if(shutdown) throw new IllegalStateException("Scheduled task manager is shut down.");

        String id;
        do {
            id = UUID.randomUUID().toString();
        } while(tasks.containsKey(id));

        Task task = new Task(id, name, cronExpression, commands, true);
        ExecutionTime cron = validateTask(task);

        List<Task> updated = new ArrayList<>(getTasks());
        updated.add(task);
        saveTasks(updated);

        ScheduledTask runtime = new ScheduledTask(this, task);
        tasks.put(id, runtime);
        if(isRunning()) runtime.setTask(task, cron);

        return task;
    }

    public synchronized Task updateTask(
            String id,
            String name,
            String cronExpression,
            List<String> commands
    ) throws StorageWriteException {
        Task task = requireScheduledTask(id).getTask();
        return updateTask(id, name, cronExpression, commands, task.enabled());
    }

    public synchronized Task updateTask(
            String id,
            String name,
            String cronExpression,
            List<String> commands,
            boolean enabled
    ) throws StorageWriteException {
        ScheduledTask runtime = requireScheduledTask(id);
        Task old = runtime.getTask();
        Task task = new Task(id, name, cronExpression, commands, enabled);

        // Allow disabling an invalid task, but always validate edits to its definition.
        boolean disableOnly = (
                (old.enabled() && !enabled)
                && old.name().equals(task.name())
                && old.cron().equals(task.cron())
                && old.commands().equals(task.commands())
        );
        ExecutionTime cron = disableOnly ? null : validateTask(task);

        // A failed write must leave the live schedule untouched.
        List<Task> updated = new ArrayList<>(getTasks());
        updated.set(updated.indexOf(old), task);
        saveTasks(updated);

        runtime.setTask(task, isRunning() && task.enabled() ? cron : null);
        return task;
    }

    public synchronized void setTaskName(String id, String name) throws StorageWriteException {
        Task task = requireScheduledTask(id).getTask();
        updateTask(id, name, task.cron(), task.commands(), task.enabled());
    }

    public synchronized void setTaskCron(String id, String cronExpression) throws StorageWriteException {
        Task task = requireScheduledTask(id).getTask();
        updateTask(id, task.name(), cronExpression, task.commands(), task.enabled());
    }

    public synchronized void setTaskCommands(String id, List<String> commands) throws StorageWriteException {
        Task task = requireScheduledTask(id).getTask();
        updateTask(id, task.name(), task.cron(), commands, task.enabled());
    }

    public synchronized void setTaskEnabled(String id, boolean enabled) throws StorageWriteException {
        Task task = requireScheduledTask(id).getTask();
        if(!enabled && !task.enabled()) return;

        updateTask(id, task.name(), task.cron(), task.commands(), enabled);
    }

    public synchronized void deleteTask(String id) throws StorageWriteException {
        ScheduledTask runtime = requireScheduledTask(id);

        List<Task> updated = new ArrayList<>(getTasks());
        updated.remove(runtime.getTask());
        saveTasks(updated);

        runtime.dispose();
        tasks.remove(id);
    }

    public Future<?> schedule(Runnable callback, long delayNanos) {
        return timer.schedule(callback, delayNanos, TimeUnit.NANOSECONDS);
    }

    public Future<?> submit(Runnable callback) {
        return submit(callback, () -> {});
    }

    public Future<?> submit(Runnable callback, Runnable onQueued) {
        FutureTask<Void> future = new FutureTask<>(callback, null) {
            @Override
            protected void done() {
                outstandingTasks.decrementAndGet();
                if(isCancelled()) workers.remove(this);
            }
        };

        // Count assigned work even before a worker starts running its callback.
        int submitted = outstandingTasks.incrementAndGet();
        try {
            if(submitted > WORKER_COUNT) onQueued.run();
            workers.execute(future);
            return future;
        } catch (RuntimeException e) {
            future.cancel(false);
            throw e;
        }
    }

    public void execute(Task task) {
        OPanelServer server = plugin.getServer();
        if(server == null) throw new IllegalStateException("Server is unavailable.");

        TaskCommandExecutor.execute(server, task.commands());
    }

    public void reportFailure(Task task, String action, RuntimeException error) {
        plugin.logger.error("Failed to " + action + " scheduled task '" + task.id() + "': " + error);
    }

    public synchronized void shutdown() {
        if(shutdown) return;
        shutdown = true;

        for(ScheduledTask runtime : tasks.values()) {
            runtime.dispose();
        }

        timer.shutdownNow();
        workers.shutdownNow();
    }

    private ScheduledTask requireScheduledTask(String id) {
        if(shutdown) throw new IllegalStateException("Scheduled task manager is shut down.");

        ScheduledTask runtime = tasks.get(id);
        if(runtime == null) throw new NoSuchElementException("Cannot find the task: " + id);
        return runtime;
    }

    private ExecutionTime validateTask(Task task) {
        try {
            TaskCommandParser.parse(task.commands());
        } catch (NumberFormatException e) {
            throw new IllegalTaskCommandSyntaxException(e.getMessage());
        }

        try {
            ExecutionTime cron = ExecutionTime.forCron(parser.parse(task.cron()));
            ScheduledTask.getNextExecutionTime(cron, ZonedDateTime.now(), null);
            return cron;
        } catch (RuntimeException e) {
            throw new IllegalArgumentException(e.getMessage(), e);
        }
    }

    private void saveTasks(List<Task> updated) throws StorageWriteException {
        if(!storageAvailable) {
            throw new StorageWriteException(StorageKey.SCHEDULED_TASKS, new IOException("Cannot load tasks.json."));
        }

        Storage.get().setStoredData(StorageKey.SCHEDULED_TASKS, updated);
    }
}
