package net.opanel.event;

import cn.opanel.api.event.ExtensionEvent;
import net.opanel.extension.api.ExtensionAPI;

public class OPanelPlayerChatEvent extends OPanelEvent {
    private final String name;
    private final String uuid;
    private final String text;
    private final long time;

    public OPanelPlayerChatEvent(String name, String uuid, String text, long time) {
        this.name = name;
        this.uuid = uuid;
        this.text = text;
        this.time = time;
    }

    public String getName() {
        return name;
    }

    public String getUUID() {
        return uuid;
    }

    public String getText() {
        return text;
    }

    public long getTime() {
        return time;
    }

    @Override
    public ExtensionEvent toAPIEvent(ExtensionAPI api) {
        throw new UnsupportedOperationException("OPanelPlayerChatEvent is not open to extension API.");
    }
}
