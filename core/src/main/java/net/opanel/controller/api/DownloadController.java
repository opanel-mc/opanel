package net.opanel.controller.api;

import io.javalin.http.ContentType;
import io.javalin.http.Handler;
import io.javalin.http.HttpStatus;
import net.opanel.OPanel;
import net.opanel.utils.Callback;
import net.opanel.utils.Utils;
import net.opanel.controller.BaseController;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.concurrent.ConcurrentHashMap;

public class DownloadController extends BaseController {
    private static final int idLength = 16;
    private static final String DOWNLOAD_STREAM = "opanel.download.stream";
    private static final String AFTER_DOWNLOAD = "opanel.download.after";
    private final ConcurrentHashMap<String, Handler> downloads = new ConcurrentHashMap<>();

    public DownloadController(OPanel plugin) {
        super(plugin);
    }

    public Handler downloadFile = ctx -> {
        Handler download = downloads.remove(ctx.pathParam("id"));
        if(download == null) {
            sendResponse(ctx, HttpStatus.NOT_FOUND, "File not found.");
            return;
        }
        download.handle(ctx);
    };

    public Handler cleanupDownload = ctx -> {
        // SeekableWriter can leave the input stream open when the client disconnects.
        InputStream stream = ctx.attribute(DOWNLOAD_STREAM);
        if(stream != null) {
            try {
                stream.close();
            } catch (IOException e) {
                plugin.logger.warn("Failed to close download stream: "+ e.getMessage());
            }
        }
        Callback afterDownloading = ctx.attribute(AFTER_DOWNLOAD);
        if(afterDownloading != null) {
            try {
                afterDownloading.action();
            } catch (Exception e) {
                plugin.logger.warn("Failed to clean up download: "+ e.getMessage());
            }
        }
    };

    public String registerPath(Path path) {
        return registerPath(path, () -> {});
    }

    public String registerPath(Path path, Callback afterDownloading) {
        return registerDownload(ctx -> {
            ctx.attribute(AFTER_DOWNLOAD, afterDownloading);
            sendContent(
                ctx,
                path,
                ContentType.APPLICATION_OCTET_STREAM,
                ctx.pathParam("fileName"),
                stream -> ctx.attribute(DOWNLOAD_STREAM, stream)
            );
        });
    }

    public String registerContent(String content) {
        return registerContent(content.getBytes(StandardCharsets.UTF_8));
    }

    public String registerContent(byte[] bytes) {
        return registerDownload(ctx -> sendContent(ctx, bytes, ContentType.APPLICATION_OCTET_STREAM, ctx.pathParam("fileName")));
    }

    private String registerDownload(Handler download) {
        String id;
        do {
            id = Utils.generateRandomCharSequence(idLength, false);
        } while(downloads.putIfAbsent(id, download) != null);
        return id;
    }
}
