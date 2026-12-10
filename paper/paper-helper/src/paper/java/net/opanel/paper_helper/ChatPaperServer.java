package net.opanel.paper_helper;

import org.bukkit.Server;
import org.bukkit.plugin.java.JavaPlugin;

import java.util.function.BooleanSupplier;
import java.util.function.Consumer;

public abstract class ChatPaperServer extends BasePaperServer {
    protected ChatPaperServer(JavaPlugin plugin, Server server) {
        super(plugin, server);
    }

    @Override
    public void broadcastChat(String text, BooleanSupplier sessionActive, Consumer<Boolean> completed) {
        PaperChat.broadcast(plugin, text, sessionActive, completed);
    }

    @Override
    public boolean canCapturePlayerChat() {
        return PaperChat.canCapturePlayerChat();
    }
}
