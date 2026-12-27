package net.opanel.controller.api;

import io.javalin.http.Context;
import io.javalin.http.Handler;
import io.javalin.http.HttpStatus;
import net.opanel.OPanel;
import net.opanel.common.OPanelGameMode;
import net.opanel.common.OPanelPlayer;
import net.opanel.common.features.PermissionLevelFeature;
import net.opanel.common.features.PlayerPermissionLevelFeature;
import net.opanel.controller.BaseController;
import net.opanel.utils.Utils;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;

public class PlayersController extends BaseController {
    public PlayersController(OPanel plugin) {
        super(plugin);
    }

    public Handler getPlayersOverview = ctx -> {
        HashMap<String, Object> obj = new HashMap<>();
        obj.put("maxPlayerCount", server.getMaxPlayerCount());
        obj.put("whitelist", server.isWhitelistEnabled());
        if(server instanceof PermissionLevelFeature feature) {
            obj.put("defaultOpPermissionLevel", feature.getDefaultOpPermissionLevel());
        }
        sendResponse(ctx, obj);
    };

    public Handler getPlayers = ctx -> { // for mcp
        List<String> whitelistedNames = server.getWhitelist().getNames();

        HashMap<String, Object> obj = new HashMap<>();
        List<HashMap<String, Object>> players = server.getPlayers().stream()
                .map(player -> (
                        player.serialize(server.isWhitelistEnabled(), whitelistedNames, null)
                ))
                .collect(ArrayList::new, ArrayList::add, ArrayList::addAll);
        obj.put("players", players);
        sendResponse(ctx, obj);
    };

    public Handler giveOp = ctx -> {
        OPanelPlayer player = getTargetPlayer(ctx);
        if(player == null) return;

        String level = ctx.queryParam("level");
        if(level == null) {
            player.giveOp();
            sendResponse(ctx, HttpStatus.OK);
            return;
        }
        if(!level.matches("[0-4]")) {
            sendResponse(ctx, HttpStatus.BAD_REQUEST, "Invalid permission level.");
            return;
        }
        if(!(player instanceof PlayerPermissionLevelFeature feature)) {
            sendResponse(ctx, HttpStatus.SERVICE_UNAVAILABLE, "This server does not support permission levels.");
            return;
        }

        if(!feature.setPermissionLevel(Integer.parseInt(level))) {
            sendResponse(ctx, HttpStatus.FORBIDDEN, "The server rejected the permission level change.");
            return;
        }
        sendResponse(ctx, HttpStatus.OK);
    };

    public Handler depriveOp = ctx -> {
        OPanelPlayer player = getTargetPlayer(ctx);
        if(player == null) return;
        player.depriveOp();
        sendResponse(ctx, HttpStatus.OK);
    };

    public Handler kickPlayer = ctx -> {
        OPanelPlayer player = getTargetPlayer(ctx);
        if(player == null) return;
        if(!player.isOnline()) {
            sendResponse(ctx, HttpStatus.FORBIDDEN, "Player is offline.");
            return;
        }
        String reason = ctx.queryParam("r");
        player.kick(reason != null ? Utils.base64ToString(reason) : null);
        sendResponse(ctx, HttpStatus.OK);
    };

    public Handler banPlayer = ctx -> {
        OPanelPlayer player = getTargetPlayer(ctx);
        if(player == null) return;
        String reason = ctx.queryParam("r");
        player.ban(reason != null ? Utils.base64ToString(reason) : null);
        sendResponse(ctx, HttpStatus.OK);
    };

    public Handler pardonPlayer = ctx -> {
        OPanelPlayer player = getTargetPlayer(ctx);
        if(player == null) return;
        player.pardon();
        sendResponse(ctx, HttpStatus.OK);
    };

    public Handler setGamemode = ctx -> {
        OPanelPlayer player = getTargetPlayer(ctx);
        if(player == null) return;
        String gamemode = ctx.queryParam("gm");
        if(gamemode == null) {
            sendResponse(ctx, HttpStatus.BAD_REQUEST, "Gamemode is required.");
            return;
        }
        player.setGameMode(OPanelGameMode.fromString(gamemode));
        sendResponse(ctx, HttpStatus.OK);
    };

    public Handler deletePlayerData = ctx -> {
        String uuid = ctx.queryParam("uuid");
        if(uuid == null) {
            sendResponse(ctx, HttpStatus.BAD_REQUEST, "Uuid is required.");
            return;
        }

        if(server.getPlayer(uuid) == null) {
            sendResponse(ctx, HttpStatus.NOT_FOUND, "Player not found.");
            return;
        }

        server.removePlayerData(uuid);
        sendResponse(ctx, HttpStatus.OK);
    };

    private OPanelPlayer getTargetPlayer(Context ctx) {
        String uuid = ctx.queryParam("uuid");
        if(uuid == null) {
            sendResponse(ctx, HttpStatus.BAD_REQUEST, "Uuid is required.");
            return null;
        }

        final OPanelPlayer player = server.getPlayer(uuid);
        if(player == null) {
            sendResponse(ctx, HttpStatus.NOT_FOUND, "Player not found.");
            return null;
        }

        return player;
    }
}
