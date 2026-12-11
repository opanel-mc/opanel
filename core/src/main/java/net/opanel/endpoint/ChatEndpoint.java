package net.opanel.endpoint;

import io.javalin.websocket.WsConfig;
import io.javalin.websocket.WsContext;
import net.opanel.OPanel;
import net.opanel.event.EventManager;
import net.opanel.event.EventType;
import net.opanel.event.OPanelPlayerChatEvent;

import java.util.ArrayDeque;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.Consumer;

public class ChatEndpoint extends BaseEndpoint {
    private static final int MESSAGE_LIMIT = 3000;
    private static final int TEXT_LIMIT = 256;
    private static final int PUBLISH_QUEUE_LIMIT = 3000;

    private static class ChatPacket<D> extends Packet<D> {
        public static final String INIT = "init";
        public static final String MESSAGE = "message";
        public static final String SEND = "send";

        public ChatPacket(String type, D data) {
            super(type, data);
        }
    }

    private record ChatMessage(long id, long time, String name, String uuid, String text) {}

    private final Object messagesLock = new Object();
    private final AtomicBoolean publishOverflow = new AtomicBoolean();
    private final ArrayDeque<ChatMessage> recentMessages = new ArrayDeque<>();
    private final Consumer<OPanelPlayerChatEvent> chatListener;
    private final ThreadPoolExecutor publisher = new ThreadPoolExecutor(1, 1, 0, TimeUnit.SECONDS,
            new ArrayBlockingQueue<>(PUBLISH_QUEUE_LIMIT), task -> {
                Thread thread = new Thread(task, "opanel-chat-publisher");
                thread.setDaemon(true);
                return thread;
            });
    private long messageId = 0;
    private volatile boolean closed = false;

    public ChatEndpoint(WsConfig ws, OPanel plugin) {
        super(ws, plugin);

        chatListener = (OPanelPlayerChatEvent event) -> {
            submitMessage(() -> publish(event.getTime(), event.getName(), event.getUUID(), event.getText()));
        };

        EventManager.get().on(EventType.PLAYER_CHAT, chatListener);
    }

    @Override
    public void onConnect(WsContext ctx) {
        synchronized(messagesLock) {
            if(closed) {
                ctx.closeSession(1000, "Server is stopping.");
                return;
            }
            subscribe(ctx.session, ChatPacket.SEND, String.class, (msgCtx, text) -> sendChat(text));
            sendMessage(ctx.session, new ChatPacket<>(ChatPacket.INIT, Map.of(
                    "messageLimit", MESSAGE_LIMIT,
                    "messages", List.copyOf(recentMessages)
            )));
        }
    }

    @Override
    public void onShutdown() {
        synchronized(messagesLock) {
            closed = true;
            EventManager.get().off(EventType.PLAYER_CHAT, chatListener);
            publisher.shutdownNow();
            recentMessages.clear();
        }
    }

    private void sendChat(String input) {
        if(closed || input == null || containsInvalidChar(input)) return;

        String text = input.strip();
        if(text.isEmpty() || text.codePointCount(0, text.length()) > TEXT_LIMIT) return;

        server.broadcastChat(text);
        long time = System.currentTimeMillis();
        submitMessage(() -> publish(time, "Server", null, text));
    }

    private boolean containsInvalidChar(String text) {
        return text.codePoints().anyMatch(c -> Character.isISOControl(c) || c == 0x2028 || c == 0x2029);
    }

    private void submitMessage(Runnable task) {
        try {
            publisher.execute(task);
        } catch (RejectedExecutionException e) {
            if(!publisher.isShutdown() && publishOverflow.compareAndSet(false, true)) {
                plugin.logger.warn("Chat publish queue is full. Some messages were not sent to the panel.");
            }
        }
    }

    private void publish(long time, String name, String uuid, String text) {
        int length = text.codePointCount(0, text.length());
        if(length > TEXT_LIMIT) {
            text = text.substring(0, text.offsetByCodePoints(0, TEXT_LIMIT)) + "…";
        }
        synchronized(messagesLock) {
            if(closed) return;
            ChatMessage message = new ChatMessage(++messageId, time, name, uuid, text);
            if(recentMessages.size() == MESSAGE_LIMIT) {
                recentMessages.removeFirst();
            }
            recentMessages.addLast(message);
            publishOverflow.set(false);
            broadcast(new ChatPacket<>(ChatPacket.MESSAGE, message));
        }
    }
}
