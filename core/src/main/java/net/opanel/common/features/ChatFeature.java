package net.opanel.common.features;

import java.util.function.BooleanSupplier;
import java.util.function.Consumer;

public interface ChatFeature {
    void broadcastChat(String text, BooleanSupplier sessionActive, Consumer<Boolean> completed);

    default boolean canCapturePlayerChat() {
        return true;
    }
}
