package net.opanel.forge_helper;

import com.mojang.brigadier.exceptions.CommandSyntaxException;
import net.minecraft.world.entity.player.Inventory;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import net.minecraft.server.level.ServerPlayer;
import net.opanel.common.OPanelInventory;
import net.opanel.common.OPanelInventoryType;

import java.util.Arrays;
import java.util.List;

public abstract class BaseForgeInventory implements OPanelInventory {
    protected final ServerPlayer player;

    public BaseForgeInventory(ServerPlayer player) {
        this.player = player;
    }

    protected abstract String itemToId(Item item);
    protected abstract Item idToItem(String id);

    protected ItemStack getItemStack(OPanelInventoryType inventoryType, int slot) {
        if(inventoryType == OPanelInventoryType.ENDER_CHEST) {
            return player.getEnderChestInventory().getItem(slot);
        }
        return player.getInventory().getItem(inventoryType == OPanelInventoryType.EQUIPMENTS ? equipmentSlot(slot) : slot);
    }

    @Override
    public void setItems(OPanelInventoryType inventoryType, List<OPanelItemStack> items) throws CommandSyntaxException {
        ItemStack[] stacks = new ItemStack[getSize(inventoryType)];
        Arrays.fill(stacks, ItemStack.EMPTY);
        for(OPanelItemStack item : items) {
            if(item == null || item.slot() < 0 || item.slot() >= stacks.length) continue;
            stacks[item.slot()] = decodeItemStack(item);
        }

        for(int slot = 0; slot < stacks.length; slot++) {
            setItemStack(inventoryType, slot, stacks[slot]);
        }
    }

    @Override
    public void setItem(OPanelInventoryType inventoryType, OPanelItemStack item) throws CommandSyntaxException {
        setItemStack(inventoryType, item.slot(), decodeItemStack(item));
    }

    private ItemStack decodeItemStack(OPanelItemStack item) throws CommandSyntaxException {
        ItemStack stack = toItemStack(item);
        // Legacy decoders can return an empty stack for an unknown item ID.
        // Only an empty input should clear the slot.
        if(!item.isEmpty() && stack.isEmpty()) {
            throw new IllegalArgumentException("Failed to decode item " + item.id() + " in slot " + item.slot());
        }
        return stack;
    }

    private void setItemStack(OPanelInventoryType inventoryType, int slot, ItemStack item) {
        if(inventoryType == OPanelInventoryType.ENDER_CHEST) {
            player.getEnderChestInventory().setItem(slot, item);
            return;
        }
        player.getInventory().setItem(inventoryType == OPanelInventoryType.EQUIPMENTS ? equipmentSlot(slot) : slot, item);
    }

    private int equipmentSlot(int slot) {
        return slot == 4 ? 40 : 39 - slot;
    }

    protected abstract ItemStack toItemStack(OPanelItemStack item) throws CommandSyntaxException;
}
