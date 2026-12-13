package net.opanel.exception;

import net.opanel.storage.StorageKey;

public class StorageWriteException extends Exception {
    private final StorageKey storageKey;

    public StorageWriteException(StorageKey storageKey, Throwable cause) {
        super("Failed to write storage file '"+ storageKey +"': "+ cause, cause);
        this.storageKey = storageKey;
    }

    public StorageKey getStorageKey() {
        return storageKey;
    }
}
