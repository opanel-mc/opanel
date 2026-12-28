package net.opanel.paper_helper;

import net.milkbowl.vault.economy.Economy;
import net.milkbowl.vault.economy.EconomyResponse;
import net.opanel.common.OPanelVault;
import net.opanel.exception.EconomyTransactionException;
import org.bukkit.OfflinePlayer;
import org.bukkit.Server;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.NoSuchElementException;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;

public abstract class BasePaperVault implements OPanelVault {
    private final Server server;
    private final TaskRunner runner;
    private final Economy economy;

    protected BasePaperVault(TaskRunner runner, Server server) {
        this.server = server;
        this.runner = runner;
        economy = server.getServicesManager().load(Economy.class);
    }

    public boolean isAvailable() {
        return economy != null && economy.isEnabled();
    }

    @Override
    public CompletableFuture<EconomyInfo> getEconomy() {
        return CompletableFuture.supplyAsync(() -> {
            OfflinePlayer[] players = server.getOfflinePlayers();
            List<Account> accounts = new ArrayList<>();
            BigDecimal total = BigDecimal.ZERO;
            boolean balanceLoaded = false;
            for(OfflinePlayer player : players) {
                try {
                    UUID uuid = player.getUniqueId();
                    String name = player.getName();
                    boolean online = player.isOnline();
                    // Some providers create an account when getBalance is called.
                    if(!economy.hasAccount(player)) {
                        accounts.add(new Account(uuid, name, online, AccountStatus.NO_ACCOUNT, null, null));
                        continue;
                    }

                    double balance = economy.getBalance(player);
                    BigDecimal amount = BigDecimal.valueOf(balance);
                    accounts.add(new Account(uuid, name, online, AccountStatus.AVAILABLE, balance, economy.format(balance)));
                    total = total.add(amount);
                    balanceLoaded = true;
                } catch (RuntimeException ignored) {
                    // A failed lookup does not mean the player needs an account.
                }
            }
            if(!balanceLoaded && accounts.size() < players.length) {
                throw new IllegalStateException("Failed to load any player balances.");
            }

            String currencyUnit = economy.currencyNameSingular();
            if(currencyUnit == null || currencyUnit.isBlank()) currencyUnit = economy.currencyNamePlural();
            return new EconomyInfo(
                    economy.getName(),
                    currencyUnit == null ? "" : currencyUnit.strip(),
                    economy.fractionalDigits(),
                    economy.format(total.doubleValue()),
                    accounts
            );
        }, runner::runTaskSync);
    }

    @Override
    public CompletableFuture<Void> createAccount(UUID uuid) {
        return CompletableFuture.runAsync(() -> {
            OfflinePlayer player = requirePlayer(uuid);
            if(economy.hasAccount(player)) throw new EconomyTransactionException("Economy account already exists.");
            if(!economy.createPlayerAccount(player)) throw new EconomyTransactionException("Economy account creation failed.");
        }, runner::runTaskSync);
    }

    @Override
    public CompletableFuture<Void> deposit(UUID uuid, BigDecimal amount) {
        return adjustBalance(uuid, amount, true);
    }

    @Override
    public CompletableFuture<Void> withdraw(UUID uuid, BigDecimal amount) {
        return adjustBalance(uuid, amount, false);
    }

    private CompletableFuture<Void> adjustBalance(UUID uuid, BigDecimal amount, boolean deposit) {
        return CompletableFuture.runAsync(() -> {
            int digits = economy.fractionalDigits();
            if(digits >= 0 && amount.stripTrailingZeros().scale() > digits) {
                throw new IllegalArgumentException("Amount has too many decimal places.");
            }

            OfflinePlayer player = requirePlayer(uuid);
            if(!economy.hasAccount(player)) throw new NoSuchElementException("Economy account not found.");

            EconomyResponse response = (
                deposit
                ? economy.depositPlayer(player, amount.doubleValue())
                : economy.withdrawPlayer(player, amount.doubleValue())
            );
            if(!response.transactionSuccess()) {
                String message = response.errorMessage;
                if(message == null || message.isBlank()) message = "Economy transaction failed.";
                throw new EconomyTransactionException(message);
            }
        }, runner::runTaskSync);
    }

    private OfflinePlayer requirePlayer(UUID uuid) {
        OfflinePlayer player = server.getOfflinePlayer(uuid);
        if(!player.isOnline() && !player.hasPlayedBefore()) throw new NoSuchElementException("Player not found.");
        return player;
    }
}
