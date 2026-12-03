package net.opanel.fabric_helper;

import com.mojang.brigadier.exceptions.CommandSyntaxException;
import net.minecraft.nbt.NbtCompound;
import net.minecraft.nbt.NbtList;
import net.minecraft.nbt.AbstractNbtNumber;
import net.minecraft.nbt.NbtElement;
import net.opanel.common.OPanelInventory;
import net.opanel.common.OPanelInventoryType;

import java.io.IOException;
import java.nio.file.Path;
import java.util.Objects;

public abstract class BaseFabricOfflineInventory implements OPanelInventory {
    protected final Path playerDataPath;
    protected NbtCompound nbt;
    protected NbtList nbtList;
    protected NbtList enderNbtList;
    protected NbtCompound equipmentNbt;

    protected final String KEY_OF_COUNT = keyOfCount();
    protected final String KEY_OF_NBT = keyOfNBT();

    protected BaseFabricOfflineInventory(Path playerDataPath) {
        this.playerDataPath = playerDataPath;
    }

    protected abstract String keyOfCount();
    protected abstract String keyOfNBT();

    protected abstract void saveNbt() throws IOException;
    protected abstract NbtCompound toNbt(OPanelInventoryType inventoryType, OPanelItemStack item) throws CommandSyntaxException;

    protected final NbtList getNbtList(OPanelInventoryType inventoryType) {
        return inventoryType == OPanelInventoryType.ENDER_CHEST ? enderNbtList : nbtList;
    }

    @Override
    public final void setItem(OPanelInventoryType inventoryType, OPanelItemStack item) throws CommandSyntaxException, IOException {
        Objects.checkIndex(item.slot(), inventoryType.getSize());
        NbtCompound replacement = item.isEmpty() ? null : toNbt(inventoryType, item);
        boolean changed;
        if(inventoryType == OPanelInventoryType.EQUIPMENTS && equipmentNbt != null) {
            changed = updateEquipmentSlot(OPanelInventoryType.getEquipmentSlotName(item.slot()), replacement);
        } else {
            changed = updateListSlot(getNbtList(inventoryType), inventoryType.toSavedSlot(item.slot()), replacement);
        }
        if(changed) saveSection(inventoryType);
    }

    protected final void saveSection(OPanelInventoryType inventoryType) throws IOException {
        if(inventoryType == OPanelInventoryType.EQUIPMENTS && equipmentNbt != null) {
            nbt.put("equipment", equipmentNbt);
        } else if(inventoryType == OPanelInventoryType.ENDER_CHEST) {
            nbt.put("EnderItems", enderNbtList);
        } else {
            nbt.put("Inventory", nbtList);
        }
        saveNbt();
    }

    private boolean updateListSlot(NbtList items, int savedSlot, NbtCompound replacement) {
        boolean changed = false;
        for(int i = items.size() - 1; i >= 0; i--) {
            if(!(items.get(i) instanceof NbtCompound current)) continue;
            AbstractNbtNumber slot = (AbstractNbtNumber) current.get("Slot");
            if(slot.byteValue() != savedSlot) continue;
            if(replacement == null) {
                items.remove(i);
                changed = true;
                continue;
            }

            if(Objects.equals(current.get("id"), replacement.get("id"))) {
                changed = updateItemData(current, replacement);
            } else {
                items.set(i, replacement);
                changed = true;
            }
            // The last entry wins on load. Remove any older entries for the same slot.
            replacement = null;
        }
        if(replacement == null) return changed;
        items.add(replacement);
        return true;
    }

    private boolean updateEquipmentSlot(String slotName, NbtCompound replacement) {
        NbtElement saved = equipmentNbt.get(slotName);
        if(replacement == null) {
            if(saved == null) return false;
            equipmentNbt.remove(slotName);
        } else if(saved instanceof NbtCompound current && Objects.equals(current.get("id"), replacement.get("id"))) {
            return updateItemData(current, replacement);
        } else {
            equipmentNbt.put(slotName, replacement);
        }
        return true;
    }

    private boolean updateItemData(NbtCompound current, NbtCompound replacement) {
        AbstractNbtNumber count = (AbstractNbtNumber) replacement.get(KEY_OF_COUNT);
        boolean countChanged = !(current.get(KEY_OF_COUNT) instanceof AbstractNbtNumber savedCount) || savedCount.intValue() != count.intValue();
        if(countChanged) current.put(KEY_OF_COUNT, count);

        NbtElement data = replacement.get(KEY_OF_NBT);
        if(Objects.equals(current.get(KEY_OF_NBT), data)) return countChanged;
        if(data == null) current.remove(KEY_OF_NBT);
        else current.put(KEY_OF_NBT, data);
        return true;
    }
}
