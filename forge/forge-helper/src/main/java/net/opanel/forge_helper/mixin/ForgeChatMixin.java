package net.opanel.forge_helper.mixin;

import net.minecraft.network.chat.PlayerChatMessage;
import net.minecraft.server.network.ServerGamePacketListenerImpl;
import net.opanel.forge_helper.ForgeChat;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(value = ServerGamePacketListenerImpl.class, remap = false)
abstract class ForgeChatMixin {
    @Inject(method = {"broadcastChatMessage(Lnet/minecraft/network/chat/PlayerChatMessage;)V",
            "m_243086_(Lnet/minecraft/network/chat/PlayerChatMessage;)V"}, at = @At("HEAD"))
    private void opanel$capture(PlayerChatMessage message, CallbackInfo ci) {
        var listener = (ServerGamePacketListenerImpl)(Object)this;
        if(!listener.isAcceptingMessages() || !message.filterMask().isEmpty()) return;
        var player = listener.player;
        ForgeChat.emit(player.getName().getString(), player.getUUID().toString(), message.decoratedContent().getString());
    }
}
