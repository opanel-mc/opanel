package net.opanel.neoforge_1_21_5;

import com.mojang.brigadier.exceptions.CommandSyntaxException;
import net.minecraft.nbt.*;
import net.opanel.common.OPanelInventory;
import net.opanel.common.OPanelInventoryType;
import net.opanel.neoforge_helper.BaseNeoOfflineInventory;
import net.opanel.neoforge_helper.utils.NeoUtils;

import java.io.IOException;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.Optional;

public class NeoOfflineInventory extends BaseNeoOfflineInventory implements OPanelInventory {
    public NeoOfflineInventory(Path playerDataPath) {
        super(playerDataPath);

        try {
            nbt = NbtIo.readCompressed(playerDataPath, NbtAccounter.unlimitedHeap());
            nbtList = nbt.getListOrEmpty("Inventory");
            enderNbtList = nbt.getListOrEmpty("EnderItems");
            equipmentNbt = nbt.getCompound("equipment").orElseGet(CompoundTag::new);
        } catch (IOException e) {
            e.printStackTrace();
        }
    }

    @Override
    protected String keyOfCount() {
        return "count";
    }

    @Override
    protected String keyOfNBT() {
        return "components";
    }

    @Override
    protected void saveNbt() throws IOException {
        NbtIo.writeCompressed(nbt, playerDataPath);
    }

    @Override
    public List<OPanelItemStack> getItems(OPanelInventoryType inventoryType) {
        if(inventoryType == OPanelInventoryType.EQUIPMENTS) return getEquipmentItems();

        List<OPanelItemStack> items = new ArrayList<>();
        ListTag nbtList = getNbtList(inventoryType);

        int nextSlot = 0;
        for(int i = 0; i < nbtList.size(); i++) {
            CompoundTag itemNbt = nbtList.getCompoundOrEmpty(i);
            int slot = itemNbt.getByteOr("Slot", (byte) 0);
            if(slot > nextSlot) {
                for(int j = nextSlot; j < slot; j++) {
                    items.add(new OPanelItemStack(j, "minecraft:air", 0, null));
                }
            }

            String id = itemNbt.getStringOr("id", "minecraft:air");
            int count = itemNbt.getByteOr(KEY_OF_COUNT, (byte) 0);
            Optional<CompoundTag> nbt = itemNbt.getCompound(KEY_OF_NBT);
            items.add(new OPanelItemStack(slot, id, count, nbt.map(CompoundTag::toString).orElse(null)));
            nextSlot = slot + 1;
        }

        if(nextSlot <= 35) {
            for(int i = nextSlot; i < 36; i++) {
                items.add(new OPanelItemStack(i, "minecraft:air", 0, null));
            }
        }

        return OPanelInventory.normalizeSavedItems(inventoryType, items);
    }

    @Override
    public void setItems(OPanelInventoryType inventoryType, List<OPanelItemStack> items) throws CommandSyntaxException {
        if(inventoryType == OPanelInventoryType.EQUIPMENTS) {
            try {
                for(int slot = 0; slot < inventoryType.getSize(); slot++) {
                    equipmentNbt.remove(OPanelInventoryType.getEquipmentSlotName(slot));
                }
                for(OPanelItemStack item : items) {
                    if(item == null || item.isEmpty() || item.slot() < 0 || item.slot() >= inventoryType.getSize()) continue;
                    equipmentNbt.put(OPanelInventoryType.getEquipmentSlotName(item.slot()), toNbt(inventoryType, item));
                }
                saveSection(inventoryType);
            } catch (IOException e) {
                e.printStackTrace();
            }
            return;
        }

        ListTag nbtList = getNbtList(inventoryType);

        try {
            for(int i = nbtList.size() - 1; i >= 0; i--) {
                CompoundTag savedItemNbt = nbtList.getCompoundOrEmpty(i);
                if(inventoryType.fromSavedSlot(savedItemNbt.getByteOr("Slot", (byte) 0)) >= 0) nbtList.remove(i);
            }

            for(OPanelItemStack item : items) {
                if(item == null || item.isEmpty() || item.slot() < 0 || item.slot() >= inventoryType.getSize()) continue;
                nbtList.add(toNbt(inventoryType, item));
            }
            saveSection(inventoryType);
        } catch (IOException e) {
            e.printStackTrace();
        }
    }

    @Override
    protected boolean updateListSlot(ListTag items, int savedSlot, CompoundTag replacement) {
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

    @Override
    protected boolean updateItemData(CompoundTag current, CompoundTag replacement) {
        NumericTag count = (NumericTag) replacement.get(KEY_OF_COUNT);
        boolean countChanged = !(current.get(KEY_OF_COUNT) instanceof NumericTag savedCount)
                || savedCount.intValue() != count.intValue();
        if(countChanged) current.put(KEY_OF_COUNT, count);

        Tag data = replacement.get(KEY_OF_NBT);
        if(Objects.equals(current.get(KEY_OF_NBT), data)) return countChanged;
        if(data == null) current.remove(KEY_OF_NBT);
        else current.put(KEY_OF_NBT, data);
        return true;
    }

    @Override
    protected CompoundTag toNbt(OPanelInventoryType inventoryType, OPanelItemStack item) throws CommandSyntaxException {
        CompoundTag itemNbt = new CompoundTag();
        if(inventoryType != OPanelInventoryType.EQUIPMENTS) {
            itemNbt.putByte("Slot", (byte) inventoryType.toSavedSlot(item.slot()));
        }
        itemNbt.putString("id", item.id());
        itemNbt.putByte(KEY_OF_COUNT, (byte) item.count());
        if(item.snbt() != null) {
            itemNbt.put(KEY_OF_NBT, TagParser.parseCompoundFully(item.snbt()));
        }
        return itemNbt;
    }

    private List<OPanelItemStack> getEquipmentItems() {
        List<OPanelItemStack> items = OPanelInventory.createEmptyItems(OPanelInventoryType.EQUIPMENTS);
        for(int slot = 0; slot < OPanelInventoryType.EQUIPMENTS.getSize(); slot++) {
            Optional<CompoundTag> itemNbt = equipmentNbt.getCompound(OPanelInventoryType.getEquipmentSlotName(slot));
            if(itemNbt.isEmpty()) continue;
            CompoundTag value = itemNbt.get();
            Optional<CompoundTag> components = value.getCompound(KEY_OF_NBT);
            items.set(slot, new OPanelItemStack(
                slot,
                value.getStringOr("id", "minecraft:air"),
                value.getByteOr(KEY_OF_COUNT, (byte) 0),
                components.map(CompoundTag::toString).orElse(null)
            ));
        }
        return items;
    }

}
