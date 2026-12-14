package net.opanel.paper_helper;

import de.tr7zw.changeme.nbtapi.NBT;
import de.tr7zw.changeme.nbtapi.iface.ReadWriteNBT;
import net.opanel.OPanel;
import net.opanel.common.OPanelDifficulty;
import net.opanel.common.OPanelGameMode;
import net.opanel.common.OPanelSave;
import net.opanel.common.OPanelServer;
import net.opanel.common.features.PaperDimensionFeature;
import net.opanel.paper_helper.utils.PaperUtils;
import net.opanel.utils.Utils;
import org.bukkit.Difficulty;
import org.bukkit.GameMode;
import org.bukkit.Server;
import org.bukkit.World;
import org.bukkit.plugin.java.JavaPlugin;

import java.io.FileInputStream;
import java.io.IOException;
import java.nio.file.AccessDeniedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.HashMap;
import java.util.Properties;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

public abstract class BasePaperSave implements OPanelSave, PaperDimensionFeature {
    protected final JavaPlugin plugin;
    protected final TaskRunner runner;
    protected final Server server;
    protected final Path savePath;
    private ReadWriteNBT rootNbt;
    protected ReadWriteNBT nbt;

    public BasePaperSave(JavaPlugin plugin, Server server, Path path) {
        this.plugin = plugin;
        runner = (TaskRunner) plugin;
        this.server = server;
        savePath = path;
        try {
            rootNbt = NBT.readFile(savePath.resolve("level.dat").toFile());
            nbt = rootNbt.getCompound("Data");
        } catch (IOException e) {
            e.printStackTrace();
        }
    }

    protected void saveNbt() throws IOException {
        NBT.writeFile(savePath.resolve("level.dat").toFile(), rootNbt);
    }

    protected World getCurrentWorld() {
        return server.getWorlds().get(0);
    }

    @Override
    public String getName() {
        return savePath.getFileName().toString();
    }

    @Override
    public String getDisplayName() {
        return nbt.getString("LevelName").replaceAll("\u00C2", "");
    }

    @Override
    public void setDisplayName(String displayName) throws IOException {
        nbt.setString("LevelName", displayName);
        saveNbt();
    }

    @Override
    public Path getPath() {
        return savePath.toAbsolutePath();
    }

    @Override
    public Path getNetherPath() {
        return Path.of("DIM-1");
    }

    @Override
    public Path getTheEndPath() {
        return Path.of("DIM1");
    }

    @Override
    public long getSize() throws IOException {
        return Utils.getDirectorySize(savePath);
    }

    @Override
    public boolean isPrimaryWorld() {
        return getCurrentWorld().getName().equals(getName());
    }

    @Override
    public boolean isLoaded() {
        if(isPrimaryWorld()) return true;

        try {
            Path directory = getPath().normalize();
            Path realDirectory = savePath.toRealPath();
            for(World world : server.getWorlds()) {
                Path folder = world.getWorldFolder().toPath();
                if(folder.toAbsolutePath().normalize().startsWith(directory)
                        || folder.toRealPath().startsWith(realDirectory)) return true;
            }
            return false;
        } catch (IOException e) {
            // Keep deletion disabled when a world directory cannot be verified.
            return true;
        }
    }

    @Override
    public boolean isSelected() throws IOException {
        Properties properties = new Properties();
        properties.load(new FileInputStream(OPanelServer.serverPropertiesPath.toFile()));
        return properties.getProperty("level-name").replaceAll("\u00c2", "").equals(getName());
    }

    @Override
    public void setToCurrent() throws IOException {
        if(isSelected()) return;
        OPanelServer.writePropertiesContent(OPanelServer.getPropertiesContent().replaceAll("level-name=.+", "level-name="+ getName()));
    }

    @Override
    public OPanelGameMode getDefaultGameMode() {
        if(isPrimaryWorld()) return OPanelGameMode.valueOf(server.getDefaultGameMode().name());

        int gamemode = nbt.getInteger("GameType");
        return OPanelGameMode.fromId(gamemode);
    }

    @Override
    public void setDefaultGameMode(OPanelGameMode gamemode) throws IOException {
        if(isPrimaryWorld()) setRuntimeDefaultGameMode(gamemode);

        nbt.setInteger("GameType", gamemode.getId());
        saveNbt();
    }

    protected void setRuntimeDefaultGameMode(OPanelGameMode gamemode) {
        server.setDefaultGameMode(GameMode.valueOf(gamemode.name()));
    }

    @Override
    @SuppressWarnings("deprecation")
    public OPanelDifficulty getDifficulty() throws IOException {
        if(isPrimaryWorld()) return OPanelDifficulty.fromId(getCurrentWorld().getDifficulty().getValue());

        byte difficulty = nbt.getByte("Difficulty");
        return OPanelDifficulty.fromId(difficulty);
    }

    @Override
    public void setDifficulty(OPanelDifficulty difficulty) throws IOException {
        if(isPrimaryWorld()) {
            runner.runTask(() -> {
                switch(difficulty) {
                    case PEACEFUL -> getCurrentWorld().setDifficulty(Difficulty.PEACEFUL);
                    case EASY -> getCurrentWorld().setDifficulty(Difficulty.EASY);
                    case NORMAL -> getCurrentWorld().setDifficulty(Difficulty.NORMAL);
                    case HARD -> getCurrentWorld().setDifficulty(Difficulty.HARD);
                }
            });
        }

        nbt.setByte("Difficulty", (byte) difficulty.getId());
        saveNbt();
    }

    @Override
    public boolean isDifficultyLocked() throws IOException {
        if(isPrimaryWorld()) return PaperUtils.isDifficultyLocked(getCurrentWorld());

        return nbt.getByte("DifficultyLocked") == 1;
    }

    @Override
    public void setDifficultyLocked(boolean locked) throws IOException {
        if(isPrimaryWorld()) setRuntimeDifficultyLocked(locked);

        nbt.setByte("DifficultyLocked", (byte) (locked ? 1 : 0));
        saveNbt();
    }

    protected void setRuntimeDifficultyLocked(boolean locked) throws IOException {
        IOException[] failure = new IOException[1];
        runner.runTask(() -> {
            try {
                PaperUtils.setDifficultyLocked(getCurrentWorld(), locked);
            } catch (IOException e) {
                failure[0] = e;
            }
        });
        if(failure[0] != null) throw failure[0];
    }

    @Override
    public boolean isHardcore() throws IOException {
        if(isPrimaryWorld()) return getCurrentWorld().isHardcore();

        return nbt.getByte("hardcore") == 1;
    }

    @Override
    public void setHardcoreEnabled(boolean enabled) throws IOException {
        if(isPrimaryWorld()) {
            runner.runTask(() -> getCurrentWorld().setHardcore(enabled));
        }

        nbt.setByte("hardcore", (byte) (enabled ? 1 : 0));
        saveNbt();
    }

    @Override
    public HashMap<String, Boolean> getDatapacks() {
        HashMap<String, Boolean> datapacks = new HashMap<>();
        ReadWriteNBT datapacksNbt = nbt.getCompound("DataPacks");
        datapacksNbt.getStringList("Enabled").forEach(name -> datapacks.put(name, true));
        datapacksNbt.getStringList("Disabled").forEach(name -> datapacks.put(name, false));
        return datapacks;
    }

    @Override
    public void toggleDatapack(String id, boolean enabled) throws IOException {
        Boolean currentEnabled = getDatapacks().get(id);
        if(currentEnabled == null || currentEnabled == enabled) return;
        if(id.equals("vanilla")) return;

        if(isPrimaryWorld()) {
            runner.runTask(() -> {
                server.dispatchCommand(server.getConsoleSender(), "datapack "+ (enabled ? "enable" : "disable") +" \""+ id +"\"");
            });
        }

        ReadWriteNBT datapacksNbt = nbt.getCompound("DataPacks");
        if(enabled) {
            datapacksNbt.getStringList("Disabled").remove(id);
            datapacksNbt.getStringList("Enabled").add(id);
        } else {
            datapacksNbt.getStringList("Enabled").remove(id);
            datapacksNbt.getStringList("Disabled").add(id);
        }
        saveNbt();
    }

    @Override
    public void delete() throws IOException {
        Path target = OPanel.TMP_DIR_PATH.resolve("save-delete-"+ UUID.randomUUID());
        CompletableFuture<Path> move = new CompletableFuture<>();
        runner.runTaskSync(() -> {
            try {
                if(isLoaded()) throw new AccessDeniedException(getName());
                synchronized(move) {
                    if(!move.isDone()) move.complete(Files.move(savePath, target, StandardCopyOption.ATOMIC_MOVE));
                }
            } catch (Exception e) {
                move.completeExceptionally(e);
            }
        });

        try {
            move.get(5, TimeUnit.SECONDS);
        } catch (InterruptedException | TimeoutException e) {
            if(e instanceof InterruptedException) Thread.currentThread().interrupt();
            // Cancel before the rename, or finish cleanup if it already succeeded.
            synchronized(move) {
                if(move.cancel(false) || move.isCompletedExceptionally()) throw new IOException(e);
            }
        } catch (ExecutionException e) {
            if(e.getCause() instanceof IOException cause) throw cause;
            throw new IOException(e.getCause());
        }
        Utils.deleteDirectoryRecursively(target);
    }
}
