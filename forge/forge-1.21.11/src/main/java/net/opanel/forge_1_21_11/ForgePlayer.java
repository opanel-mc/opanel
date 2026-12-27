package net.opanel.forge_1_21_11;

import net.minecraft.network.chat.Component;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.server.permissions.LevelBasedPermissionSet;
import net.minecraft.server.permissions.PermissionLevel;
import net.minecraft.server.players.NameAndId;
import net.minecraft.server.players.UserBanList;
import net.minecraft.server.players.UserBanListEntry;
import net.minecraft.world.level.GameType;
import net.minecraft.world.level.Level;
import net.opanel.common.OPanelGameMode;
import net.opanel.common.OPanelPlayer;
import net.opanel.forge_helper.BaseForgePlayer;

import java.util.Date;
import java.util.Optional;

public class ForgePlayer extends BaseForgePlayer implements OPanelPlayer {
    public ForgePlayer(ServerPlayer player, MinecraftServer server) {
        super(player, server);
    }

    @Override
    protected boolean isInMapWorld() {
        return player.level().dimension() == Level.OVERWORLD;
    }

    @Override
    public ForgeInventory getInventory() {
        return new ForgeInventory(player, server);
    }

    @Override
    public boolean isOp() {
        if(player == null) return false;

        return playerManager.isOp(new NameAndId(profile));
    }

    @Override
    public int getPermissionLevel() {
        return server.getProfilePermissions(new NameAndId(profile)).level().id();
    }

    @Override
    public OPanelGameMode getGameMode() {
        if(player == null) return null;

        GameType gamemode = player.gameMode();
        return OPanelGameMode.fromId(gamemode.getId());
    }

    @Override
    public void setGameMode(OPanelGameMode gamemode) {
        if(player == null) return;
        player.setGameMode(GameType.byId(gamemode.getId()));
    }

    @Override
    protected void addOperator(Integer level) {
        Optional<LevelBasedPermissionSet> permissions = Optional.ofNullable(level)
                .map(PermissionLevel::byId)
                .map(LevelBasedPermissionSet::forLevel);
        playerManager.op(new NameAndId(profile), permissions, Optional.empty());
    }

    @Override
    protected void removeOperator() {
        playerManager.deop(new NameAndId(profile));
    }

    @Override
    public void kick(String reason) {
        player.connection.disconnect(Component.nullToEmpty(reason));
    }

    @Override
    public void ban(String reason) {
        UserBanList bannedList = playerManager.getBans();
        UserBanListEntry entry = new UserBanListEntry(new NameAndId(profile), new Date(), null, null, reason);
        bannedList.add(entry);
        kick(reason);
    }

    @Override
    public int getPing() {
        return player.connection.latency();
    }
}
