package net.opanel;

import net.opanel.common.Constants;
import net.opanel.common.OPanelVault;
import net.opanel.common.features.VaultFeature;
import net.opanel.config.ConfigManager;
import net.opanel.config.OPanelConfiguration;
import net.opanel.extension.ExtensionManager;
import net.opanel.luckperms.LuckPermsManager;
import net.opanel.monitor.ActivityManager;
import net.opanel.monitor.MonitorManager;
import net.opanel.event.OPanelPlayerInventoryChangeEvent;
import net.opanel.map.MapRenderManager;
import net.opanel.task.ScheduledTaskManager;
import net.opanel.terminal.LogListenerManager;
import net.opanel.common.OPanelServer;
import net.opanel.logger.Loggable;
import net.opanel.time.Uptimer;
import net.opanel.time.TPS;
import net.opanel.utils.Utils;
import net.opanel.web.AccessKeyHasher;
import net.opanel.web.OidcManager;
import net.opanel.web.WebServer;

import java.io.File;
import java.io.IOException;
import java.nio.file.Path;
import java.nio.file.Paths;

public class OPanel {
    public static final String VERSION;
    public static final String JAVALIN_VERSION;
    public static final Path OPANEL_DIR_PATH = Paths.get("").resolve("opanel");
    public static final Path TMP_DIR_PATH = OPANEL_DIR_PATH.resolve(".tmp");
    public static final Path EXTENSIONS_DIR_PATH = OPANEL_DIR_PATH.resolve("extensions");
    public static final Path MAP_DATA_PATH = OPANEL_DIR_PATH.resolve("mapdata");
    public static final Path INITIAL_ACCESS_KEY_PATH = OPANEL_DIR_PATH.resolve("INITIAL_ACCESS_KEY.txt");
    public static final Path MCDR_BRIDGE_FLAG_PATH = OPANEL_DIR_PATH.resolve(".mcdr_bridge_active");

    static {
        VERSION = Utils.readPropertyValueFromResources("opanel.properties", "version");
        JAVALIN_VERSION = Utils.readPropertyValueFromResources("META-INF/maven/io.javalin/javalin/pom.properties", "version");
    }

    private final ConfigManager configManager;
    public final Loggable logger;

    private final Uptimer uptimer;
    private final ScheduledTaskManager scheduledTaskManager;
    private final MapRenderManager mapRenderManager;
    private final MonitorManager monitorManager;
    private final ActivityManager activityManager;
    private final ExtensionManager extensionManager;
    private final OidcManager oidcManager;
    private final WebServer webServer;
    private OPanelServer server;
    private LuckPermsManager luckPermsManager;
    private OPanelVault vault;
    private LogListenerManager logListenerManager;

    public OPanel(ConfigManager configManager, Loggable logger) {
        this.configManager = configManager;
        this.logger = logger;
        uptimer = new Uptimer();

        // Initialize OPanel directory
        try {
            init();
        } catch (IOException e) {
            logger.error("Failed to initialize OPanel directories: " + e.getMessage());
            throw new RuntimeException("OPanel initialization failed", e);
        }

        // Initialize scheduled task manager
        scheduledTaskManager = new ScheduledTaskManager(this);

        // Initialize map renderer
        mapRenderManager = new MapRenderManager(this);

        // Initialize monitor service
        monitorManager = new MonitorManager(this);

        // Initialize activity recorder
        activityManager = new ActivityManager(this);

        // Initialize inventory poller
        OPanelPlayerInventoryChangeEvent.registerPoller(this);

        // Initialize extensions
        extensionManager = new ExtensionManager(this);

        // Initialize oidc
        oidcManager = new OidcManager();

        // Setup web server
        webServer = new WebServer(this);
    }

    private void init() throws IOException {
        // Create OPanel directory
        File opanelDir = OPANEL_DIR_PATH.toFile();
        if(!opanelDir.exists() && !opanelDir.mkdir()) {
            throw new IOException("Cannot initialize opanel directory.");
        }
        // Create .tmp directory
        File tmpDir = TMP_DIR_PATH.toFile();
        if(!tmpDir.exists() && !tmpDir.mkdir()) {
            throw new IOException("Cannot initialize opanel/.tmp directory.");
        }
        if(tmpDir.list().length > 0) {
            Utils.clearDirectoryRecursively(tmpDir.toPath());
        }
        File extensionsDir = EXTENSIONS_DIR_PATH.toFile();
        if(!extensionsDir.exists() && !extensionsDir.mkdir()) {
            throw new IOException("Cannot initialize opanel/extensions directory.");
        }
        File mapDataDir = MAP_DATA_PATH.toFile();
        if(!mapDataDir.exists() && !mapDataDir.mkdir()) {
            throw new IOException("Cannot initialize opanel/mapdata directory.");
        }
        // Remove access key txt file if exists
        File initialAccessKeyFile = INITIAL_ACCESS_KEY_PATH.toFile();
        if(initialAccessKeyFile.exists() && !initialAccessKeyFile.delete()) {
            throw new IOException("Cannot delete opanel/INITIAL_ACCESS_KEY.txt file, please delete it manually for your server security.");
        }
    }

    public void onTick() {
        TPS.onTick();
    }

    public OPanelConfiguration getConfig() {
        return configManager.get();
    }

    public void setConfig(OPanelConfiguration config) {
        configManager.set(config);
    }

    public boolean initializeAccessKey() {
        boolean initialAccessKeyGenerated = false;
        OPanelConfiguration config = getConfig();
        if(config.accessKey == null || config.accessKey.isBlank()) {
            // Generate access key and then store it into the config
            final String accessKey = Utils.generateRandomCharSequence(16, true);
            config.accessKey = AccessKeyHasher.hash(accessKey);
            setConfig(config);

            // Store the plaintext access key into the temp file
            try {
                Utils.writeTextFile(INITIAL_ACCESS_KEY_PATH, Constants.INITIAL_ACCESS_KEY_TEMPLATE + accessKey);
            } catch (IOException e) {
                logger.error("Failed to write the initial access key into INITIAL_ACCESS_KEY.txt: "+ e.getMessage());
                throw new RuntimeException("Plaintext initial access key storage failed", e);
            }
            initialAccessKeyGenerated = true;
        } else {
            String wrappedKey = AccessKeyHasher.wrapLegacyIfNeeded(config.accessKey);
            if(wrappedKey != null) {
                config.accessKey = wrappedKey;
                setConfig(config);
                logger.warn("Legacy MD5 access key hash detected and wrapped with bcrypt. Log in to the panel once to complete the migration to native bcrypt.");
            }
        }
        if(config.salt == null || config.salt.isBlank()) {
            // Generate salt and then store it into the config
            config.salt = Utils.generateRandomCharSequence(6, true);
            setConfig(config);
        }
        return initialAccessKeyGenerated;
    }

    public Uptimer getUptimer() {
        return uptimer;
    }

    public ScheduledTaskManager getScheduledTaskManager() {
        return scheduledTaskManager;
    }

    public MapRenderManager getMapRenderManager() {
        return mapRenderManager;
    }

    public MonitorManager getMonitorManager() {
        return monitorManager;
    }

    public ActivityManager getActivityManager() {
        return activityManager;
    }

    public ExtensionManager getExtensionManager() {
        return extensionManager;
    }

    public OidcManager getOidcManager() {
        return oidcManager;
    }

    public WebServer getWebServer() {
        return webServer;
    }

    public void setServer(OPanelServer server) {
        this.server = server;
        try {
            luckPermsManager = new LuckPermsManager(server);
        } catch (NoClassDefFoundError e) {
            // LuckPerms is an optional dependency.
            luckPermsManager = null;
        }
        scheduledTaskManager.start();
        extensionManager.loadExtensions();
    }

    public OPanelServer getServer() {
        return server;
    }

    public LuckPermsManager getLuckPermsManager() {
        return luckPermsManager;
    }

    public void initVault() {
        vault = server instanceof VaultFeature feature ? feature.getVault() : null;
    }

    public OPanelVault getVault() {
        return vault;
    }

    public void setLogListenerManager(LogListenerManager manager) {
        logListenerManager = manager;
    }

    public LogListenerManager getLogListenerManager() {
        return logListenerManager;
    }

    public void stop() {
        if(webServer != null) {
            try {
                webServer.stop();
            } catch (Exception e) {
                logger.error("Failed to stop web server: " + e.getMessage());
            }
        }

        if(extensionManager != null) {
            extensionManager.unloadExtensions();
        }

        if(scheduledTaskManager != null) {
            scheduledTaskManager.shutdown();
        }

        if(mapRenderManager != null) {
            mapRenderManager.shutdown();
        }

        if(monitorManager != null) {
            monitorManager.shutdown();
        }

        if(activityManager != null) {
            activityManager.shutdown();
        }

        if(oidcManager != null) {
            oidcManager.shutdown();
        }

        OPanelPlayerInventoryChangeEvent.shutdown();
    }

    public String getStatus() {
        String webServerHost = getConfig().webServerHost;
        if(webServerHost == null || webServerHost.isBlank()) {
            webServerHost = OPanelConfiguration.defaultConfig.webServerHost;
        }

        StringBuilder sb = new StringBuilder();
        sb.append("§6§lOPanel §r§fStatus\n");
        sb.append("§r§7Version: §f").append(VERSION).append("\n");
        sb.append("§r§7Status: ").append(getWebServer().isRunning() ? "§aRunning" : "§cStopped").append("\n");
        sb.append("§r§7Host: §f").append(webServerHost).append("\n");
        sb.append("§r§7Port: §f").append(getConfig().webServerPort).append("\n");
        sb.append("§r§7Javalin Version: §f").append(JAVALIN_VERSION);
        return sb.toString();
    }

    public static boolean isMCDRBridgeActive() {
        return MCDR_BRIDGE_FLAG_PATH.toFile().exists();
    }
}
