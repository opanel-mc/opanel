package net.opanel.common.features;

import net.opanel.common.OPanelVault;

public interface VaultFeature {
    default boolean isEconomyAvailable() {
        return getVault() != null;
    }

    /** Returns null if no enabled economy provider is registered. */
    OPanelVault getVault();
}
