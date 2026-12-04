package net.opanel.paper_helper;

import net.kyori.adventure.audience.Audience;
import net.kyori.adventure.text.Component;
import net.opanel.event.EventManager;
import net.opanel.event.EventType;
import net.opanel.event.OPanelPlayerChatEvent;
import org.bukkit.entity.Player;

final class PaperChatSupport {
    private PaperChatSupport() { }

    static void publish(Player player, String text) {
        EventManager.get().emit(EventType.PLAYER_CHAT, new OPanelPlayerChatEvent(
                player.getName(), player.getUniqueId().toString(), text, System.currentTimeMillis()));
    }

    static void broadcast(Audience console, Iterable<? extends Audience> players, String text) {
        Component message = Component.translatable("chat.type.announcement", Component.text("Server"), Component.text(text));
        console.sendMessage(message);
        for(Audience player : players) player.sendMessage(message);
    }
}
