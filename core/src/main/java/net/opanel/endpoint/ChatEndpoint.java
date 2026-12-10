package net.opanel.endpoint;

import io.javalin.websocket.WsCloseContext;
import io.javalin.websocket.WsConfig;
import io.javalin.websocket.WsContext;
import net.opanel.OPanel;
import net.opanel.common.features.ChatFeature;
import net.opanel.event.EventManager;
import net.opanel.event.EventType;
import net.opanel.event.OPanelPlayerChatEvent;
import net.opanel.web.JwtManager;
import org.eclipse.jetty.websocket.api.Session;

import java.net.URI;
import java.util.ArrayDeque;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.Consumer;

public final class ChatEndpoint extends BaseEndpoint {
    private static final int MESSAGE_LIMIT = 3000;
    private static final int TEXT_LIMIT = 256;
    private static final int PUBLISH_QUEUE_LIMIT = 3000;
    private static final long SEND_INTERVAL_NANOS = TimeUnit.MILLISECONDS.toNanos(500);
    private static final long SEND_MAX_AGE_NANOS = TimeUnit.SECONDS.toNanos(8);

    private record SendRequest(long requestId, String text) {}
    private record SendResult(long requestId, String status) {}
    private record Client(String token, long lastSendNanos) {}
    private record Init(boolean playerCapturePaused, int messageLimit, List<Message> messages) {}
    private record Message(long id, long time, String name, String uuid, String text) {}

    private final ChatFeature chat;
    private final AtomicBoolean publishOverflow = new AtomicBoolean();
    private final ArrayDeque<Message> recentMessages = new ArrayDeque<>();
    private final Map<Session, Client> clients = new HashMap<>();
    private final Consumer<OPanelPlayerChatEvent> listener;
    private final ThreadPoolExecutor publisher = new ThreadPoolExecutor(1, 1, 0, TimeUnit.SECONDS,
            new ArrayBlockingQueue<>(PUBLISH_QUEUE_LIMIT), task -> {
                Thread thread = new Thread(task, "opanel-chat-publisher");
                thread.setDaemon(true);
                return thread;
            });
    private long messageId;
    private volatile boolean closed;

    public ChatEndpoint(WsConfig ws, OPanel plugin, ChatFeature chat) {
        super(ws, plugin);
        this.chat = chat;
        listener = event -> submitMessage(() -> publish(event.time, event.name, event.uuid, event.text));
        EventManager.get().on(EventType.PLAYER_CHAT, listener);
    }

    @Override
    public synchronized void onConnect(WsContext ctx) {
        if(closed || !isAllowedOrigin(ctx)) {
            ctx.closeSession(1008, "Forbidden chat connection.");
            return;
        }
        clients.put(ctx.session, new Client(ctx.cookie("token"), System.nanoTime() - SEND_INTERVAL_NANOS));
        subscribe(ctx.session, "send", SendRequest.class, this::sendChat);
        sendMessage(ctx.session, new Packet<>("init", new Init(!chat.canCapturePlayerChat(), MESSAGE_LIMIT, List.copyOf(recentMessages))));
    }

    private boolean isAllowedOrigin(WsContext ctx) {
        String origin = ctx.header("Origin");
        String host = ctx.host();
        if(origin == null) return false;

        String scheme = ctx.session.isSecure() ? "https" : "http";
        String forwardedPort = null;
        String forwarded = null;
        boolean proxyHeaders = plugin.getConfig().proxyHeaders;
        if(proxyHeaders) {
            String forwardedHost = ctx.header("X-Forwarded-Host");
            if(forwardedHost != null) host = forwardedHost.trim();
            forwardedPort = ctx.header("X-Forwarded-Port");
            forwarded = ctx.header("X-Forwarded-Proto");
            if(forwarded != null) {
                // Proxies may forward the WebSocket scheme instead of the HTTP one.
                if("ws".equalsIgnoreCase(forwarded)) forwarded = "http";
                else if("wss".equalsIgnoreCase(forwarded)) forwarded = "https";
                if(!"http".equalsIgnoreCase(forwarded) && !"https".equalsIgnoreCase(forwarded)) return false;
                scheme = forwarded;
            }
        }

        if(host == null) return false;
        try {
            URI source = URI.create(origin);
            URI target = URI.create(scheme + "://" + host);
            if(target.getHost() == null || target.getRawUserInfo() != null || !target.getRawPath().isEmpty()
                    || target.getRawQuery() != null || target.getRawFragment() != null) return false;
            if(source.getHost() == null || !source.getHost().equalsIgnoreCase(target.getHost())
                    || source.getRawUserInfo() != null || !source.getRawPath().isEmpty()
                    || source.getRawQuery() != null || source.getRawFragment() != null) return false;

            if("http".equalsIgnoreCase(source.getScheme()) && source.getPort() == 3001
                    && ("localhost".equalsIgnoreCase(target.getHost()) || "127.0.0.1".equals(target.getHost()))
                    && target.getPort() == 3000 && "http".equalsIgnoreCase(scheme)) return true;

            if(!scheme.equalsIgnoreCase(source.getScheme())) {
                // Browsers attest the public origin even when a proxy terminates TLS.
                if(forwarded != null || !"http".equals(scheme) || !"https".equalsIgnoreCase(source.getScheme())
                        || !"same-origin".equals(ctx.header("Sec-Fetch-Site"))) return false;
                scheme = "https";
            }
            int defaultPort = "https".equalsIgnoreCase(scheme) ? 443 : 80;
            int targetPort = target.getPort();
            if(forwardedPort != null) {
                int port = Integer.parseInt(forwardedPort.trim());
                if(port < 1 || port > 65535 || (targetPort != -1 && targetPort != port)) return false;
                targetPort = port;
            }
            return (source.getPort() == -1 ? defaultPort : source.getPort())
                    == (targetPort == -1 ? defaultPort : targetPort);
        } catch(IllegalArgumentException e) {
            return false;
        }
    }

    private void sendChat(WsContext ctx, SendRequest request) {
        long receivedAt = System.nanoTime();
        String token = ctx.cookie("token");
        if(!isAuthorized(token)) {
            ctx.closeSession(1008, "Unauthorized.");
            return;
        }
        if(request == null || request.requestId() <= 0) return;
        String input = request.text();
        if(input == null || input.length() > TEXT_LIMIT * 2 || input.isBlank()
                || input.codePointCount(0, input.length()) > TEXT_LIMIT
                || input.codePoints().anyMatch(c -> Character.isISOControl(c) || c == 0x2028 || c == 0x2029)) {
            sendResult(ctx.session, request.requestId(), "invalid");
            return;
        }

        synchronized(this) {
            Client previous = clients.get(ctx.session);
            if(previous == null) return;
            long now = System.nanoTime();
            if(now - previous.lastSendNanos() < SEND_INTERVAL_NANOS) {
                sendResult(ctx.session, request.requestId(), "rate");
                return;
            }
            clients.put(ctx.session, new Client(previous.token(), now));
        }

        String text = input.strip();
        var webServer = plugin.getWebServer();
        Object sessionToken = webServer.getSessionToken();
        chat.broadcastChat(text, () -> !closed && webServer.isSessionActive(sessionToken)
                        && System.nanoTime() - receivedAt < SEND_MAX_AGE_NANOS && isAuthorized(token),
                success -> onBroadcastComplete(ctx.session, request.requestId(), text, success));
    }

    private void onBroadcastComplete(Session session, long requestId, String text, boolean success) {
        if(!success) {
            sendResult(session, requestId, "failed");
            return;
        }
        long time = System.currentTimeMillis();
        boolean queued = submitMessage(() -> publish(time, "Server", null, text));
        sendResult(session, requestId, queued ? "sent" : "unsynced");
    }

    private void sendResult(Session session, long requestId, String status) {
        sendMessage(session, new Packet<>("send-result", new SendResult(requestId, status)));
    }

    private boolean submitMessage(Runnable task) {
        try {
            publisher.execute(task);
            return true;
        } catch (RejectedExecutionException e) {
            if(!publisher.isShutdown() && publishOverflow.compareAndSet(false, true)) {
                plugin.logger.warn("Chat publish queue is full. Some messages were not sent to the panel.");
            }
            return false;
        }
    }

    private boolean isAuthorized(String token) {
        var config = plugin.getConfig();
        return token != null && JwtManager.verifyToken(token, config.accessKey, config.salt);
    }

    private synchronized void publish(long time, String name, String uuid, String text) {
        int length = text.codePointCount(0, text.length());
        if(length > TEXT_LIMIT) text = text.substring(0, text.offsetByCodePoints(0, TEXT_LIMIT)) + "…";
        if(closed) return;
        Message message = new Message(++messageId, time, name, uuid, text);
        if(recentMessages.size() == MESSAGE_LIMIT) recentMessages.removeFirst();
        recentMessages.addLast(message);
        publishOverflow.set(false);
        broadcast(new Packet<>("message", message), session -> {
            Client client = clients.get(session);
            if(client == null) return false;
            if(isAuthorized(client.token())) return true;
            session.close(1008, "Unauthorized.", org.eclipse.jetty.websocket.api.Callback.NOOP);
            return false;
        });
    }

    @Override
    public synchronized void onClose(WsCloseContext ctx) {
        clients.remove(ctx.session);
    }

    @Override
    public synchronized void onShutdown() {
        closed = true;
        EventManager.get().off(EventType.PLAYER_CHAT, listener);
        publisher.shutdownNow();
        clients.clear();
        recentMessages.clear();
    }
}
