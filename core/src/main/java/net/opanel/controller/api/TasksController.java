package net.opanel.controller.api;

import io.javalin.http.Context;
import io.javalin.http.Handler;
import io.javalin.http.HttpStatus;
import io.javalin.validation.ValidationException;
import net.opanel.OPanel;
import net.opanel.controller.BaseController;
import net.opanel.exception.IllegalTaskCommandSyntaxException;
import net.opanel.exception.StorageWriteException;
import net.opanel.task.ScheduledTaskManager;
import net.opanel.task.Task;
import net.opanel.utils.Utils;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.NoSuchElementException;

public class TasksController extends BaseController {
    private ScheduledTaskManager scheduledTaskManager;

    public TasksController(OPanel plugin) {
        super(plugin);

        scheduledTaskManager = plugin.getScheduledTaskManager();
    }

    public Handler getTasks = ctx -> {
        HashMap<String, Object> obj = new HashMap<>();

        List<HashMap<String, Object>> serializedTaskList = new ArrayList<>();
        for(Task task : scheduledTaskManager.getTasks()) {
            HashMap<String, Object> serializedTask = new HashMap<>();
            serializedTask.put("id", task.id());
            serializedTask.put("name", Utils.stringToBase64(task.name()));
            serializedTask.put("cron", task.cron());
            serializedTask.put("commands", task.commands());
            serializedTask.put("enabled", task.enabled());
            serializedTaskList.add(serializedTask);
        }

        obj.put("tasks", serializedTaskList);
        sendResponse(ctx, obj);
    };

    public Handler createTask = ctx -> {
        TaskEditRequestBodyType reqBody;
        final String name;
        try {
            reqBody = getTaskRequestBody(ctx);
            name = Utils.base64ToString(reqBody.name());
        } catch (ValidationException e) {
            sendBodyValidationError(ctx, e);
            return;
        } catch (IllegalArgumentException e) {
            sendResponse(ctx, HttpStatus.BAD_REQUEST, "Invalid task name.");
            return;
        }

        try {
            Task task = scheduledTaskManager.createTask(name, reqBody.cron(), reqBody.commands());

            HashMap<String, Object> obj = new HashMap<>();
            obj.put("taskId", task.id());
            sendResponse(ctx, obj);
        } catch (IllegalTaskCommandSyntaxException e) {
            sendResponse(ctx, HttpStatus.BAD_REQUEST, "Illegal commands syntax: "+ e.getMessage());
        } catch (IllegalArgumentException e) {
            sendResponse(ctx, HttpStatus.BAD_REQUEST, "Illegal cron expression: "+ e.getMessage());
        } catch (StorageWriteException e) {
            sendStorageWriteError(ctx, e);
        } catch (Exception e) {
            sendResponse(ctx, HttpStatus.INTERNAL_SERVER_ERROR, e.getMessage());
        }
    };

    public Handler editTask = ctx -> {
        final String id = ctx.pathParam("id");

        TaskEditRequestBodyType reqBody;
        try {
            reqBody = getTaskRequestBody(ctx);
        } catch (ValidationException e) {
            sendBodyValidationError(ctx, e);
            return;
        }

        try {
            scheduledTaskManager.updateTask(id, reqBody.name(), reqBody.cron(), reqBody.commands());
            sendResponse(ctx, HttpStatus.OK);
        } catch (IllegalTaskCommandSyntaxException e) {
            sendResponse(ctx, HttpStatus.BAD_REQUEST, "Illegal commands syntax: "+ e.getMessage());
        } catch (IllegalArgumentException e) {
            sendResponse(ctx, HttpStatus.BAD_REQUEST, "Illegal cron expression: "+ e.getMessage());
        } catch (NoSuchElementException e) {
            sendResponse(ctx, HttpStatus.NOT_FOUND, "Task not found: " + id);
        } catch (StorageWriteException e) {
            sendStorageWriteError(ctx, e);
        } catch (Exception e) {
            sendResponse(ctx, HttpStatus.INTERNAL_SERVER_ERROR, e.getMessage());
        }
    };

    public Handler toggleTask = ctx -> {
        final String id = ctx.pathParam("id");
        final String enabled = ctx.queryParam("enabled");
        if(enabled == null) {
            sendResponse(ctx, HttpStatus.BAD_REQUEST, "Enabled status is missing.");
            return;
        }

        try {
            scheduledTaskManager.setTaskEnabled(id, enabled.equals("1"));
            sendResponse(ctx, HttpStatus.OK);
        } catch (IllegalTaskCommandSyntaxException | IllegalArgumentException e) {
            sendResponse(ctx, HttpStatus.BAD_REQUEST, "Invalid task definition: " + e.getMessage());
        } catch (NoSuchElementException e) {
            sendResponse(ctx, HttpStatus.NOT_FOUND, "Task not found: " + id);
        } catch (StorageWriteException e) {
            sendStorageWriteError(ctx, e);
        } catch (Exception e) {
            sendResponse(ctx, HttpStatus.INTERNAL_SERVER_ERROR, e.getMessage());
        }
    };

    public Handler deleteTask = ctx -> {
        final String id = ctx.pathParam("id");
        
        try {
            scheduledTaskManager.deleteTask(id);
            sendResponse(ctx, HttpStatus.OK);
        } catch (NoSuchElementException e) {
            sendResponse(ctx, HttpStatus.NOT_FOUND, "Task not found: " + id);
        } catch (StorageWriteException e) {
            sendStorageWriteError(ctx, e);
        } catch (Exception e) {
            sendResponse(ctx, HttpStatus.INTERNAL_SERVER_ERROR, e.getMessage());
        }
    };

    private TaskEditRequestBodyType getTaskRequestBody(Context ctx) {
        return ctx.bodyValidator(TaskEditRequestBodyType.class)
                .check(body -> body.name() != null && !body.name().isEmpty(), "Task name is missing.")
                .check(body -> body.cron() != null && !body.cron().isBlank(), "Cron expression is missing.")
                .check(body -> body.commands() != null && !body.commands().contains(null), "Invalid task commands.")
                .get();
    }

    private record TaskEditRequestBodyType(String name, String cron, List<String> commands) {}
}
