package net.opanel.controller.api;

import io.javalin.http.Context;
import io.javalin.http.Handler;
import io.javalin.http.HttpStatus;
import io.javalin.validation.ValidationException;
import net.opanel.OPanel;
import net.opanel.common.OPanelVault;
import net.opanel.common.features.VaultFeature;
import net.opanel.controller.BaseController;
import net.opanel.exception.EconomyTransactionException;

import java.math.BigDecimal;
import java.util.HashMap;
import java.util.NoSuchElementException;
import java.util.UUID;
import java.util.concurrent.CompletionException;

public class EconomyController extends BaseController {
    private final OPanelVault vault = server instanceof VaultFeature feature ? feature.getVault() : null;

    public EconomyController(OPanel plugin) {
        super(plugin);
    }

    public Handler getEconomy = ctx -> {
        if(vault == null) {
            sendResponse(ctx, HttpStatus.SERVICE_UNAVAILABLE, "Economy is not available.");
            return;
        }

        ctx.future(() -> vault.getEconomy().thenAccept(info -> {
            HashMap<String, Object> obj = new HashMap<>();
            obj.put("provider", info.provider());
            obj.put("currencyUnit", info.currencyUnit());
            obj.put("fractionalDigits", info.fractionalDigits());
            obj.put("totalBalance", info.totalBalance());
            obj.put("accounts", info.accounts());
            sendResponse(ctx, obj);
        }).exceptionally(e -> sendEconomyError(ctx, e)));
    };

    public Handler createAccount = ctx -> {
        if(vault == null) {
            sendResponse(ctx, HttpStatus.SERVICE_UNAVAILABLE, "Economy is not available.");
            return;
        }

        final UUID uuid;
        try {
            uuid = parsePlayerUuid(ctx.queryParam("uuid"));
        } catch (IllegalArgumentException e) {
            sendResponse(ctx, HttpStatus.BAD_REQUEST, e.getMessage());
            return;
        }

        ctx.future(() -> vault.createAccount(uuid)
                .thenRun(() -> sendResponse(ctx, HttpStatus.OK))
                .exceptionally(e -> sendEconomyError(ctx, e)));
    };

    public Handler deposit = ctx -> handleBalanceAdjustment(ctx, true);

    public Handler withdraw = ctx -> handleBalanceAdjustment(ctx, false);

    private void handleBalanceAdjustment(Context ctx, boolean deposit) {
        if(vault == null) {
            sendResponse(ctx, HttpStatus.SERVICE_UNAVAILABLE, "Economy is not available.");
            return;
        }

        final UUID uuid;
        try {
            uuid = parsePlayerUuid(ctx.queryParam("uuid"));
        } catch (IllegalArgumentException e) {
            sendResponse(ctx, HttpStatus.BAD_REQUEST, e.getMessage());
            return;
        }

        AmountRequestBodyType reqBody;
        try {
            reqBody = ctx.bodyValidator(AmountRequestBodyType.class)
                    .check(body -> isValidAmount(body.amount()), "Invalid amount.")
                    .get();
        } catch (ValidationException e) {
            sendBodyValidationError(ctx, e);
            return;
        }

        ctx.future(() -> (deposit ? vault.deposit(uuid, reqBody.amount()) : vault.withdraw(uuid, reqBody.amount()))
                .thenRun(() -> sendResponse(ctx, HttpStatus.OK))
                .exceptionally(e -> sendEconomyError(ctx, e)));
    }

    private UUID parsePlayerUuid(String id) {
        if(id == null) throw new IllegalArgumentException("Player UUID is required.");
        try {
            UUID uuid = UUID.fromString(id);
            if(!uuid.toString().equalsIgnoreCase(id)) throw new IllegalArgumentException();
            return uuid;
        } catch (IllegalArgumentException e) {
            throw new IllegalArgumentException("Invalid player UUID.");
        }
    }

    private boolean isValidAmount(BigDecimal amount) {
        if(amount == null) return false;
        // Vault accepts doubles. Reject amounts that would change during conversion.
        double value = amount.doubleValue();
        return value > 0 && Double.isFinite(value) && BigDecimal.valueOf(value).compareTo(amount) == 0;
    }

    private record AmountRequestBodyType(BigDecimal amount) {}

    private Void sendEconomyError(Context ctx, Throwable error) {
        if(error instanceof CompletionException && error.getCause() != null) error = error.getCause();

        if(error instanceof IllegalArgumentException) {
            sendResponse(ctx, HttpStatus.BAD_REQUEST, error.getMessage());
        } else if(error instanceof NoSuchElementException) {
            sendResponse(ctx, HttpStatus.NOT_FOUND, error.getMessage());
        } else if(error instanceof EconomyTransactionException) {
            sendResponse(ctx, HttpStatus.CONFLICT, error.getMessage());
        } else {
            plugin.logger.error("Economy operation failed: " + error.getMessage());
            sendResponse(ctx, HttpStatus.INTERNAL_SERVER_ERROR, "Economy operation failed.");
        }
        return null;
    }
}
