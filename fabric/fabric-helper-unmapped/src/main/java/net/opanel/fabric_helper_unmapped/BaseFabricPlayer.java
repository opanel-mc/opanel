package net.opanel.fabric_helper_unmapped;

import com.mojang.authlib.GameProfile;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.server.players.PlayerList;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.storage.LevelResource;
import net.opanel.common.OPanelPlayer;
import net.opanel.common.OPanelPlayerPosition;
import net.opanel.common.features.PlayerPermissionLevelFeature;

import java.net.InetAddress;
import java.net.UnknownHostException;

public abstract class BaseFabricPlayer implements OPanelPlayer, PlayerPermissionLevelFeature {
    protected final ServerPlayer player;
    protected final MinecraftServer server;
    protected final PlayerList playerManager;
    protected final GameProfile profile;

    public BaseFabricPlayer(ServerPlayer player, MinecraftServer server) {
        this.player = player;
        this.server = server;
        playerManager = server.getPlayerList();
        profile = player.getGameProfile();
    }

    @Override
    public OPanelPlayerPosition getPosition() {
        String save = player.level().dimension() == Level.OVERWORLD
                ? server.getWorldPath(LevelResource.ROOT).toAbsolutePath().normalize().getFileName().toString()
                : null;
        return new OPanelPlayerPosition(getX(), getY(), getZ(), save);
    }

    @Override
    public String getName() {
        if(player == null) return "";
        return player.getName().getString();
    }

    @Override
    public String getUUID() {
        if(player == null) return null;
        return player.getStringUUID();
    }

    @Override
    public boolean isOnline() {
        return true;
    }

    @Override
    public double getX() {
        return player.getX();
    }

    @Override
    public double getY() {
        return player.getY();
    }

    @Override
    public double getZ() {
        return player.getZ();
    }

    @Override
    public boolean isBanned() {
        return false;
    }

    @Override
    public void giveOp() {
        server.executeBlocking(() -> {
            if(!isOp()) addOperator(null);
        });
    }

    @Override
    public boolean setPermissionLevel(int level) {
        return server.submit(() -> {
            if(isOp() && getPermissionLevel() == level) return true;
            addOperator(level);
            return isOp() && getPermissionLevel() == level;
        }).join();
    }

    @Override
    public void depriveOp() {
        server.executeBlocking(() -> {
            if(isOp()) removeOperator();
        });
    }

    protected abstract void addOperator(Integer level);
    protected abstract void removeOperator();

    @Override
    public String getBanReason() { return null; }

    @Override
    public void pardon() { }

    @Override
    public InetAddress getAddress() {
        try {
            return InetAddress.getByName(player.getIpAddress());
        } catch (UnknownHostException e) {
            return null;
        }
    }
}
