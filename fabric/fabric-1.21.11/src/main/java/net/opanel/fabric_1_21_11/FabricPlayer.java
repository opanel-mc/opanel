package net.opanel.fabric_1_21_11;

import net.minecraft.command.permission.LeveledPermissionPredicate;
import net.minecraft.command.permission.PermissionLevel;
import net.minecraft.server.*;
import net.minecraft.server.network.ServerPlayerEntity;
import net.minecraft.text.Text;
import net.minecraft.world.GameMode;
import net.minecraft.world.World;
import net.opanel.common.OPanelGameMode;
import net.opanel.common.OPanelPlayer;
import net.opanel.fabric_helper.BaseFabricPlayer;

import java.util.Date;
import java.util.Optional;

public class FabricPlayer extends BaseFabricPlayer implements OPanelPlayer {
    public FabricPlayer(ServerPlayerEntity player, MinecraftServer server) {
        super(player, server);
    }

    @Override
    protected boolean isInMapWorld() {
        return player.getEntityWorld().getRegistryKey() == World.OVERWORLD;
    }

    @Override
    public FabricInventory getInventory() {
        return new FabricInventory(player, server);
    }

    @Override
    public boolean isOp() {
        if(player == null) return false;

        return playerManager.isOperator(new PlayerConfigEntry(profile));
    }

    @Override
    public int getPermissionLevel() {
        return server.getPermissionLevel(new PlayerConfigEntry(profile)).getLevel().getLevel();
    }

    @Override
    public OPanelGameMode getGameMode() {
        if(player == null) return null;

        GameMode gamemode = player.getGameMode();
        return OPanelGameMode.fromId(gamemode.getIndex());
    }

    @Override
    public void setGameMode(OPanelGameMode gamemode) {
        if(player == null) return;

        player.changeGameMode(GameMode.byIndex(gamemode.getId()));
    }

    @Override
    protected void addOperator(Integer level) {
        Optional<LeveledPermissionPredicate> permissions = Optional.ofNullable(level)
                .map(PermissionLevel::fromLevel)
                .map(LeveledPermissionPredicate::fromLevel);
        playerManager.addToOperators(new PlayerConfigEntry(profile), permissions, Optional.empty());
    }

    @Override
    protected void removeOperator() {
        playerManager.removeFromOperators(new PlayerConfigEntry(profile));
    }

    @Override
    public void kick(String reason) {
        player.networkHandler.disconnect(Text.of(reason));
    }

    @Override
    public void ban(String reason) {
        BannedPlayerList bannedList = playerManager.getUserBanList();
        BannedPlayerEntry entry = new BannedPlayerEntry(new PlayerConfigEntry(profile), new Date(), null, null, reason);
        bannedList.add(entry);
        kick(reason);
    }

    @Override
    public int getPing() {
        return player.networkHandler.getLatency();
    }
}
