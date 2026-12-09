package net.opanel.fabric_helper_unmapped;

import net.fabricmc.fabric.api.message.v1.ServerMessageEvents;
import net.minecraft.network.chat.ChatType;
import net.minecraft.network.chat.Component;
import net.minecraft.server.MinecraftServer;
import net.minecraft.network.chat.PlayerChatMessage;
import net.minecraft.server.level.ServerPlayer;
import net.opanel.event.EventManager;
import net.opanel.event.EventType;
import net.opanel.event.OPanelPlayerChatEvent;

import java.util.function.BooleanSupplier;
import java.util.function.Consumer;

final class FabricChat {
    private static final ThreadLocal<Broadcast> pending = new ThreadLocal<>();

    private static final class Broadcast {
        private final Component message;
        private boolean allowed;

        private Broadcast(Component message) {
            this.message = message;
        }
    }

    private FabricChat() { }

    static void register() {
        ServerMessageEvents.CHAT_MESSAGE.register(FabricChat::onChatMessage);
        ServerMessageEvents.GAME_MESSAGE.register((server, message, overlay) -> {
            Broadcast broadcast = pending.get();
            if(broadcast != null && broadcast.message == message) broadcast.allowed = true;
        });
    }

    static void broadcast(MinecraftServer server, String text, BooleanSupplier sessionActive, Consumer<Boolean> completed) {
        server.execute(() -> {
            if(!sessionActive.getAsBoolean()) {
                completed.accept(false);
                return;
            }
            Component message = Component.translatable("chat.type.announcement", "Server", text);
            Broadcast broadcast = new Broadcast(message);
            Broadcast previous = pending.get();
            pending.set(broadcast);
            boolean success = false;
            try {
                server.getPlayerList().broadcastSystemMessage(message, false);
                success = broadcast.allowed;
            } catch(RuntimeException e) {
                success = false;
            } finally {
                if(previous == null) pending.remove();
                else pending.set(previous);
            }
            completed.accept(success);
        });
    }

    private static void onChatMessage(PlayerChatMessage message, ServerPlayer player, ChatType.Bound parameters) {
        if(!message.filterMask().isEmpty() || !parameters.chatType().is(ChatType.CHAT)) return;

        EventManager.get().emit(EventType.PLAYER_CHAT, new OPanelPlayerChatEvent(
                player.getName().getString(),
                player.getStringUUID(),
                message.decoratedContent().getString(),
                System.currentTimeMillis()));
    }
}
