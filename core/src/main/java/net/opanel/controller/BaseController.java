package net.opanel.controller;

import io.javalin.http.ContentType;
import io.javalin.http.Context;
import io.javalin.http.HttpStatus;
import io.javalin.validation.ValidationError;
import io.javalin.validation.ValidationException;
import net.opanel.OPanel;
import net.opanel.common.OPanelServer;
import net.opanel.exception.StorageWriteException;

import java.io.*;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.List;
import java.util.function.Consumer;

public abstract class BaseController {
    private static final HashMap<Class<? extends BaseController>, BaseController> instances = new HashMap<>();

    protected final OPanel plugin;
    protected final OPanelServer server;

    public BaseController(OPanel plugin) {
        this.plugin = plugin;
        server = plugin.getServer();

        if(instances.containsKey(getClass())) {
            throw new IllegalStateException(getClass().getName() +" has been instantiated and registered before");
        }
        instances.put(getClass(), this);
    }

    protected void sendResponse(Context ctx, HttpStatus status) {
        sendResponse(ctx, status, status.getMessage());
    }

    protected void sendResponse(Context ctx, HttpStatus status, String msg) {
        ctx.status(status);

        HashMap<String, Object> jsonObj = new HashMap<>();
        jsonObj.put("code", status.getCode());
        jsonObj.put("error", msg);
        ctx.json(jsonObj);
    }

    protected void sendResponse(Context ctx, HashMap<String, Object> jsonObj) {
        HttpStatus okStatus = HttpStatus.OK;
        ctx.status(okStatus);

        jsonObj.put("code", okStatus.getCode());
        jsonObj.put("error", "");
        ctx.json(jsonObj);
    }

    protected void sendContent(Context ctx, byte[] bytes, ContentType contentType, String fileName) {
        if(fileName != null) {
            ctx.header("Content-Disposition", "attachment; filename=\""+ fileName +"\"");
        }
        sendContent(ctx, bytes, contentType);
    }

    protected void sendContent(Context ctx, byte[] bytes, ContentType contentType) {
        ctx.status(HttpStatus.OK);

        try(InputStream is = new ByteArrayInputStream(bytes)) {
            ctx.result(""); // Clear the response content before writing
            ctx.writeSeekableStream(is, contentType.toString());
        } catch (IOException e) {
            e.printStackTrace();
            sendResponse(ctx, HttpStatus.INTERNAL_SERVER_ERROR, e.getMessage());
        }
    }

    protected void sendContent(Context ctx, Path filePath, ContentType contentType) {
        sendContent(ctx, filePath, contentType, null);
    }

    protected void sendContent(Context ctx, Path filePath, ContentType contentType, String fileName) {
        sendContent(ctx, filePath, contentType, fileName, is -> {});
    }

    protected void sendContent(Context ctx, Path filePath, ContentType contentType, String fileName, Consumer<InputStream> onOpen) {
        if(fileName != null) {
            ctx.header("Content-Disposition", "attachment; filename=\""+ fileName +"\"");
        }
        ctx.status(HttpStatus.OK);

        try {
            long fileSize = Files.size(filePath);
            InputStream is = Files.newInputStream(filePath);
            onOpen.accept(is);
            ctx.writeSeekableStream(is, contentType.toString(), fileSize);
        } catch (IOException e) {
            e.printStackTrace();
            sendResponse(ctx, HttpStatus.INTERNAL_SERVER_ERROR, e.getMessage());
        }
    }

    protected void sendBodyValidationError(Context ctx, ValidationException e) {
        String errMsg = e.getErrors().values().stream()
                .flatMap(List::stream)
                .map(ValidationError::getMessage)
                .filter(message -> !message.equals("DESERIALIZATION_FAILED") && !message.equals("NULLCHECK_FAILED"))
                .findFirst()
                .orElse("Request body is invalid.");
        sendResponse(ctx, HttpStatus.BAD_REQUEST, errMsg);
    }

    protected void sendStorageWriteError(Context ctx, StorageWriteException e) {
        plugin.logger.error(e.getMessage());
        sendResponse(ctx, HttpStatus.INTERNAL_SERVER_ERROR, "Failed to save data.");
    }

    protected boolean handleEtag(Context ctx, String etag) {
        ctx.header("ETag", etag);
        String ifNoneMatch = ctx.header("If-None-Match");
        return ifNoneMatch != null && ifNoneMatch.equals(etag);
    }

    @SuppressWarnings("unchecked")
    protected <C extends BaseController> C getControllerInstance(Class<C> controllerClass) {
        return (C) instances.get(controllerClass);
    }

    public static void unregisterAllControllerInstances() {
        instances.clear();
    }

    public String getClientIp(Context ctx) {
        boolean enable = plugin.getConfig().proxyHeaders;
        if(enable) {
            String ip = getIpFromHeader(ctx, "X-Forwarded-For");
            if(ip != null) return ip;

            ip = getIpFromHeader(ctx, "X-Real-IP");
            if(ip != null) return ip;
        }
        return ctx.ip();
    }

    private static String getIpFromHeader(Context ctx, String headerName) {
        String ip = ctx.header(headerName);
        if(ip != null && !ip.isEmpty()) {
            if("X-Forwarded-For".equalsIgnoreCase(headerName)) {
                String[] ips = ip.split(",");
                for(String part : ips) {
                    String trimmed = part.trim();
                    if(!trimmed.isEmpty() && !"unknown".equalsIgnoreCase(trimmed) && !"null".equalsIgnoreCase(trimmed) && !"-".equals(trimmed)) {
                        return trimmed;
                    }
                }
                return null;
            }
            ip = ip.trim();
            if(ip.isEmpty()) {
                return null;
            }
            if(!"unknown".equalsIgnoreCase(ip) && !"null".equalsIgnoreCase(ip) && !"-".equals(ip)) {
                return ip;
            }
        }
        return null;
    }
}
