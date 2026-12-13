package net.opanel.controller.api;

import io.javalin.http.Handler;
import io.javalin.http.HttpStatus;
import net.opanel.OPanel;
import net.opanel.config.McpConfiguration;
import net.opanel.controller.BaseController;
import net.opanel.exception.StorageWriteException;
import net.opanel.storage.Storage;
import net.opanel.storage.StorageKey;
import net.opanel.utils.Utils;

import java.util.HashMap;
import java.util.function.Consumer;

public class McpController extends BaseController {
    private volatile McpConfiguration config;

    public McpController(OPanel plugin) {
        super(plugin);

        config = Storage.get().getStoredData(StorageKey.MCP_CONFIG);
    }

    public Handler getMcpEnabled = ctx -> {
        HashMap<String, Object> obj = new HashMap<>();
        obj.put("enabled", config.enabled);
        sendResponse(ctx, obj);
    };

    public Handler toggleMcp = ctx -> {
        final String enabled = ctx.queryParam("enabled");
        if(enabled == null) {
            sendResponse(ctx, HttpStatus.BAD_REQUEST, "Status is missing.");
            return;
        }
        if(config.accessToken == null && enabled.equals("1")) {
            sendResponse(ctx, HttpStatus.FORBIDDEN, "Access token is not set.");
            return;
        }

        try {
            updateConfig(newConfig -> newConfig.enabled = enabled.equals("1"));
            sendResponse(ctx, HttpStatus.OK);
        } catch (StorageWriteException e) {
            sendStorageWriteError(ctx, e);
        }
    };

    public Handler generateAccessToken = ctx -> {
        final String accessToken = "o-"+ Utils.generateRandomCharSequence(48, false);
        try {
            updateConfig(newConfig -> newConfig.accessToken = accessToken);
        } catch (StorageWriteException e) {
            sendStorageWriteError(ctx, e);
            return;
        }

        HashMap<String, Object> obj = new HashMap<>();
        obj.put("accessToken", accessToken);
        sendResponse(ctx, obj);
    };

    public Handler getMaskedAccessToken = ctx -> {
        String accessToken = config.accessToken;
        if(accessToken == null) {
            HashMap<String, Object> obj = new HashMap<>();
            obj.put("maskedAccessToken", null);
            sendResponse(ctx, obj);
            return;
        }

        String masked = new StringBuilder()
            .append(accessToken, 0, 4)
            .append("***")
            .append(accessToken.substring(accessToken.length() - 5))
            .toString();

        HashMap<String, Object> obj = new HashMap<>();
        obj.put("maskedAccessToken", masked);
        sendResponse(ctx, obj);
    };

    private synchronized void updateConfig(Consumer<McpConfiguration> update) throws StorageWriteException {
        McpConfiguration newConfig = new McpConfiguration(config.enabled);
        newConfig.accessToken = config.accessToken;
        update.accept(newConfig);
        Storage.get().setStoredData(StorageKey.MCP_CONFIG, newConfig);
        config = newConfig;
    }
}
