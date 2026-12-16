package net.opanel.task;

import com.cronutils.model.time.ExecutionTime;

import java.time.Duration;
import java.time.ZonedDateTime;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

public class ScheduledTask {
    private enum State { IDLE, WAITING, RUNNING, DISPOSED }

    private final ScheduledTaskManager manager;
    private Task task;

    private State state = State.IDLE;
    private ExecutionTime cron;
    private ZonedDateTime nextExecution;
    private ZonedDateTime lastExecution;

    private Future<?> pending;
    private long currentRevision;

    public ScheduledTask(ScheduledTaskManager manager, Task task) {
        this.manager = manager;
        this.task = task;
    }

    public synchronized Task getTask() {
        return task;
    }

    // A null schedule means the manager has not started or this task is disabled.
    public synchronized void setTask(Task updated, ExecutionTime schedule) {
        if(state == State.DISPOSED) return;

        if(
                state == State.WAITING
                && (
                        schedule == null
                        || !task.cron().equals(updated.cron())
                        || !task.commands().equals(updated.commands())
                        || pending.isDone()
                )
        ) {
            cancelPendingExecution();
        }

        task = updated;
        cron = schedule;

        // A running script owns its slot until completion, even across cron changes.
        if(state == State.IDLE) scheduleNextExecution();
    }

    public synchronized void dispose() {
        cancelPendingExecution();
        state = State.DISPOSED;
    }

    private void scheduleNextExecution() {
        if(!manager.isRunning() || cron == null || !task.enabled()) return;

        try {
            ZonedDateTime now = ZonedDateTime.now();
            nextExecution = getNextExecutionTime(cron, now, lastExecution);
            startTimer(now);
        } catch (RuntimeException e) {
            manager.reportFailure(task, "schedule", e);
        }
    }

    private void startTimer(ZonedDateTime now) {
        // Recheck distant timers against wall time, including after clock adjustments.
        long delay = Math.min(TimeUnit.MINUTES.toNanos(1), Duration.between(now, nextExecution).toNanos());
        long revision = ++currentRevision;

        pending = manager.schedule(() -> {
            synchronized(this) {
                if(!isReady(revision)) return;

                // Remain WAITING until a worker actually claims the occurrence.
                pending = manager.submit(() -> run(revision));
            }
        }, delay);
        state = State.WAITING;
    }

    private void cancelPendingExecution() {
        if(state != State.WAITING) return;

        currentRevision++;
        pending.cancel(false);
        pending = null;
        state = State.IDLE;
    }

    // Recheck the same occurrence at both dispatch and worker pickup. A clock jump,
    // disable, deletion or edit may have happened while either callback was queued.
    private boolean isReady(long revision) {
        if(!manager.isRunning() || state != State.WAITING || revision != currentRevision) return false;

        ZonedDateTime now = ZonedDateTime.now();
        if(now.isBefore(nextExecution)) {
            startTimer(now);
        } else if(now.isBefore(nextExecution.plusMinutes(1))) {
            return true;
        } else {
            pending = null;
            state = State.IDLE;
            scheduleNextExecution();
        }

        return false;
    }

    private void run(long revision) {
        Task snapshot;
        synchronized(this) {
            if(!isReady(revision)) return;

            pending = null;
            state = State.RUNNING;
            lastExecution = nextExecution;
            snapshot = task;
        }

        try {
            manager.execute(snapshot);
        } catch (RuntimeException e) {
            manager.reportFailure(snapshot, "execute", e);
        } finally {
            synchronized(this) {
                if(state == State.RUNNING) {
                    state = State.IDLE;
                    scheduleNextExecution();
                }
            }
        }
    }

    public static ZonedDateTime getNextExecutionTime(
            ExecutionTime cron,
            ZonedDateTime now,
            ZonedDateTime lastExecution
    ) {
        ZonedDateTime after = lastExecution != null && now.isBefore(lastExecution) ? lastExecution : now;
        ZonedDateTime next = cron.nextExecution(after).orElseThrow(
                () -> new IllegalArgumentException("Cron has no future execution time.")
        );

        // During a DST overlap, skip local minutes already reached in the first pass.
        if(lastExecution != null && !next.toLocalDateTime().isAfter(lastExecution.toLocalDateTime())) {
            next = cron.nextExecution(lastExecution.withLaterOffsetAtOverlap()).orElseThrow(
                    () -> new IllegalArgumentException("Cron has no future execution time.")
            );
        }

        return next;
    }
}
