package net.opanel.paper_helper;

public interface TaskRunner {
    void runTask(Runnable task);
    void runTaskSync(Runnable task);
}
