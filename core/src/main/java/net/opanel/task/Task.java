package net.opanel.task;

import java.util.List;
import java.util.Objects;

/** Immutable task definition shared by storage, the API and individual executions. */
public record Task(String id, String name, String cron, List<String> commands, boolean enabled) {
    public Task {
        if(id == null || id.isBlank()) throw new IllegalArgumentException("Missing task ID.");
        Objects.requireNonNull(name, "name");
        Objects.requireNonNull(cron, "cron");
        commands = List.copyOf(commands);
    }
}
