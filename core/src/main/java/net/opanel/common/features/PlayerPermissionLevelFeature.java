package net.opanel.common.features;

public interface PlayerPermissionLevelFeature {
    int getPermissionLevel();

    /** Grants operator status if necessary. Returns false if the server rejects the change. */
    boolean setPermissionLevel(int level);
}
