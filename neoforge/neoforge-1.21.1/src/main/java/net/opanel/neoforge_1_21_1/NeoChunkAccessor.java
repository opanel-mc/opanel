package net.opanel.neoforge_1_21_1;

import net.minecraft.server.MinecraftServer;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.world.level.chunk.LevelChunk;
import net.opanel.common.OPanelChunkAccessor;
import net.opanel.map.Tile;
import net.opanel.neoforge_helper.BaseNeoChunkAccessor;

public class NeoChunkAccessor extends BaseNeoChunkAccessor implements OPanelChunkAccessor {
    public NeoChunkAccessor(MinecraftServer server) {
        super(server);
    }

    @Override
    protected Tile readOnMainThread(int chunkX, int chunkZ) {
        ServerLevel world = server.overworld();
        LevelChunk chunk = world.getChunkSource().getChunkNow(chunkX, chunkZ);
        if(chunk == null) return null;

        final int minY = world.getMinBuildHeight();
        final int maxY = world.getMaxBuildHeight();
        return readSurface(chunk, chunkX, chunkZ, minY, maxY);
    }
}
