package net.opanel.controller.api;

import io.javalin.http.Handler;
import io.javalin.http.HttpStatus;
import net.opanel.OPanel;
import net.opanel.config.OpenAPIConfiguration;
import net.opanel.controller.BaseController;
import net.opanel.exception.StorageWriteException;
import net.opanel.storage.Storage;
import net.opanel.storage.StorageKey;

import java.util.HashMap;
import java.util.function.Consumer;

public class OpenAPIController extends BaseController {
    private volatile OpenAPIConfiguration config;

    public OpenAPIController(OPanel plugin) {
        super(plugin);

        OpenAPIConfiguration storedConfig = Storage.get().getStoredData(StorageKey.OPEN_API_CONFIG);
        HashMap<String, Boolean> interfaces = OpenAPIConfiguration.createDefaultInterfaces();
        if(storedConfig != null && storedConfig.interfaces != null) {
            storedConfig.interfaces.forEach((name, enabled) -> {
                if(enabled != null) interfaces.put(name, enabled);
            });
        }
        config = new OpenAPIConfiguration(storedConfig != null && storedConfig.enabled, interfaces);
    }

    public Handler getOpenAPIEnabled = ctx -> {
        HashMap<String, Object> obj = new HashMap<>();
        obj.put("enabled", config.enabled);
        sendResponse(ctx, obj);
    };

    public Handler toggleOpenAPI = ctx -> {
        final String enabled = ctx.queryParam("enabled");
        if(enabled == null) {
            sendResponse(ctx, HttpStatus.BAD_REQUEST, "Status is missing.");
            return;
        }

        try {
            updateConfig(newConfig -> newConfig.enabled = enabled.equals("1"));
            sendResponse(ctx, HttpStatus.OK);
        } catch (StorageWriteException e) {
            sendStorageWriteError(ctx, e);
        }
    };

    public Handler getInterfaceEnabled = ctx -> {
        final String interfaceName = ctx.pathParam("interfaceName");
        if(!OpenAPIConfiguration.isValidInterfaceName(interfaceName)) {
            sendResponse(ctx, HttpStatus.BAD_REQUEST, "Unknown interface name.");
            return;
        }

        HashMap<String, Object> obj = new HashMap<>();
        obj.put("enabled", config.interfaces.get(interfaceName));
        sendResponse(ctx, obj);
    };

    public Handler toggleInterface = ctx -> {
        final String interfaceName = ctx.pathParam("interfaceName");
        if(!OpenAPIConfiguration.isValidInterfaceName(interfaceName)) {
            sendResponse(ctx, HttpStatus.BAD_REQUEST, "Unknown interface name.");
            return;
        }

        final String enabled = ctx.queryParam("enabled");
        if(enabled == null) {
            sendResponse(ctx, HttpStatus.BAD_REQUEST, "Status is missing.");
            return;
        }

        try {
            updateConfig(newConfig -> newConfig.interfaces.put(interfaceName, enabled.equals("1")));
            sendResponse(ctx, HttpStatus.OK);
        } catch (StorageWriteException e) {
            sendStorageWriteError(ctx, e);
        }
    };

    private synchronized void updateConfig(Consumer<OpenAPIConfiguration> update) throws StorageWriteException {
        OpenAPIConfiguration newConfig = new OpenAPIConfiguration(config.enabled, new HashMap<>(config.interfaces));
        update.accept(newConfig);
        Storage.get().setStoredData(StorageKey.OPEN_API_CONFIG, newConfig);
        config = newConfig;
    }
}
