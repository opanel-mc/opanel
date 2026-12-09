package net.opanel.neoforge_helper.mixin;

import net.minecraft.network.chat.PlayerChatMessage;
import net.minecraft.server.network.ServerGamePacketListenerImpl;
import net.opanel.neoforge_helper.NeoChat;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.ModifyArg;

@Mixin(targets = "net.minecraft.server.network.ServerGamePacketListenerImpl", remap = false)
abstract class NeoChatMixin {
    @ModifyArg(method = "broadcastChatMessage(Lnet/minecraft/network/chat/PlayerChatMessage;)V",
            at = @At(value = "INVOKE", target = "Lnet/minecraft/server/players/PlayerList;broadcastChatMessage(Lnet/minecraft/network/chat/PlayerChatMessage;Lnet/minecraft/server/level/ServerPlayer;Lnet/minecraft/network/chat/ChatType$Bound;)V"), index = 0, remap = false)
    private PlayerChatMessage opanel$capture(PlayerChatMessage message) {
        var listener = (ServerGamePacketListenerImpl)(Object)this;
        if(!listener.isAcceptingMessages() || !message.filterMask().isEmpty()) return message;
        var player = listener.player;
        NeoChat.emit(player.getName().getString(), player.getUUID().toString(), message.decoratedContent().getString());
        return message;
    }
}
