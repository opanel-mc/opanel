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

import java.util.HashSet;
import java.util.Set;
import java.util.function.BooleanSupplier;
import java.util.function.Consumer;

public final class PaperChat implements Listener {
    private volatile Set<Player> onlinePlayers = Set.copyOf(Bukkit.getOnlinePlayers());

    @EventHandler(priority = EventPriority.LOWEST)
    public void onPlayerJoin(PlayerJoinEvent event) {
        var players = new HashSet<Player>(Bukkit.getOnlinePlayers());
        players.add(event.getPlayer());
        onlinePlayers = Set.copyOf(players);
    }

    @EventHandler(priority = EventPriority.MONITOR)
    public void onPlayerQuit(PlayerQuitEvent event) {
        var players = new HashSet<Player>(Bukkit.getOnlinePlayers());
        players.remove(event.getPlayer());
        onlinePlayers = Set.copyOf(players);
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
        Set<Player> players = onlinePlayers;
        if(!players.contains(player) || !viewers.contains(Bukkit.getConsoleSender()) || !viewers.containsAll(players)) return;
        PaperChatSupport.publish(player, PlainTextComponentSerializer.plainText().serialize(event.message()));
    }

    public static void broadcast(JavaPlugin plugin, String text, BooleanSupplier sessionActive, Consumer<Boolean> completed) {
        try {
            Bukkit.getScheduler().runTask(plugin, () -> {
                boolean success = false;
                try {
                    if(plugin.isEnabled() && sessionActive.getAsBoolean()) {
                        PaperChatSupport.broadcast(Bukkit.getConsoleSender(), Bukkit.getOnlinePlayers(), text);
                        success = true;
                    }
                } catch (RuntimeException e) {
                    plugin.getLogger().warning("Chat broadcast failed.");
                }
                completed.accept(success);
            });
        } catch (RuntimeException e) {
            completed.accept(false);
        }
    }
}
