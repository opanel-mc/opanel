package net.opanel.fabric_helper;

import net.minecraft.server.MinecraftServer;
import net.minecraft.text.Text;
import net.opanel.event.EventManager;
import net.opanel.event.EventType;
import net.opanel.event.OPanelPlayerChatEvent;

import java.util.function.BooleanSupplier;
import java.util.function.Consumer;

public final class FabricChat {
    private static final ThreadLocal<Broadcast> pending = new ThreadLocal<>();

    public static void confirmBroadcast(Text message) {
        Broadcast broadcast = pending.get();
        if(broadcast != null && broadcast.message == message) broadcast.allowed = true;
    }

    private static final class Broadcast {
        private final Text message;
        private boolean allowed;

        private Broadcast(Text message) {
            this.message = message;
        }
    }

    private FabricChat() { }

    public static void emit(String name, String uuid, String text) {
        EventManager.get().emit(
                EventType.PLAYER_CHAT,
                new OPanelPlayerChatEvent(name, uuid, text, System.currentTimeMillis())
        );
    }

    public static void broadcast(MinecraftServer server, Text message, Runnable send, BooleanSupplier sessionActive, Consumer<Boolean> completed) {
        server.execute(() -> {
            if(!sessionActive.getAsBoolean()) {
                completed.accept(false);
                return;
            }
            Broadcast broadcast = new Broadcast(message);
            Broadcast previous = pending.get();
            pending.set(broadcast);
            boolean success = false;
            try {
                send.run();
                success = broadcast.allowed;
            } catch (RuntimeException e) {
                success = false;
            } finally {
                if(previous == null) pending.remove();
                else pending.set(previous);
            }
            completed.accept(success);
        });
    }
}
