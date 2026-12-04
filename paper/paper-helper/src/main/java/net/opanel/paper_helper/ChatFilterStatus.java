package net.opanel.paper_helper;

import org.bukkit.Bukkit;

final class ChatFilterStatus {
    private ChatFilterStatus() { }

    private static final class DedicatedServerFilter {
        private static final boolean ACTIVE = detect();
    }

    static boolean isActive() {
        return Bukkit.getServer() == null || DedicatedServerFilter.ACTIVE;
    }

    private static boolean detect() {
        try {
            var bukkitServer = Bukkit.getServer();
            var minecraftServer = bukkitServer.getClass().getMethod("getServer").invoke(bukkitServer);
            for(Class<?> type = minecraftServer.getClass(); type != null; type = type.getSuperclass()) {
                for(var field : type.getDeclaredFields()) {
                    switch(field.getType().getName()) {
                        case "net.minecraft.server.network.TextFilter",
                             "net.minecraft.server.network.TextFilterClient",
                             "net.minecraft.server.network.ServerTextFilter" -> {
                            field.setAccessible(true);
                            return field.get(minecraftServer) != null;
                        }
                    }
                }
            }
        } catch(ReflectiveOperationException | RuntimeException | LinkageError e) {
            Bukkit.getLogger().warning("[OPanel] Could not inspect the server text filter: " + e.getClass().getSimpleName());
            return true;
        }
        Bukkit.getLogger().warning("[OPanel] Could not locate the server text filter. Player chat capture is paused.");
        return true;
    }
}
