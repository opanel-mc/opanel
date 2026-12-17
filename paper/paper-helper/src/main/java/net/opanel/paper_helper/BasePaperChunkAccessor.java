package net.opanel.paper_helper;

import net.opanel.paper_helper.utils.PaperUtils;
import net.opanel.common.OPanelChunkAccessor;
import net.opanel.map.Tile;
import org.bukkit.*;
import org.bukkit.plugin.java.JavaPlugin;

import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

public abstract class BasePaperChunkAccessor implements OPanelChunkAccessor {
    protected final JavaPlugin plugin;

    public BasePaperChunkAccessor(JavaPlugin plugin) {
        this.plugin = plugin;
    }

    @Override
    public Tile readLiveTile(int chunkX, int chunkZ) {
        try {
            Future<Tile> future = Bukkit.getScheduler().callSyncMethod(plugin, () -> readOnMainThread(chunkX, chunkZ));
            return future.get(SYNC_CALL_TIMEOUT_MS, TimeUnit.MILLISECONDS);
        } catch (Exception e) {
            return null;
        }
    }

    protected Tile readOnMainThread(int chunkX, int chunkZ) {
        World world = plugin.getServer().getWorlds().get(0);
        if(world == null) return null;
        // OPanel renders only the overworld; non-NORMAL dimensions are out of scope.
        if(world.getEnvironment() != World.Environment.NORMAL) return null;
        if(!world.isChunkLoaded(chunkX, chunkZ)) return null;

        Chunk chunk = world.getChunkAt(chunkX, chunkZ);
        ChunkSnapshot snap = chunk.getChunkSnapshot(true, true, false);

        final int minY = PaperUtils.getMinY(world);
        final int maxY = PaperUtils.getMaxY(world);

        return new Tile(chunkX, chunkZ, minY, maxY,
            snap::getHighestBlockYAt,
            (x, y, z) -> snap.getBlockData(x, y, z).getMaterial().getKey().toString(),
            (x, y, z) -> {
                try {
                    return snap.getBiome(x, y, z).getKey().toString();
                } catch (Throwable t) {
                    return FALLBACK_BIOME;
                }
            }
        );
    }
}
