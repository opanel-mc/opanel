package net.opanel.forge_helper.mixin;

import net.minecraft.network.chat.PlayerChatMessage;
import net.minecraft.server.network.ServerGamePacketListenerImpl;
import net.opanel.forge_helper.ForgeChat;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.ModifyArg;
import org.spongepowered.asm.mixin.injection.Group;

@Mixin(value = ServerGamePacketListenerImpl.class, remap = false)
abstract class ForgeChatMixin {
    @Group(name = "publicChat", min = 1, max = 1)
    @ModifyArg(method = "broadcastChatMessage(Lnet/minecraft/network/chat/PlayerChatMessage;)V",
            at = @At(value = "INVOKE", target = "Lnet/minecraft/server/players/PlayerList;broadcastChatMessage(Lnet/minecraft/network/chat/PlayerChatMessage;Lnet/minecraft/server/level/ServerPlayer;Lnet/minecraft/network/chat/ChatType$Bound;)V"), index = 0, require = 0)
    private PlayerChatMessage opanel$captureMojang(PlayerChatMessage message) {
        return opanel$capture(message);
    }

    @Group(name = "publicChat", min = 1, max = 1)
    @ModifyArg(method = "m_243086_(Lnet/minecraft/network/chat/PlayerChatMessage;)V",
            at = @At(value = "INVOKE", target = "Lnet/minecraft/server/players/PlayerList;m_243049_(Lnet/minecraft/network/chat/PlayerChatMessage;Lnet/minecraft/server/level/ServerPlayer;Lnet/minecraft/network/chat/ChatType$Bound;)V"), index = 0, require = 0)
    private PlayerChatMessage opanel$captureSrg(PlayerChatMessage message) {
        return opanel$capture(message);
    }

    private PlayerChatMessage opanel$capture(PlayerChatMessage message) {
        var listener = (ServerGamePacketListenerImpl)(Object)this;
        if(!listener.isAcceptingMessages() || !message.filterMask().isEmpty()) return message;
        var player = listener.player;
        ForgeChat.emit(player.getName().getString(), player.getUUID().toString(), message.decoratedContent().getString());
        return message;
    }
}
