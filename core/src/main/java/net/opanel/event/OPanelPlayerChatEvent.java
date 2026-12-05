package net.opanel.event;

import cn.opanel.api.event.ExtensionEvent;
import net.opanel.extension.api.ExtensionAPI;

public final class OPanelPlayerChatEvent extends OPanelEvent {
    public final String name;
    public final String uuid;
    public final String text;
    public final long time;

    public OPanelPlayerChatEvent(String name, String uuid, String text, long time) {
        this.name = name;
        this.uuid = uuid;
        this.text = text;
        this.time = time;
    }

    @Override
    public ExtensionEvent toAPIEvent(ExtensionAPI api) {
        throw new UnsupportedOperationException();
    }
}
