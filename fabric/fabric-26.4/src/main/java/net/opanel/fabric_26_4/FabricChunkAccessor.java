package net.opanel.fabric_26_4;

import net.minecraft.core.BlockPos;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.resources.Identifier;
import net.minecraft.resources.ResourceKey;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.world.level.chunk.LevelChunk;
import net.minecraft.world.level.levelgen.Heightmap;
import net.opanel.common.OPanelChunkAccessor;
import net.opanel.fabric_helper_unmapped.BaseFabricChunkAccessor;
import net.opanel.map.Tile;

public class FabricChunkAccessor extends BaseFabricChunkAccessor implements OPanelChunkAccessor {
    public FabricChunkAccessor(MinecraftServer server) {
        super(server);
    }

    @Override
    protected Tile readOnMainThread(int chunkX, int chunkZ) {
        ServerLevel world = server.overworld();
        LevelChunk chunk = world.getChunkSource().getChunkNow(chunkX, chunkZ);
        if(chunk == null) return null;

        final int minY = world.getMinY();
        final int maxY = world.getMaxY() + 1;

        return new Tile(chunkX, chunkZ, minY, maxY,
            (x, z) -> chunk.getHeight(Heightmap.Types.MOTION_BLOCKING, x, z),
            (x, y, z) -> BuiltInRegistries.BLOCK.getKey(chunk.getBlockState(new BlockPos(x, y, z)).getBlock()).toString(),
            (x, y, z) -> chunk.getLevel().getBiome(new BlockPos((chunkX << 4) + x, y, (chunkZ << 4) + z))
                .unwrapKey()
                .map(ResourceKey::identifier)
                .map(Identifier::toString)
                .orElse(FALLBACK_BIOME)
        );
    }
}
