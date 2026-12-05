package net.opanel.neoforge_helper.mixin;

import net.minecraft.network.chat.PlayerChatMessage;
import net.minecraft.server.network.ServerGamePacketListenerImpl;
import net.opanel.neoforge_helper.NeoChat;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(targets = "net.minecraft.server.network.ServerGamePacketListenerImpl", remap = false)
abstract class NeoChatMixin {
    @Inject(method = "broadcastChatMessage(Lnet/minecraft/network/chat/PlayerChatMessage;)V", at = @At("HEAD"), remap = false)
    private void opanel$capture(PlayerChatMessage message, CallbackInfo ci) {
        var listener = (ServerGamePacketListenerImpl)(Object)this;
        if(!listener.isAcceptingMessages() || !message.filterMask().isEmpty()) return;
        var player = listener.player;
        NeoChat.emit(player.getName().getString(), player.getUUID().toString(), message.decoratedContent().getString());
    }
}
