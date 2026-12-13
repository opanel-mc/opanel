package net.opanel.controller.api;

import io.javalin.http.Handler;
import io.javalin.http.HttpStatus;
import net.opanel.OPanel;
import net.opanel.common.OPanelSave;
import net.opanel.common.OPanelServer;
import net.opanel.common.ServerType;
import net.opanel.common.features.CodeOfConductFeature;
import net.opanel.common.features.PaperConfigFeature;
import net.opanel.controller.BaseController;
import net.opanel.exception.StorageWriteException;
import net.opanel.storage.Storage;
import net.opanel.storage.StorageKey;
import net.opanel.utils.Utils;

import java.io.IOException;
import java.nio.file.NoSuchFileException;
import java.util.HashMap;

public class ControlController extends BaseController {
    public ControlController(OPanel plugin) {
        super(plugin);
    }

    public Handler getServerProperties = ctx -> {
        try {
            HashMap<String, Object> obj = new HashMap<>();
            obj.put("properties", Utils.stringToBase64(OPanelServer.getPropertiesContent()));
            sendResponse(ctx, obj);
        } catch (IOException e) {
            e.printStackTrace();
            sendResponse(ctx, HttpStatus.INTERNAL_SERVER_ERROR, e.getMessage());
        }
    };

    public Handler setServerProperties = ctx -> {
        try {
            final String properties = ctx.body();
            if(properties.isEmpty()) {
                sendResponse(ctx, HttpStatus.BAD_REQUEST, "server.properties content is missing.");
                return;
            }

            OPanelServer.writePropertiesContent(Utils.base64ToString(properties));
            sendResponse(ctx, HttpStatus.OK);
        } catch (IOException e) {
            e.printStackTrace();
            sendResponse(ctx, HttpStatus.INTERNAL_SERVER_ERROR, e.getMessage());
        }
    };

    public Handler getCodeOfConducts = ctx -> {
        HashMap<String, Object> obj = new HashMap<>();

        if(!(server instanceof CodeOfConductFeature codeOfConductFeature)) {
            sendResponse(ctx, HttpStatus.SERVICE_UNAVAILABLE, "Minecraft versions lower than 1.21.9 don't support server code-of-conduct.");
            return;
        }

        try {
            HashMap<String, String> codeOfConducts = codeOfConductFeature.getCodeOfConducts();
            codeOfConducts.replaceAll((lang, content) -> Utils.stringToBase64(content));

            obj.put("codeOfConducts", codeOfConducts);
            sendResponse(ctx, obj);
        } catch (IOException e) {
            e.printStackTrace();
            sendResponse(ctx, HttpStatus.INTERNAL_SERVER_ERROR, e.getMessage());
        }
    };

    public Handler changeCodeOfConduct = ctx -> {
        if(!(server instanceof CodeOfConductFeature codeOfConductFeature)) {
            sendResponse(ctx, HttpStatus.SERVICE_UNAVAILABLE, "Minecraft versions lower than 1.21.9 don't support server code-of-conduct.");
            return;
        }

        try {
            final String lang = ctx.queryParam("lang");
            if(lang == null) {
                sendResponse(ctx, HttpStatus.BAD_REQUEST, "Language is missing.");
                return;
            }
            if(!isValidCodeOfConductLanguage(lang)) {
                sendResponse(ctx, HttpStatus.BAD_REQUEST, "Language is invalid.");
                return;
            }

            final String content = ctx.body();
            codeOfConductFeature.updateOrCreateCodeOfConduct(lang, !content.isEmpty() ? Utils.base64ToString(content) : "");
            sendResponse(ctx, HttpStatus.OK);
        } catch (IOException e) {
            e.printStackTrace();
            sendResponse(ctx, HttpStatus.INTERNAL_SERVER_ERROR, e.getMessage());
        }
    };

    public Handler removeCodeOfConduct = ctx -> {
        if(!(server instanceof CodeOfConductFeature codeOfConductFeature)) {
            sendResponse(ctx, HttpStatus.SERVICE_UNAVAILABLE, "Minecraft versions lower than 1.21.9 don't support server code-of-conduct.");
            return;
        }

        try {
            final String lang = ctx.queryParam("lang");
            if(lang == null) {
                sendResponse(ctx, HttpStatus.BAD_REQUEST, "Language is missing.");
                return;
            }
            if(!isValidCodeOfConductLanguage(lang)) {
                sendResponse(ctx, HttpStatus.BAD_REQUEST, "Language is invalid.");
                return;
            }

            codeOfConductFeature.removeCodeOfConduct(lang);
            sendResponse(ctx, HttpStatus.OK);
        } catch (IOException e) {
            e.printStackTrace();
            sendResponse(ctx, HttpStatus.INTERNAL_SERVER_ERROR, e.getMessage());
        }
    };

    public Handler stopServer = ctx -> {
        server.stop();
        sendResponse(ctx, HttpStatus.OK);
    };

    public Handler reloadServer = ctx -> {
        server.reload();
        sendResponse(ctx, HttpStatus.OK);
    };

    public Handler restartServer = ctx -> {
        final String launchCommand = Storage.get().getStoredData(StorageKey.LAUNCH_COMMAND);
        if(launchCommand == null || launchCommand.isBlank()) {
            sendResponse(ctx, HttpStatus.NOT_ACCEPTABLE, "Launch command is not set.");
            return;
        }
        server.restart(plugin.getConfig().serverRestartDelay);
        sendResponse(ctx, HttpStatus.OK);
    };

    public Handler switchSave = ctx -> {
        final String saveName = ctx.queryParam("save");
        if(saveName == null) {
            sendResponse(ctx, HttpStatus.BAD_REQUEST, "Save name is missing.");
            return;
        }
        if(!Utils.isSafeFileName(saveName)) {
            sendResponse(ctx, HttpStatus.BAD_REQUEST, "Illegal save name.");
            return;
        }

        OPanelSave save = server.getSave(saveName);
        if(save == null) {
            sendResponse(ctx, HttpStatus.NOT_FOUND, "Cannot find the save.");
            return;
        }

        try {
            save.setToCurrent();
            sendResponse(ctx, HttpStatus.OK);
        } catch (IOException e) {
            e.printStackTrace();
            sendResponse(ctx, HttpStatus.INTERNAL_SERVER_ERROR, e.getMessage());
        }
    };

    public Handler getPaperServerConfig = ctx -> {
        if(!(server instanceof PaperConfigFeature paperConfigFeature)) {
            sendResponse(ctx, HttpStatus.SERVICE_UNAVAILABLE, "This server is not a Paper server.");
            return;
        }

        ServerType serverType = server.getServerType();
        try {
            HashMap<String, Object> obj = new HashMap<>();
            obj.put("bukkit", Utils.stringToBase64(paperConfigFeature.getPaperServerConfigContent("bukkit")));
            obj.put("spigot", Utils.stringToBase64(paperConfigFeature.getPaperServerConfigContent("spigot")));
            obj.put("paper", Utils.stringToBase64(paperConfigFeature.getPaperServerConfigContent("paper")));
            if(serverType == ServerType.LEAVES) {
                obj.put("leaves", Utils.stringToBase64(
                    paperConfigFeature.getPaperServerConfigContent("leaves")
                ));
            }
            sendResponse(ctx, obj);
        } catch (IllegalArgumentException e) {
            sendResponse(ctx, HttpStatus.BAD_REQUEST, "Unknown target.");
        } catch (NoSuchFileException e) {
            sendResponse(ctx, HttpStatus.NOT_FOUND, "Cannot find the target Paper server config.");
        } catch (IOException e) {
            e.printStackTrace();
            sendResponse(ctx, HttpStatus.INTERNAL_SERVER_ERROR, e.getMessage());
        }
    };

    public Handler setPaperServerConfig = ctx -> {
        if(!(server instanceof PaperConfigFeature paperConfigFeature)) {
            sendResponse(ctx, HttpStatus.SERVICE_UNAVAILABLE, "This server is not a Paper server.");
            return;
        }

        try {
            final String target = ctx.queryParam("target");
            if(target == null) {
                sendResponse(ctx, HttpStatus.BAD_REQUEST, "Target is missing.");
                return;
            }

            final String content = ctx.body();
            if(content.isEmpty()) {
                sendResponse(ctx, HttpStatus.BAD_REQUEST, "Config content is missing.");
                return;
            }

            paperConfigFeature.writePaperServerConfigContent(target, Utils.base64ToString(content));
            sendResponse(ctx, HttpStatus.OK);
        } catch (IllegalArgumentException e) {
            sendResponse(ctx, HttpStatus.BAD_REQUEST, "Unknown target.");
        } catch (NoSuchFileException e) {
            sendResponse(ctx, HttpStatus.NOT_FOUND, "Cannot find the target Paper server config.");
        } catch (IOException e) {
            e.printStackTrace();
            sendResponse(ctx, HttpStatus.INTERNAL_SERVER_ERROR, e.getMessage());
        }
    };

    public Handler getPaperWorldConfig = ctx -> {
        if(!(server instanceof PaperConfigFeature paperConfigFeature)) {
            sendResponse(ctx, HttpStatus.SERVICE_UNAVAILABLE, "This server is not a Paper server.");
            return;
        }

        try {
            final String worldName = ctx.queryParam("world");
            if(worldName != null && !Utils.isSafeFileName(worldName)) {
                sendResponse(ctx, HttpStatus.BAD_REQUEST, "Illegal world name.");
                return;
            }

            HashMap<String, Object> obj = new HashMap<>();
            if(worldName == null) {
                obj.put("config", paperConfigFeature.getPaperWorldDefaultsConfigContent());
            } else {
                obj.put("config", paperConfigFeature.getPaperWorldConfigContent(worldName));
            }
            sendResponse(ctx, obj);
        } catch (NoSuchFileException e) {
            sendResponse(ctx, HttpStatus.NOT_FOUND, "Cannot find the world config.");
        } catch (IOException e) {
            e.printStackTrace();
            sendResponse(ctx, HttpStatus.INTERNAL_SERVER_ERROR, e.getMessage());
        }
    };

    public Handler setPaperWorldConfig = ctx -> {
        if(!(server instanceof PaperConfigFeature paperConfigFeature)) {
            sendResponse(ctx, HttpStatus.SERVICE_UNAVAILABLE, "This server is not a Paper server.");
            return;
        }

        try {
            final String worldName = ctx.queryParam("world");
            if(worldName != null && !Utils.isSafeFileName(worldName)) {
                sendResponse(ctx, HttpStatus.BAD_REQUEST, "Illegal world name.");
                return;
            }

            final String content = ctx.body();
            if(content.isEmpty()) {
                sendResponse(ctx, HttpStatus.BAD_REQUEST, "Config content is missing.");
                return;
            }

            if(worldName == null) {
                paperConfigFeature.writePaperWorldDefaultsConfigContent(Utils.base64ToString(content));
            } else {
                paperConfigFeature.writePaperWorldConfigContent(worldName, Utils.base64ToString(content));
            }
            sendResponse(ctx, HttpStatus.OK);
        } catch (NoSuchFileException e) {
            sendResponse(ctx, HttpStatus.NOT_FOUND, "Cannot find the world config.");
        } catch (IOException e) {
            e.printStackTrace();
            sendResponse(ctx, HttpStatus.INTERNAL_SERVER_ERROR, e.getMessage());
        }
    };

    public Handler getLaunchCommand = ctx -> {
        HashMap<String, Object> obj = new HashMap<>();
        obj.put("launchCommand", Storage.get().getStoredData(StorageKey.LAUNCH_COMMAND));
        sendResponse(ctx, obj);
    };

    public Handler setLaunchCommand = ctx -> {
        try {
            final String launchCommand = ctx.body();

            Storage.get().setStoredData(StorageKey.LAUNCH_COMMAND, launchCommand);
            sendResponse(ctx, HttpStatus.OK);
        } catch (StorageWriteException e) {
            sendStorageWriteError(ctx, e);
        } catch (Exception e) {
            e.printStackTrace();
            sendResponse(ctx, HttpStatus.INTERNAL_SERVER_ERROR, e.getMessage());
        }
    };

    private boolean isValidCodeOfConductLanguage(String lang) {
        return Utils.isSafeFileName(lang) && Utils.validateLocaleCode(lang);
    }
}
