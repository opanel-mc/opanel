package net.opanel.forge_1_19_4;

import net.minecraft.core.BlockPos;
import net.minecraft.resources.ResourceKey;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.world.level.chunk.LevelChunk;
import net.minecraft.world.level.levelgen.Heightmap;
import net.minecraftforge.registries.ForgeRegistries;
import net.opanel.forge_helper.BaseForgeChunkAccessor;
import net.opanel.map.Tile;

public class ForgeChunkAccessor extends BaseForgeChunkAccessor {
    public ForgeChunkAccessor(MinecraftServer server) {
        super(server);
    }

    @Override
    protected Tile readOnMainThread(int chunkX, int chunkZ) {
        ServerLevel world = server.overworld();
        LevelChunk chunk = world.getChunkSource().getChunkNow(chunkX, chunkZ);
        if(chunk == null) return null;

        final int minY = world.getMinBuildHeight();
        final int maxY = world.getMaxBuildHeight();

        return new Tile(chunkX, chunkZ, minY, maxY,
            (x, z) -> chunk.getHeight(Heightmap.Types.MOTION_BLOCKING, x, z),
            (x, y, z) -> {
                ResourceLocation resource = ForgeRegistries.BLOCKS.getKey(chunk.getBlockState(new BlockPos(x, y, z)).getBlock());
                return resource == null ? "minecraft:air" : resource.toString();
            },
            (x, y, z) -> chunk.getLevel().getBiome(new BlockPos((chunkX << 4) + x, y, (chunkZ << 4) + z))
                .unwrapKey()
                .map(ResourceKey::location)
                .map(ResourceLocation::toString)
                .orElse(FALLBACK_BIOME)
        );
    }
}
