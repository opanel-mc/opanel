package net.opanel.controller.api;

import io.javalin.http.Context;
import io.javalin.http.Handler;
import io.javalin.http.HttpStatus;
import io.javalin.validation.ValidationException;
import net.opanel.OPanel;
import net.opanel.controller.BaseController;
import net.opanel.luckperms.LuckPermsManager;
import net.opanel.luckperms.LuckPermsNode;

import java.util.ConcurrentModificationException;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;

public class LuckPermsController extends BaseController {
    private LuckPermsManager luckPermsManager;

    public LuckPermsController(OPanel plugin) {
        super(plugin);

        luckPermsManager = plugin.getLuckPermsManager();
    }

    public Handler before = ctx -> {
        if(luckPermsManager == null || !luckPermsManager.isAvailable()) {
            sendResponse(ctx, HttpStatus.SERVICE_UNAVAILABLE, "LuckPerms is not available.");
            ctx.skipRemainingHandlers();
        }
    };

    public Handler getUsers = ctx -> {
        final boolean groupsOnly = "1".equals(ctx.queryParam("groupsOnly"));
        ctx.future(() -> (groupsOnly ? luckPermsManager.getUserGroups() : luckPermsManager.getUsers())
                .thenAccept(users -> sendUsers(ctx, users))
                .exceptionally(e -> sendLuckPermsError(ctx, e)));
    };

    public Handler getUser = ctx -> {
        final String uuid = ctx.pathParam("uuid");
        try {
            CompletableFuture<HashMap<String, Object>> user = luckPermsManager.getUser(uuid);
            ctx.future(() -> user.thenAccept(data -> {
                HashMap<String, Object> obj = new HashMap<>();
                obj.put("user", data);
                sendResponse(ctx, obj);
            }).exceptionally(e -> sendLuckPermsError(ctx, e)));
        } catch (IllegalArgumentException e) {
            sendResponse(ctx, HttpStatus.BAD_REQUEST, e.getMessage());
        }
    };

    public Handler getGroups = ctx -> {
        HashMap<String, Object> obj = new HashMap<>();
        obj.put("groups", luckPermsManager.getGroups());
        sendResponse(ctx, obj);
    };

    public Handler getGroup = ctx -> {
        final String name = ctx.pathParam("name");
        try {
            CompletableFuture<HashMap<String, Object>> group = luckPermsManager.getGroup(name);
            ctx.future(() -> group.thenAccept(data -> {
                HashMap<String, Object> obj = new HashMap<>();
                obj.put("group", data);
                sendResponse(ctx, obj);
            }).exceptionally(e -> sendLuckPermsError(ctx, e)));
        } catch (IllegalArgumentException e) {
            sendResponse(ctx, HttpStatus.BAD_REQUEST, e.getMessage());
        }
    };

    public Handler createGroup = ctx -> {
        GroupRequestBodyType reqBody;
        try {
            reqBody = ctx.bodyValidator(GroupRequestBodyType.class)
                    .check(body -> body.name() != null && !body.name().isBlank(), "Group name is missing.")
                    .get();
        } catch (ValidationException e) {
            sendBodyValidationError(ctx, e);
            return;
        }

        ctx.future(() -> luckPermsManager.createGroup(reqBody.name())
                .thenRun(() -> sendResponse(ctx, HttpStatus.OK))
                .exceptionally(e -> sendLuckPermsError(ctx, e)));
    };

    public Handler deleteGroup = ctx -> {
        final String name = ctx.pathParam("name");
        ctx.future(() -> luckPermsManager.deleteGroup(name)
                .thenRun(() -> sendResponse(ctx, HttpStatus.OK))
                .exceptionally(e -> sendLuckPermsError(ctx, e)));
    };

    private record GroupRequestBodyType(String name) {}

    public Handler getGroupMembers = ctx -> {
        final String name = ctx.pathParam("name");
        try {
            CompletableFuture<List<LuckPermsManager.UserEntry>> members = luckPermsManager.getGroupMembers(name);
            ctx.future(() -> members.thenAccept(users -> sendUsers(ctx, users))
                    .exceptionally(e -> sendLuckPermsError(ctx, e)));
        } catch (IllegalArgumentException e) {
            sendResponse(ctx, HttpStatus.BAD_REQUEST, e.getMessage());
        }
    };

    private void sendUsers(Context ctx, List<?> users) {
        HashMap<String, Object> obj = new HashMap<>();
        obj.put("users", users);
        sendResponse(ctx, obj);
    }

    public Handler addPermission = ctx -> {
        PermissionRequestBodyType reqBody;
        try {
            reqBody = getPermissionRequestBody(ctx, false);
        } catch (ValidationException e) {
            sendBodyValidationError(ctx, e);
            return;
        }

        ctx.future(() -> luckPermsManager.editPermission(reqBody.type(), reqBody.id(), null, reqBody.node())
                .thenRun(() -> sendResponse(ctx, HttpStatus.OK))
                .exceptionally(e -> sendLuckPermsError(ctx, e)));
    };

    public Handler editPermission = ctx -> {
        PermissionRequestBodyType reqBody;
        try {
            reqBody = getPermissionRequestBody(ctx, true);
        } catch (ValidationException e) {
            sendBodyValidationError(ctx, e);
            return;
        }

        ctx.future(() -> luckPermsManager.editPermission(reqBody.type(), reqBody.id(), reqBody.previous(), reqBody.node())
                .thenRun(() -> sendResponse(ctx, HttpStatus.OK))
                .exceptionally(e -> sendLuckPermsError(ctx, e)));
    };

    public Handler removePermission = ctx -> {
        PermissionRequestBodyType reqBody;
        try {
            reqBody = getPermissionRequestBody(ctx, false);
        } catch (ValidationException e) {
            sendBodyValidationError(ctx, e);
            return;
        }

        ctx.future(() -> luckPermsManager.editPermission(reqBody.type(), reqBody.id(), reqBody.node(), null)
                .thenRun(() -> sendResponse(ctx, HttpStatus.OK))
                .exceptionally(e -> sendLuckPermsError(ctx, e)));
    };

    private PermissionRequestBodyType getPermissionRequestBody(Context ctx, boolean editing) {
        return ctx.bodyValidator(PermissionRequestBodyType.class)
                .check(body -> isValidHolder(body.type(), body.id()), "Invalid permission holder.")
                .check(body -> body.permission() != null && !body.permission().isBlank(), "Permission is missing.")
                .check(body -> body.value() != null, "Permission value is missing.")
                .check(body -> !editing || body.previous() != null, "Original node is missing.")
                .get();
    }

    private record PermissionRequestBodyType(
            String type,
            String id,
            String permission,
            Boolean value,
            Long expiry,
            Map<String, Set<String>> contexts,
            LuckPermsNode previous
    ) {
        private LuckPermsNode node() {
            return new LuckPermsNode(permission, value, expiry, contexts);
        }
    }

    public Handler addParent = ctx -> {
        ParentRequestBodyType reqBody;
        try {
            reqBody = getParentRequestBody(ctx);
        } catch (ValidationException e) {
            sendBodyValidationError(ctx, e);
            return;
        }

        LuckPermsNode parent = reqBody.node(true);
        ctx.future(() -> luckPermsManager.editParent(reqBody.type(), reqBody.id(), parent, true)
                .thenRun(() -> sendResponse(ctx, HttpStatus.OK))
                .exceptionally(e -> sendLuckPermsError(ctx, e)));
    };

    public Handler removeParent = ctx -> {
        ParentRequestBodyType reqBody;
        try {
            reqBody = getParentRequestBody(ctx);
        } catch (ValidationException e) {
            sendBodyValidationError(ctx, e);
            return;
        }

        LuckPermsNode parent = reqBody.node(!Boolean.FALSE.equals(reqBody.value()));
        ctx.future(() -> luckPermsManager.editParent(reqBody.type(), reqBody.id(), parent, false)
                .thenRun(() -> sendResponse(ctx, HttpStatus.OK))
                .exceptionally(e -> sendLuckPermsError(ctx, e)));
    };

    private ParentRequestBodyType getParentRequestBody(Context ctx) {
        return ctx.bodyValidator(ParentRequestBodyType.class)
                .check(body -> isValidHolder(body.type(), body.id()), "Invalid permission holder.")
                .check(body -> body.group() != null && !body.group().isBlank(), "Parent group is missing.")
                .get();
    }

    private record ParentRequestBodyType(
            String type,
            String id,
            String group,
            Boolean value,
            Long expiry,
            Map<String, Set<String>> contexts
    ) {
        private LuckPermsNode node(boolean nodeValue) {
            return new LuckPermsNode("group." + group, nodeValue, expiry, contexts);
        }
    }

    public Handler editMeta = ctx -> {
        MetaRequestBodyType reqBody;
        try {
            reqBody = ctx.bodyValidator(MetaRequestBodyType.class)
                    .check(body -> isValidHolder(body.type(), body.id()), "Invalid permission holder.")
                    .check(body -> body.previous() != null || body.node() != null, "Meta node is missing.")
                    .get();
        } catch (ValidationException e) {
            sendBodyValidationError(ctx, e);
            return;
        }

        ctx.future(() -> luckPermsManager.editMeta(reqBody.type(), reqBody.id(), reqBody.previous(), reqBody.node())
                .thenRun(() -> sendResponse(ctx, HttpStatus.OK))
                .exceptionally(e -> sendLuckPermsError(ctx, e)));
    };

    private record MetaRequestBodyType(String type, String id, LuckPermsNode previous, LuckPermsNode node) {}

    public Handler checkPermission = ctx -> {
        CheckRequestBodyType reqBody;
        try {
            reqBody = ctx.bodyValidator(CheckRequestBodyType.class)
                    .check(body -> isValidHolder(body.type(), body.id()), "Invalid permission holder.")
                    .check(body -> body.permission() != null && !body.permission().isBlank(), "Permission is missing.")
                    .get();
        } catch (ValidationException e) {
            sendBodyValidationError(ctx, e);
            return;
        }

        try {
            CompletableFuture<HashMap<String, Object>> result = luckPermsManager.checkPermission(
                    reqBody.type(),
                    reqBody.id(),
                    reqBody.permission(),
                    reqBody.contexts()
            );
            ctx.future(() -> result.thenAccept(obj -> sendResponse(ctx, obj))
                    .exceptionally(e -> sendLuckPermsError(ctx, e)));
        } catch (IllegalArgumentException e) {
            sendResponse(ctx, HttpStatus.BAD_REQUEST, e.getMessage());
        }
    };

    private record CheckRequestBodyType(String type, String id, String permission, Map<String, Set<String>> contexts) {}

    private boolean isValidHolder(String type, String id) {
        return ("user".equals(type) || "group".equals(type)) && id != null && !id.isBlank();
    }

    private Void sendLuckPermsError(Context ctx, Throwable error) {
        if(error instanceof CompletionException && error.getCause() != null) error = error.getCause();

        if(error instanceof IllegalArgumentException) {
            sendResponse(ctx, HttpStatus.BAD_REQUEST, error.getMessage());
        } else if(error instanceof NoSuchElementException) {
            sendResponse(ctx, HttpStatus.NOT_FOUND, error.getMessage());
        } else if(error instanceof ConcurrentModificationException) {
            sendResponse(ctx, HttpStatus.CONFLICT, error.getMessage());
        } else {
            plugin.logger.error("LuckPerms operation failed: " + error.getMessage());
            sendResponse(ctx, HttpStatus.INTERNAL_SERVER_ERROR, "LuckPerms operation failed.");
        }
        return null;
    }
}
