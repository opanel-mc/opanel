package net.opanel.fabric_helper;

import com.mojang.authlib.GameProfile;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.PlayerManager;
import net.minecraft.server.network.ServerPlayerEntity;
import net.minecraft.util.WorldSavePath;
import net.opanel.common.OPanelPlayer;
import net.opanel.common.OPanelPlayerPosition;
import net.opanel.common.features.PlayerPermissionLevelFeature;

import java.net.InetAddress;
import java.net.UnknownHostException;

public abstract class BaseFabricPlayer implements OPanelPlayer, PlayerPermissionLevelFeature {
    protected final ServerPlayerEntity player;
    protected final MinecraftServer server;
    protected final PlayerManager playerManager;
    protected final GameProfile profile;

    public BaseFabricPlayer(ServerPlayerEntity player, MinecraftServer server) {
        this.player = player;
        this.server = server;
        playerManager = server.getPlayerManager();
        profile = player.getGameProfile();
    }

    protected abstract boolean isInMapWorld();

    @Override
    public OPanelPlayerPosition getPosition() {
        String save = isInMapWorld()
                ? server.getSavePath(WorldSavePath.ROOT).toAbsolutePath().normalize().getFileName().toString()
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
        return player.getUuidAsString();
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
        server.executeSync(() -> {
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
        server.executeSync(() -> {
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
            return InetAddress.getByName(player.getIp());
        } catch (UnknownHostException e) {
            return null;
        }
    }
}
