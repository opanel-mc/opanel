package net.opanel.fabric_1_19_4;

import com.cozooo.dlc_fileops_helper.FileOpsHelperBootstrap;
import net.fabricmc.api.DedicatedServerModInitializer;
import net.fabricmc.fabric.api.command.v2.CommandRegistrationCallback;
import net.fabricmc.fabric.api.event.lifecycle.v1.ServerLifecycleEvents;
import net.fabricmc.fabric.api.event.lifecycle.v1.ServerTickEvents;
import net.fabricmc.fabric.api.message.v1.ServerMessageEvents;
import net.minecraft.network.message.MessageType;
import net.minecraft.server.MinecraftServer;
import net.minecraft.registry.RegistryKeys;
import net.opanel.*;
import net.opanel.fabric_1_19_4.command.OPanelCommand;
import net.opanel.fabric_1_19_4.terminal.LogListenerManagerImpl;
import net.opanel.fabric_helper.FabricChat;
import net.opanel.fabric_helper.config.ConfigManagerImpl;
import org.apache.logging.log4j.LogManager;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.nio.file.Paths;

public class Main implements DedicatedServerModInitializer {
    public static final String MODID = "opanel";
    public static final Logger LOGGER = LoggerFactory.getLogger(MODID);
    public OPanel instance;

    private LogListenerManagerImpl logListenerAppender;

    @Override
    public void onInitializeServer() {
        ServerMessageEvents.GAME_MESSAGE.register((server, message, overlay) -> FabricChat.confirmBroadcast(message));
        FileOpsHelperBootstrap.initialize(Paths.get(""), OPanel.TMP_DIR_PATH);

        instance = new OPanel(new ConfigManagerImpl(), new LoggerImpl(LOGGER));

        initLogListenerAppender();

        ServerLifecycleEvents.SERVER_STARTED.register(this::onServerStart);
        ServerLifecycleEvents.SERVER_STOPPING.register(this::onServerStop);
        ServerTickEvents.START_SERVER_TICK.register(this::onServerTick);

        new FabricListener();
        ServerMessageEvents.CHAT_MESSAGE.register((message, player, type) -> {
            var registry = player.getServer().getRegistryManager().get(RegistryKeys.MESSAGE_TYPE);
            if(!message.filterMask().isPassThrough() || !registry.getKey(type.type()).filter(MessageType.CHAT::equals).isPresent()) return;
            FabricChat.emit(
                    player.getName().getString(),
                    player.getUuid().toString(),
                    message.getContent().getString()
            );
        });

        CommandRegistrationCallback.EVENT.register(new OPanelCommand(instance));
    }

    private void initLogListenerAppender() {
        final org.apache.logging.log4j.core.Logger logger = (org.apache.logging.log4j.core.Logger) LogManager.getRootLogger();
        logListenerAppender = LogListenerManagerImpl.createAppender("LogListenerAppender", true);
        logListenerAppender.start();
        logger.addAppender(logListenerAppender);
        instance.setLogListenerManager(logListenerAppender);
    }

    private void disposeLogListenerAppender() {
        final org.apache.logging.log4j.core.Logger logger = (org.apache.logging.log4j.core.Logger) LogManager.getRootLogger();
        logger.removeAppender(logListenerAppender);
        logListenerAppender.clearListeners();
    }

    private void onServerStart(MinecraftServer server) {
        instance.setServer(new FabricServer(server));

        try {
            instance.getWebServer().start(); // default port 3000
            instance.getMapRenderManager().init();
        } catch (Exception e) {
            e.printStackTrace();
        }
    }

    private void onServerStop(MinecraftServer server) {
        try {
            if(logListenerAppender != null) disposeLogListenerAppender();
        } catch(Exception e) {
            LOGGER.error("Failed to dispose log listener appender: " + e.getMessage());
        }
        
        try {
            if(instance != null) instance.stop();
        } catch(Exception e) {
            LOGGER.error("Failed to stop OPanel instance: " + e.getMessage());
        }
    }

    private void onServerTick(MinecraftServer server) {
        instance.onTick();
    }
}
