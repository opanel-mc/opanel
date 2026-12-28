package net.opanel.common;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;

public interface OPanelVault {
    CompletableFuture<EconomyInfo> getEconomy();
    CompletableFuture<Void> createAccount(UUID uuid);
    CompletableFuture<Void> deposit(UUID uuid, BigDecimal amount);
    CompletableFuture<Void> withdraw(UUID uuid, BigDecimal amount);

    record EconomyInfo(String provider, String currencyUnit, int fractionalDigits, String totalBalance, List<Account> accounts) {}

    enum AccountStatus {
        AVAILABLE,
        NO_ACCOUNT
    }

    record Account(UUID uuid, String name, boolean isOnline, AccountStatus status, Double balance, String formattedBalance) {}
}
