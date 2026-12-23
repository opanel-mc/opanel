package net.opanel.exception;

public class ServerStoppingException extends IllegalStateException {
    public ServerStoppingException() {
        super("Server is stopping.");
    }
}
