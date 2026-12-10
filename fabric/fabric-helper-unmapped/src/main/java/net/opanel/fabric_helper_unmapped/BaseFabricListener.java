package net.opanel.fabric_helper_unmapped;

import net.fabricmc.fabric.api.message.v1.ServerMessageEvents;
import net.minecraft.network.chat.ChatType;
import net.minecraft.server.MinecraftServer;
import net.minecraft.world.level.storage.LevelResource;
import net.opanel.common.OPanelPlayerPosition;
import net.opanel.event.EventManager;
import net.opanel.event.EventType;
import net.opanel.event.OPanelPlayerChatEvent;
import net.opanel.utils.PlayerPositionTracker;

import java.util.UUID;

public abstract class BaseFabricListener {
    private final PlayerPositionTracker positionTracker = new PlayerPositionTracker();
    private String cachedSaveName;

    protected BaseFabricListener() {
        ServerMessageEvents.CHAT_MESSAGE.register((message, player, parameters) -> {
            if(!parameters.chatType().is(ChatType.CHAT)) return;
            EventManager.get().emit(EventType.PLAYER_CHAT, new OPanelPlayerChatEvent(
                    player.getName().getString(),
                    player.getStringUUID(),
                    message.decoratedContent().getString(),
                    System.currentTimeMillis()
            ));
        });
        ServerMessageEvents.GAME_MESSAGE.register((server, message, overlay) -> BaseFabricServer.confirmBroadcast(message));
    }

    protected String getOverworldSaveName(MinecraftServer server) {
        if(cachedSaveName == null) {
            cachedSaveName = server.getWorldPath(LevelResource.ROOT).toAbsolutePath().normalize().getFileName().toString();
        }
        return cachedSaveName;
    }

    protected void seedPlayerPosition(UUID uuid, OPanelPlayerPosition position) {
        positionTracker.set(uuid, position);
    }

    protected OPanelPlayerPosition trackPlayerPosition(UUID uuid, double x, double y, double z, String save) {
        return positionTracker.track(uuid, x, y, z, save);
    }

    protected void removePlayerPosition(UUID uuid) {
        positionTracker.remove(uuid);
    }
}
