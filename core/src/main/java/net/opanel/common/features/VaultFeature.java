package net.opanel.common.features;

import net.opanel.common.OPanelVault;

public interface VaultFeature {
    default boolean isEconomyAvailable() {
        return getVault() != null;
    }

    /**
     * Call this method only from {@code OPanel.initVault()} when the web server starts.
     * Use {@code OPanel.getVault()} to access the cached instance afterwards.
     *
     * @return the Vault instance, or {@code null} if no enabled economy provider is registered
     */
    OPanelVault getVault();
}
