package net.opanel.neoforge_helper;

import net.minecraft.core.BlockPos;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.resources.ResourceKey;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.server.MinecraftServer;
import net.minecraft.world.level.chunk.LevelChunk;
import net.minecraft.world.level.levelgen.Heightmap;
import net.opanel.common.OPanelChunkAccessor;
import net.opanel.map.Tile;

import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

public abstract class BaseNeoChunkAccessor implements OPanelChunkAccessor {
    protected final MinecraftServer server;

    public BaseNeoChunkAccessor(MinecraftServer server) {
        this.server = server;
    }

    @Override
    public Tile readLiveTile(int chunkX, int chunkZ) {
        try {
            Future<Tile> future = server.submit(() -> readOnMainThread(chunkX, chunkZ));
            return future.get(SYNC_CALL_TIMEOUT_MS, TimeUnit.MILLISECONDS);
        } catch (Exception e) {
            return null;
        }
    }

    abstract protected Tile readOnMainThread(int chunkX, int chunkZ);

    protected Tile readSurface(LevelChunk chunk, int chunkX, int chunkZ, int minY, int maxY) {

        return new Tile(chunkX, chunkZ, minY, maxY,
            (x, z) -> chunk.getHeight(Heightmap.Types.MOTION_BLOCKING, x, z),
            (x, y, z) -> BuiltInRegistries.BLOCK.getKey(chunk.getBlockState(new BlockPos(x, y, z)).getBlock()).toString(),
            (x, y, z) -> chunk.getLevel().getBiome(new BlockPos((chunkX << 4) + x, y, (chunkZ << 4) + z))
                .unwrapKey()
                .map(ResourceKey::location)
                .map(ResourceLocation::toString)
                .orElse(FALLBACK_BIOME)
        );
    }
}
