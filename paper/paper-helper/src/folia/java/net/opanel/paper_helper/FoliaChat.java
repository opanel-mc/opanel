package net.opanel.paper_helper;

import io.papermc.paper.chat.ChatRenderer;
import io.papermc.paper.event.player.AsyncChatEvent;
import io.papermc.paper.event.player.ChatEvent;
import net.kyori.adventure.text.serializer.plain.PlainTextComponentSerializer;
import org.bukkit.Bukkit;
import org.bukkit.entity.Player;
import org.bukkit.event.EventHandler;
import org.bukkit.event.EventPriority;
import org.bukkit.event.Listener;
import org.bukkit.event.player.PlayerJoinEvent;
import org.bukkit.event.player.PlayerQuitEvent;
import org.bukkit.plugin.java.JavaPlugin;

import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.BooleanSupplier;
import java.util.function.Consumer;

public final class FoliaChat implements Listener {
    private final AtomicReference<Map<UUID, Player>> onlinePlayers = new AtomicReference<>(Map.of());

    @EventHandler(priority = EventPriority.LOWEST)
    public void onPlayerJoin(PlayerJoinEvent event) {
        onlinePlayers.updateAndGet(current -> {
            Map<UUID, Player> players = new HashMap<>(current);
            Player player = event.getPlayer();
            players.put(player.getUniqueId(), player);
            return Map.copyOf(players);
        });
    }

    @EventHandler(priority = EventPriority.MONITOR)
    public void onPlayerQuit(PlayerQuitEvent event) {
        onlinePlayers.updateAndGet(current -> {
            Map<UUID, Player> players = new HashMap<>(current);
            players.remove(event.getPlayer().getUniqueId(), event.getPlayer());
            return Map.copyOf(players);
        });
    }

    @SuppressWarnings("deprecation")
    public static boolean canCapturePlayerChat() {
        return ChatEvent.getHandlerList().getRegisteredListeners().length == 0 && !ChatFilterStatus.isActive();
    }

    @EventHandler(priority = EventPriority.MONITOR, ignoreCancelled = true)
    public void onPlayerChat(AsyncChatEvent event) {
        if(!canCapturePlayerChat() || !(event.renderer() instanceof ChatRenderer.Default)) return;
        var viewers = event.viewers();
        Player player = event.getPlayer();
        Map<UUID, Player> players = onlinePlayers.get();
        if(players.get(player.getUniqueId()) != player || !viewers.contains(Bukkit.getConsoleSender())
                || !viewers.containsAll(players.values())) return;
        PaperChatSupport.publish(player, PlainTextComponentSerializer.plainText().serialize(event.message()));
    }

    public static void broadcast(JavaPlugin plugin, String text, BooleanSupplier sessionActive, Consumer<Boolean> completed) {
        try {
            Bukkit.getGlobalRegionScheduler().run(plugin, task -> {
                boolean success = false;
                try {
                    if(plugin.isEnabled() && sessionActive.getAsBoolean()) {
                        PaperChatSupport.broadcast(Bukkit.getConsoleSender(), Bukkit.getOnlinePlayers(), text);
                        success = true;
                    }
                } catch(RuntimeException e) {
                    plugin.getLogger().warning("Chat broadcast failed.");
                }
                completed.accept(success);
            });
        } catch(RuntimeException e) {
            completed.accept(false);
        }
    }
}
