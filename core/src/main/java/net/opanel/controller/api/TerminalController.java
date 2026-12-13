package net.opanel.controller.api;

import com.google.gson.JsonParseException;
import io.javalin.http.BadRequestResponse;
import io.javalin.http.Handler;
import io.javalin.http.HttpStatus;
import net.opanel.OPanel;
import net.opanel.controller.BaseController;
import net.opanel.storage.Storage;
import net.opanel.storage.StorageKey;

import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.Map;

public class TerminalController extends BaseController {
    private static final int SHORTCUT_NAME_MAX_LENGTH = 30;

    private final Object shortcutsLock = new Object();

    public TerminalController(OPanel plugin) {
        super(plugin);
    }

    public Handler getCommands = ctx -> { // for mcp
        HashMap<String, Object> obj = new HashMap<>();
        obj.put("commands", plugin.getServer().getCommands());
        sendResponse(ctx, obj);
    };

    public Handler sendCommand = ctx -> { // for mcp
        String command = ctx.body();
        if(command.startsWith("/")) {
            command = command.substring(1);
        }

        try {
            plugin.getServer().sendServerCommand(command);
            sendResponse(ctx, HttpStatus.OK);
        } catch (Exception e) {
            sendResponse(ctx, HttpStatus.INTERNAL_SERVER_ERROR, e.getMessage());
        }
    };

    public Handler getShortcuts = ctx -> {
        HashMap<String, Object> obj = new HashMap<>();
        synchronized(shortcutsLock) {
            obj.put("shortcuts", Storage.get().getStoredData(StorageKey.TERMINAL_SHORTCUTS));
        }
        sendResponse(ctx, obj);
    };

    public Handler updateShortcut = ctx -> {
        try {
            ShortcutRequestBodyType reqBody = ctx.bodyAsClass(ShortcutRequestBodyType.class);
            final String name = reqBody.name();
            if(name.isBlank() || name.length() > SHORTCUT_NAME_MAX_LENGTH) {
                sendResponse(ctx, HttpStatus.BAD_REQUEST, "Invalid shortcut name.");
                return;
            }
            if(reqBody.command() == null || reqBody.command().isBlank()) {
                sendResponse(ctx, HttpStatus.BAD_REQUEST, "Shortcut command is missing.");
                return;
            }

            synchronized(shortcutsLock) {
                Map<String, String> stored = Storage.get().getStoredData(StorageKey.TERMINAL_SHORTCUTS);
                Map<String, String> shortcuts = new LinkedHashMap<>(stored);
                shortcuts.put(name, reqBody.command());
                Storage.get().setStoredData(StorageKey.TERMINAL_SHORTCUTS, shortcuts);
            }
            sendResponse(ctx, HttpStatus.OK);
        } catch (JsonParseException | BadRequestResponse e) {
            sendResponse(ctx, HttpStatus.BAD_REQUEST, "Invalid request body.");
        } catch (Exception e) {
            sendResponse(ctx, HttpStatus.INTERNAL_SERVER_ERROR, e.getMessage());
        }
    };

    public Handler removeShortcut = ctx -> {
        try {
            ShortcutRequestBodyType reqBody = ctx.bodyAsClass(ShortcutRequestBodyType.class);
            final String name = reqBody.name();
            if(name.isBlank() || name.length() > SHORTCUT_NAME_MAX_LENGTH) {
                sendResponse(ctx, HttpStatus.BAD_REQUEST, "Invalid shortcut name.");
                return;
            }

            synchronized(shortcutsLock) {
                Map<String, String> stored = Storage.get().getStoredData(StorageKey.TERMINAL_SHORTCUTS);
                Map<String, String> shortcuts = new LinkedHashMap<>(stored);
                shortcuts.remove(name);
                Storage.get().setStoredData(StorageKey.TERMINAL_SHORTCUTS, shortcuts);
            }
            sendResponse(ctx, HttpStatus.OK);
        } catch (JsonParseException | BadRequestResponse e) {
            sendResponse(ctx, HttpStatus.BAD_REQUEST, "Invalid request body.");
        } catch (Exception e) {
            sendResponse(ctx, HttpStatus.INTERNAL_SERVER_ERROR, e.getMessage());
        }
    };

    private record ShortcutRequestBodyType(String name, String command) {}
}
