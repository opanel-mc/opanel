package net.opanel.neoforge_helper;

import com.mojang.authlib.GameProfile;
import net.minecraft.network.chat.Component;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.server.players.PlayerList;
import net.minecraft.server.players.UserBanList;
import net.minecraft.server.players.UserBanListEntry;
import net.minecraft.world.level.GameType;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.storage.LevelResource;
import net.opanel.common.OPanelGameMode;
import net.opanel.common.OPanelPlayer;
import net.opanel.common.OPanelPlayerPosition;
import net.opanel.common.features.PlayerPermissionLevelFeature;

import java.net.InetAddress;
import java.net.UnknownHostException;
import java.util.Date;

public abstract class BaseNeoPlayer implements OPanelPlayer, PlayerPermissionLevelFeature {
    protected final ServerPlayer player;
    protected final MinecraftServer server;
    protected final PlayerList playerManager;
    protected final GameProfile profile;

    public BaseNeoPlayer(ServerPlayer player) {
        this.player = player;
        server = player.getServer();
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
    public boolean isOp() {
        if(player == null) return false;

        return playerManager.isOp(profile);
    }

    @Override
    public int getPermissionLevel() {
        return server.getProfilePermissions(profile);
    }

    @Override
    public boolean isBanned() {
        return false;
    }

    @Override
    public OPanelGameMode getGameMode() {
        if(player == null) return null;

        GameType gamemode = player.gameMode.getGameModeForPlayer();
        return OPanelGameMode.fromId(gamemode.getId());
    }

    @Override
    public void setGameMode(OPanelGameMode gamemode) {
        if(player == null) return;
        player.setGameMode(GameType.byId(gamemode.getId()));
    }

    @Override
    public void giveOp() {
        server.executeBlocking(() -> {
            if(!isOp()) playerManager.op(profile);
        });
    }

    @Override
    public boolean setPermissionLevel(int level) {
        return server.submit(() -> {
            if(isOp() && getPermissionLevel() == level) return true;
            BaseNeoServer.addOperator(playerManager, profile, level);
            return isOp() && getPermissionLevel() == level;
        }).join();
    }

    @Override
    public void depriveOp() {
        server.executeBlocking(() -> {
            if(isOp()) playerManager.deop(profile);
        });
    }

    @Override
    public void kick(String reason) {
        player.connection.disconnect(Component.nullToEmpty(reason));
    }

    @Override
    public void ban(String reason) {
        UserBanList bannedList = playerManager.getBans();
        UserBanListEntry entry = new UserBanListEntry(profile, new Date(), null, null, reason);
        bannedList.add(entry);
        kick(reason);
    }

    @Override
    public String getBanReason() { return null; }

    @Override
    public void pardon() { }

    @Override
    public int getPing() {
        return player.connection.latency();
    }

    @Override
    public InetAddress getAddress() {
        try {
            return InetAddress.getByName(player.getIpAddress());
        } catch (UnknownHostException e) {
            return null;
        }
    }
}
