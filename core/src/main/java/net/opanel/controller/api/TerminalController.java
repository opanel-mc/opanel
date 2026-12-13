package net.opanel.controller.api;

import io.javalin.http.Handler;
import io.javalin.http.HttpStatus;
import io.javalin.validation.ValidationException;
import net.opanel.OPanel;
import net.opanel.controller.BaseController;
import net.opanel.exception.StorageWriteException;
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
        ShortcutRequestBodyType reqBody;
        try {
            reqBody = ctx.bodyValidator(ShortcutRequestBodyType.class)
                    .check(body -> isValidShortcutName(body.name()), "Invalid shortcut name.")
                    .check(body -> body.command() != null && !body.command().isBlank(), "Shortcut command is missing.")
                    .get();
        } catch (ValidationException e) {
            sendResponse(ctx, HttpStatus.BAD_REQUEST, getBodyValidationError(e));
            return;
        }

        try {
            synchronized(shortcutsLock) {
                Map<String, String> stored = Storage.get().getStoredData(StorageKey.TERMINAL_SHORTCUTS);
                Map<String, String> shortcuts = new LinkedHashMap<>(stored);
                shortcuts.put(reqBody.name(), reqBody.command());
                Storage.get().setStoredData(StorageKey.TERMINAL_SHORTCUTS, shortcuts);
            }
            sendResponse(ctx, HttpStatus.OK);
        } catch (StorageWriteException e) {
            sendStorageWriteError(ctx, e);
        } catch (Exception e) {
            sendResponse(ctx, HttpStatus.INTERNAL_SERVER_ERROR, e.getMessage());
        }
    };

    public Handler removeShortcut = ctx -> {
        final String name;
        try {
            name = ctx.bodyValidator(ShortcutRequestBodyType.class)
                    .check(body -> isValidShortcutName(body.name()), "Invalid shortcut name.")
                    .get().name();
        } catch (ValidationException e) {
            sendResponse(ctx, HttpStatus.BAD_REQUEST, getBodyValidationError(e));
            return;
        }

        try {
            synchronized(shortcutsLock) {
                Map<String, String> stored = Storage.get().getStoredData(StorageKey.TERMINAL_SHORTCUTS);
                Map<String, String> shortcuts = new LinkedHashMap<>(stored);
                shortcuts.remove(name);
                Storage.get().setStoredData(StorageKey.TERMINAL_SHORTCUTS, shortcuts);
            }
            sendResponse(ctx, HttpStatus.OK);
        } catch (StorageWriteException e) {
            sendStorageWriteError(ctx, e);
        } catch (Exception e) {
            sendResponse(ctx, HttpStatus.INTERNAL_SERVER_ERROR, e.getMessage());
        }
    };

    private static boolean isValidShortcutName(String name) {
        return name != null && !name.isBlank() && name.length() <= SHORTCUT_NAME_MAX_LENGTH;
    }

    private record ShortcutRequestBodyType(String name, String command) {}
}
