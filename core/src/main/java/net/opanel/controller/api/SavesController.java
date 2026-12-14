package net.opanel.controller.api;

import io.javalin.http.*;
import io.javalin.validation.ValidationException;
import net.opanel.OPanel;
import net.opanel.common.OPanelDifficulty;
import net.opanel.common.OPanelGameMode;
import net.opanel.common.OPanelSave;
import net.opanel.common.features.PaperDimensionFeature;
import net.opanel.utils.Utils;
import net.opanel.utils.ZipUtility;
import net.opanel.controller.BaseController;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Stream;
import java.util.zip.ZipException;

public class SavesController extends BaseController {
    private final DownloadController downloadController = getControllerInstance(DownloadController.class);

    public SavesController(OPanel plugin) {
        super(plugin);
    }

    public Handler getSaves = ctx -> {
        HashMap<String, Object> obj = new HashMap<>();

        int retry = 0;
        List<OPanelSave> serverSaves = server.getSaves();
        while(serverSaves.isEmpty() && retry <= 3) {
            server.saveAll();
            serverSaves = server.getSaves();
            retry++;
        }

        List<HashMap<String, Object>> saves = new ArrayList<>();
        for(OPanelSave save : serverSaves) {
            HashMap<String, Object> saveInfo = new HashMap<>();
            saveInfo.put("name", save.getName());
            saveInfo.put("displayName", Utils.stringToBase64(save.getDisplayName()));
            saveInfo.put("path", save.getPath().toString());
            saveInfo.put("size", save.getSize());
            boolean primaryWorld = save.isPrimaryWorld();
            boolean selected = save.isSelected();
            saveInfo.put("isPrimaryWorld", primaryWorld);
            saveInfo.put("isLoaded", save.isLoaded());
            saveInfo.put("isSelected", selected);
            // Keep the previous field names for older MCP clients.
            saveInfo.put("isRunning", primaryWorld);
            saveInfo.put("isCurrent", selected);
            saveInfo.put("defaultGameMode", save.getDefaultGameMode().getName());
            saveInfo.put("difficulty", save.getDifficulty().getName());
            saveInfo.put("isDifficultyLocked", save.isDifficultyLocked());
            saveInfo.put("isHardcore", save.isHardcore());
            saveInfo.put("datapacks", save.getDatapacks());
            saves.add(saveInfo);
        }
        obj.put("saves", saves);

        sendResponse(ctx, obj);
    };

    public Handler downloadSave = ctx -> {
        final String saveName = ctx.pathParam("saveName");
        if(!isValidSaveName(saveName)) {
            sendResponse(ctx, HttpStatus.BAD_REQUEST, "Illegal save name.");
            return;
        }

        OPanelSave save = server.getSave(saveName);
        if(save == null) {
            sendResponse(ctx, HttpStatus.NOT_FOUND, "Cannot find the specified save.");
            return;
        }

        // force saving world before making zip if the save is currently running on the server
        if(save.isPrimaryWorld()) server.saveAll();

        Path savePath = save.getPath();
        Path zipPath = OPanel.TMP_DIR_PATH.resolve(UUID.randomUUID() +".zip");

        try {
            Map<Path, Path> dimensionDirectories = new HashMap<>();
            if(server.getServerType().isPaperSeries() && save instanceof PaperDimensionFeature feat) {
                Path nether = feat.getNetherPath();
                Path theEnd = feat.getTheEndPath();
                Path externalNether = savePath.resolveSibling(saveName +"_nether").resolve(nether);
                Path externalEnd = savePath.resolveSibling(saveName +"_the_end").resolve(theEnd);
                
                if(!Files.notExists(externalNether)) dimensionDirectories.put(nether, externalNether);
                if(!Files.notExists(externalEnd)) dimensionDirectories.put(theEnd, externalEnd);
            }

            ZipUtility.zip(savePath, zipPath, dimensionDirectories);
            final String downloadId = downloadController.registerPath(zipPath, () -> Files.deleteIfExists(zipPath));

            HashMap<String, Object> obj = new HashMap<>();
            obj.put("download", downloadId);
            sendResponse(ctx, obj);
        } catch (Exception e) {
            Files.deleteIfExists(zipPath);
            e.printStackTrace();
            sendResponse(ctx, HttpStatus.INTERNAL_SERVER_ERROR, e.getMessage());
        }
    };

    public Handler uploadSave = ctx -> {
        Path stagingPath = null;
        try {
            UploadedFile file = ctx.uploadedFile("file");
            if(file == null || file.size() <= 0) {
                sendResponse(ctx, HttpStatus.BAD_REQUEST, "File is missing.");
                return;
            }

            final String fileName = file.filename();
            if(fileName == null || !Utils.isSafeFileName(fileName)) {
                sendResponse(ctx, HttpStatus.BAD_REQUEST, "Illegal save file name.");
                return;
            }
            if(!fileName.endsWith(".zip")) {
                sendResponse(ctx, HttpStatus.BAD_REQUEST, "Save file should be a zip.");
                return;
            }

            final String saveName = fileName.substring(0, fileName.length() - ".zip".length());
            if(!Utils.isSafeFileName(saveName)) {
                sendResponse(ctx, HttpStatus.BAD_REQUEST, "Illegal save name.");
                return;
            }

            final Path targetPath = Path.of(saveName).toAbsolutePath();
            if(Files.exists(targetPath, LinkOption.NOFOLLOW_LINKS)) {
                sendResponse(ctx, HttpStatus.CONFLICT, "Save name conflict.");
                return;
            }

            // Copy to tmp dir
            stagingPath = Files.createTempDirectory(OPanel.TMP_DIR_PATH.toAbsolutePath(), "save-upload-");
            final Path filePath = stagingPath.resolve("upload.zip");
            final Path extractedPath = stagingPath.resolve("extracted");
            try(InputStream is = file.content()) {
                Files.copy(is, filePath);
            }
            // Unzip
            ZipUtility.unzip(filePath, extractedPath);
            // Delete zip file
            Files.delete(filePath);

            // Process the unzipped folder
            /*
             * The provided save zip file may contain a save folder
             * or directly contain all the files of the save at the root of the zip file.
             * The logic here is to process the first case. (We'll test it with the `level.dat` file)
             *
             * However, if the fucking user upload something we didn't expect,
             * then just ignore it as if nothing wrong happened.
             */
            if(!Files.isRegularFile(extractedPath.resolve("level.dat"))) {
                // The wrapped save folder can be named anything, so locate it by its `level.dat` file
                List<Path> wrappedSaves;
                try(Stream<Path> stream = Files.list(extractedPath)) {
                    wrappedSaves = stream.filter(child -> Files.isRegularFile(child.resolve("level.dat"))).toList();
                }

                // Check if the uploaded folder is a valid save
                // If not, delete the uploaded folder in finally
                if(wrappedSaves.size() != 1) {
                    sendResponse(ctx, HttpStatus.BAD_REQUEST, "Invalid save file.");
                    return;
                }
                Path wrappedSave = wrappedSaves.get(0);

                // Move the wrapper aside before promoting children that may have the same name.
                Path wrappedPath = Files.move(wrappedSave, stagingPath.resolve("wrapped"));
                List<Path> children;
                try(Stream<Path> stream = Files.list(wrappedPath)) {
                    children = stream.toList();
                }
                for(Path child : children) {
                    Path destination = extractedPath.resolve(child.getFileName());
                    if(Files.exists(destination)) {
                        Utils.copyDirectoryRecursively(child, destination);
                    } else {
                        Files.move(child, destination);
                    }
                }
            }

            // Move to the final target path
            try {
                Files.move(extractedPath, targetPath);
            } catch (IOException e) {
                if(!Files.exists(targetPath, LinkOption.NOFOLLOW_LINKS)) throw e;
                sendResponse(ctx, HttpStatus.CONFLICT, "Save name conflict.");
                return;
            }

            sendResponse(ctx, HttpStatus.OK);
        } catch (ZipException e) {
            plugin.logger.warn("An illegal save zip is detected! This may cause a zip slip, so it is blocked from unzipping to the server.");
            sendResponse(ctx, HttpStatus.FORBIDDEN, "Invalid save file, zip slip detected.");
        } catch (Exception e) {
            e.printStackTrace();
            sendResponse(ctx, HttpStatus.INTERNAL_SERVER_ERROR, e.getMessage());
        } finally {
            // Clean up tmp dir
            if(stagingPath != null) {
                try {
                    Utils.deleteDirectoryRecursively(stagingPath);
                } catch (IOException e) {
                    plugin.logger.warn("Cannot clean up save upload directory "+ stagingPath +": "+ e.getMessage());
                }
            }
        }
    };

    public Handler editSave = ctx -> {
        final String saveName = ctx.pathParam("saveName");
        if(!isValidSaveName(saveName)) {
            sendResponse(ctx, HttpStatus.BAD_REQUEST, "Illegal save name.");
            return;
        }

        SaveEditRequestBodyType reqBody;
        final String displayName;
        try {
            reqBody = ctx.bodyValidator(SaveEditRequestBodyType.class)
                    .check(body -> body.displayName() != null, "Display name is missing.")
                    .check(body -> body.isHardcore() || body.defaultGameMode() != null, "Game mode is missing.")
                    .check(body -> body.isHardcore() || body.difficulty() != null, "Difficulty is missing.")
                    .get();
            displayName = Utils.base64ToString(reqBody.displayName());
        } catch (ValidationException e) {
            sendBodyValidationError(ctx, e);
            return;
        } catch (IllegalArgumentException e) {
            sendResponse(ctx, HttpStatus.BAD_REQUEST, "Invalid display name.");
            return;
        }

        OPanelGameMode gameMode = (
            reqBody.isHardcore()
            ? OPanelGameMode.SURVIVAL
            : OPanelGameMode.fromString(reqBody.defaultGameMode())
        );
        OPanelDifficulty difficulty = (
            reqBody.isHardcore()
            ? OPanelDifficulty.HARD
            : OPanelDifficulty.fromString(reqBody.difficulty())
        );
        if(gameMode == null || difficulty == null) {
            sendResponse(ctx, HttpStatus.BAD_REQUEST, "Invalid game mode or difficulty.");
            return;
        }

        try {
            OPanelSave save = server.getSave(saveName);
            if(save == null) {
                sendResponse(ctx, HttpStatus.NOT_FOUND, "Cannot find the specified save.");
                return;
            }

            save.setDisplayName(displayName);
            save.setHardcoreEnabled(reqBody.isHardcore());
            save.setDefaultGameMode(gameMode);
            save.setDifficulty(difficulty);
            save.setDifficultyLocked(reqBody.isHardcore() || reqBody.isDifficultyLocked());
            sendResponse(ctx, HttpStatus.OK);
        } catch (IOException e) {
            e.printStackTrace();
            sendResponse(ctx, HttpStatus.INTERNAL_SERVER_ERROR, e.getMessage());
        }
    };

    public Handler toggleSaveDatapack = ctx -> {
        final String saveName = ctx.pathParam("saveName");
        if(!isValidSaveName(saveName)) {
            sendResponse(ctx, HttpStatus.BAD_REQUEST, "Illegal save name.");
            return;
        }

        final String datapack = ctx.queryParam("datapack");
        final String enabled = ctx.queryParam("enabled");
        if(datapack == null || enabled == null) {
            sendResponse(ctx, HttpStatus.BAD_REQUEST, "Datapack id or status is missing.");
            return;
        }
        if(datapack.equals("vanilla")) {
            sendResponse(ctx, HttpStatus.FORBIDDEN, "Cannot toggle vanilla datapack.");
            return;
        }

        try {
            OPanelSave save = server.getSave(saveName);
            if(save == null) {
                sendResponse(ctx, HttpStatus.NOT_FOUND, "Cannot find the specified save.");
                return;
            }

            save.toggleDatapack(datapack, enabled.equals("1"));
            sendResponse(ctx, HttpStatus.OK);
        } catch (IOException e) {
            e.printStackTrace();
            sendResponse(ctx, HttpStatus.INTERNAL_SERVER_ERROR, e.getMessage());
        }
    };

    public Handler deleteSave = ctx -> {
        final String saveName = ctx.pathParam("saveName");
        if(!isValidSaveName(saveName)) {
            sendResponse(ctx, HttpStatus.BAD_REQUEST, "Illegal save name.");
            return;
        }

        OPanelSave save = server.getSave(saveName);
        if(save == null) {
            sendResponse(ctx, HttpStatus.NOT_FOUND, "Cannot find the specified save.");
            return;
        }
        if(save.isLoaded() || save.isSelected()) {
            sendResponse(ctx, HttpStatus.FORBIDDEN, "You cannot delete current save.");
            return;
        }

        try {
            save.delete();
            sendResponse(ctx, HttpStatus.OK);
        } catch (IOException e) {
            e.printStackTrace();
            sendResponse(ctx, HttpStatus.INTERNAL_SERVER_ERROR, e.getMessage());
        }
    };

    private record SaveEditRequestBodyType(
            String displayName,
            String defaultGameMode,
            String difficulty,
            boolean isDifficultyLocked,
            boolean isHardcore
    ) {}

    private boolean isValidSaveName(String saveName) {
        return Utils.isSafeFileName(saveName);
    }
}
