package net.opanel.neoforge_helper;

import net.minecraft.network.chat.Component;
import net.minecraft.server.MinecraftServer;
import net.opanel.event.EventManager;
import net.opanel.event.EventType;
import net.opanel.event.OPanelPlayerChatEvent;

import java.util.function.BooleanSupplier;
import java.util.function.Consumer;

public final class NeoChat {
    private NeoChat() { }

    public static void emit(String name, String uuid, String text) {
        EventManager.get().emit(
                EventType.PLAYER_CHAT,
                new OPanelPlayerChatEvent(name, uuid, text, System.currentTimeMillis())
        );
    }

    public static void broadcast(MinecraftServer server, String text, BooleanSupplier sessionActive, Consumer<Boolean> completed) {
        try {
            server.execute(() -> {
                if(!sessionActive.getAsBoolean()) {
                    completed.accept(false);
                    return;
                }
                try {
                    server.getPlayerList().broadcastSystemMessage(
                            Component.translatable("chat.type.announcement", "Server", text), false);
                } catch (RuntimeException ignored) {
                    completed.accept(false);
                    return;
                }
                completed.accept(true);
            });
        } catch (RuntimeException ignored) {
            completed.accept(false);
        }
    }
}
