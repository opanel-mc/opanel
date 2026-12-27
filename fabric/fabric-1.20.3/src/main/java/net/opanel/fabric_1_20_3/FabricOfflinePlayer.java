package net.opanel.fabric_1_20_3;

import com.mojang.authlib.GameProfile;
import net.minecraft.nbt.NbtCompound;
import net.minecraft.nbt.NbtElement;
import net.minecraft.nbt.NbtIo;
import net.minecraft.nbt.NbtTagSizeTracker;
import net.minecraft.server.*;
import net.minecraft.util.UserCache;
import net.opanel.common.OPanelGameMode;
import net.opanel.common.OPanelPlayer;
import net.opanel.exception.MissingPlayerCacheException;
import net.opanel.fabric_helper.BaseFabricOfflinePlayer;

import java.io.IOException;
import java.util.Date;
import java.util.Optional;
import java.util.UUID;

public class FabricOfflinePlayer extends BaseFabricOfflinePlayer implements OPanelPlayer {
    private final GameProfile profile;

    public FabricOfflinePlayer(MinecraftServer server, UUID uuid) {
        super(server, uuid);

        UserCache userCache = server.getUserCache();

        if(userCache == null) {
            throw new MissingPlayerCacheException("Cannot get server user cache.");
        }

        Optional<GameProfile> profileOpt = userCache.getByUuid(uuid);
        if(profileOpt.isEmpty()) {
            throw new MissingPlayerCacheException("Cannot get the game profile of the provided player.");
        }

        profile = profileOpt.get();
    }

    @Override
    public String getName() {
        return profile.getName();
    }

    @Override
    public boolean isOp() {
        return playerManager.isOperator(profile);
    }

    @Override
    public int getPermissionLevel() {
        return playerManager.getServer().getPermissionLevel(profile);
    }

    @Override
    public boolean isBanned() {
        return playerManager.getUserBanList().contains(profile);
    }

    @Override
    protected double[] readPosition() {
        try {
            NbtCompound nbt = NbtIo.readCompressed(playerDataPath, NbtTagSizeTracker.ofUnlimitedBytes());
            var pos = nbt.getList("Pos", NbtElement.DOUBLE_TYPE);
            return new double[]{pos.getDouble(0), pos.getDouble(1), pos.getDouble(2)};
        } catch (IOException e) {
            e.printStackTrace();
        }
        return new double[3];
    }

    @Override
    public OPanelGameMode getGameMode() {
        try {
            NbtCompound nbt = NbtIo.readCompressed(playerDataPath, NbtTagSizeTracker.ofUnlimitedBytes());
            int gamemodeId = nbt.getInt("playerGameType");
            return OPanelGameMode.fromId(gamemodeId);
        } catch (IOException e) {
            e.printStackTrace();
        }
        return null;
    }

    @Override
    public void setGameMode(OPanelGameMode gamemode) {
        try {
            NbtCompound nbt = NbtIo.readCompressed(playerDataPath, NbtTagSizeTracker.ofUnlimitedBytes());
            nbt.putInt("playerGameType", gamemode.getId());
            NbtIo.writeCompressed(nbt, playerDataPath);
        } catch (IOException e) {
            e.printStackTrace();
        }
    }

    @Override
    protected void addOperator(Integer level) {
        FabricServer.addOperator(playerManager, profile, level);
    }

    @Override
    protected void removeOperator() {
        playerManager.removeFromOperators(profile);
    }

    @Override
    public FabricOfflineInventory getInventory() {
        return new FabricOfflineInventory(playerDataPath);
    }

    @Override
    public void ban(String reason) {
        if(isBanned()) return;
        BannedPlayerList bannedList = playerManager.getUserBanList();
        BannedPlayerEntry entry = new BannedPlayerEntry(profile, new Date(), null, null, reason);
        bannedList.add(entry);
    }

    @Override
    public String getBanReason() {
        if(!isBanned()) return null;
        BannedPlayerEntry banEntry = playerManager.getUserBanList().get(profile);
        if(banEntry == null) return null;
        return banEntry.getReason();
    }

    @Override
    public void pardon() {
        if(!isBanned()) return;
        playerManager.getUserBanList().remove(profile);
    }
}
