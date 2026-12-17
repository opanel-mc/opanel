package net.opanel.fabric_1_21_11;

import net.minecraft.registry.Registries;
import net.minecraft.registry.RegistryKey;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.world.ServerWorld;
import net.minecraft.util.Identifier;
import net.minecraft.util.math.BlockPos;
import net.minecraft.world.Heightmap;
import net.minecraft.world.chunk.WorldChunk;
import net.opanel.common.OPanelChunkAccessor;
import net.opanel.fabric_helper.BaseFabricChunkAccessor;
import net.opanel.map.Tile;

public class FabricChunkAccessor extends BaseFabricChunkAccessor implements OPanelChunkAccessor {
    public FabricChunkAccessor(MinecraftServer server) {
        super(server);
    }

    @Override
    protected Tile readOnMainThread(int chunkX, int chunkZ) {
        ServerWorld world = server.getOverworld();
        WorldChunk chunk = world.getChunkManager().getWorldChunk(chunkX, chunkZ);
        if(chunk == null) return null;

        final int minY = world.getBottomY();
        final int maxY = world.getTopYInclusive() + 1;

        return new Tile(chunkX, chunkZ, minY, maxY,
            (x, z) -> chunk.sampleHeightmap(Heightmap.Type.MOTION_BLOCKING, x, z),
            (x, y, z) -> Registries.BLOCK.getId(chunk.getBlockState(new BlockPos(x, y, z)).getBlock()).toString(),
            (x, y, z) -> chunk.getWorld().getBiome(new BlockPos((chunkX << 4) + x, y, (chunkZ << 4) + z))
                .getKey()
                .map(RegistryKey::getValue)
                .map(Identifier::toString)
                .orElse(FALLBACK_BIOME)
        );
    }
}
