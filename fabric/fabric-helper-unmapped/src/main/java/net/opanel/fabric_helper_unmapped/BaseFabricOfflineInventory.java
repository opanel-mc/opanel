package net.opanel.fabric_helper_unmapped;

import com.mojang.brigadier.exceptions.CommandSyntaxException;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.nbt.ListTag;
import net.minecraft.nbt.NumericTag;
import net.minecraft.nbt.Tag;
import net.opanel.common.OPanelInventory;
import net.opanel.common.OPanelInventoryType;

import java.io.IOException;
import java.nio.file.Path;
import java.util.Objects;

public abstract class BaseFabricOfflineInventory implements OPanelInventory {
    protected final Path playerDataPath;
    protected CompoundTag nbt;
    protected ListTag nbtList;
    protected ListTag enderNbtList;
    protected CompoundTag equipmentNbt;

    protected final String KEY_OF_COUNT = keyOfCount();
    protected final String KEY_OF_NBT = keyOfNBT();

    protected BaseFabricOfflineInventory(Path playerDataPath) {
        this.playerDataPath = playerDataPath;
    }

    protected abstract String keyOfCount();
    protected abstract String keyOfNBT();

    protected abstract void saveNbt() throws IOException;
    protected abstract CompoundTag toNbt(OPanelInventoryType inventoryType, OPanelItemStack item) throws CommandSyntaxException;

    protected final ListTag getNbtList(OPanelInventoryType inventoryType) {
        return inventoryType == OPanelInventoryType.ENDER_CHEST ? enderNbtList : nbtList;
    }

    @Override
    public final void setItem(OPanelInventoryType inventoryType, OPanelItemStack item) throws CommandSyntaxException, IOException {
        Objects.checkIndex(item.slot(), inventoryType.getSize());
        CompoundTag replacement = item.isEmpty() ? null : toNbt(inventoryType, item);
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

    private boolean updateListSlot(ListTag items, int savedSlot, CompoundTag replacement) {
        boolean changed = false;
        for(int i = items.size() - 1; i >= 0; i--) {
            if(!(items.get(i) instanceof CompoundTag current)) continue;
            NumericTag slot = (NumericTag) current.get("Slot");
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

    private boolean updateEquipmentSlot(String slotName, CompoundTag replacement) {
        Tag saved = equipmentNbt.get(slotName);
        if(replacement == null) {
            if(saved == null) return false;
            equipmentNbt.remove(slotName);
        } else if(saved instanceof CompoundTag current && Objects.equals(current.get("id"), replacement.get("id"))) {
            return updateItemData(current, replacement);
        } else {
            equipmentNbt.put(slotName, replacement);
        }
        return true;
    }

    private boolean updateItemData(CompoundTag current, CompoundTag replacement) {
        NumericTag count = (NumericTag) replacement.get(KEY_OF_COUNT);
        boolean countChanged = !(current.get(KEY_OF_COUNT) instanceof NumericTag savedCount) || savedCount.intValue() != count.intValue();
        if(countChanged) current.put(KEY_OF_COUNT, count);

        Tag data = replacement.get(KEY_OF_NBT);
        if(Objects.equals(current.get(KEY_OF_NBT), data)) return countChanged;
        if(data == null) current.remove(KEY_OF_NBT);
        else current.put(KEY_OF_NBT, data);
        return true;
    }
}
