package net.opanel.luckperms;

import net.luckperms.api.context.ImmutableContextSet;
import net.luckperms.api.node.Node;
import net.luckperms.api.node.NodeBuilder;
import net.luckperms.api.node.metadata.types.InheritanceOriginMetadata;
import net.luckperms.api.node.types.ChatMetaNode;
import net.luckperms.api.node.types.InheritanceNode;
import net.luckperms.api.node.types.WeightNode;

import java.time.Instant;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

public record LuckPermsNode(
        String key,
        Boolean value,
        Long expiry, // Unix time in seconds, null for permanent nodes
        Map<String, Set<String>> contexts
) {
    public Node toNode() {
        if(key == null || key.isBlank()) throw new IllegalArgumentException("Node key is missing.");
        if(value == null) throw new IllegalArgumentException("Node value is missing.");

        NodeBuilder<?, ?> builder = Node.builder(key).value(value).context(getContexts(contexts));
        if(expiry != null) {
            if(expiry <= 0 || expiry > Instant.MAX.getEpochSecond()) throw new IllegalArgumentException("Invalid node expiry.");
            builder.expiry(expiry);
        }
        return builder.build();
    }

    public static ImmutableContextSet getContexts(Map<String, Set<String>> contexts) {
        if(contexts == null) return ImmutableContextSet.empty();

        ImmutableContextSet.Builder builder = ImmutableContextSet.builder();
        for(Map.Entry<String, Set<String>> entry : contexts.entrySet()) {
            String key = entry.getKey();
            Set<String> values = entry.getValue();
            if(key == null || key.isBlank() || values == null || values.isEmpty()) {
                throw new IllegalArgumentException("Invalid context.");
            }
            for(String value : values) {
                if(value == null || value.isBlank()) throw new IllegalArgumentException("Invalid context value.");
                builder.add(key, value);
            }
        }
        return builder.build();
    }

    public static HashMap<String, Object> serialize(Node node) {
        HashMap<String, Object> obj = new HashMap<>();
        obj.put("type", node.getType().name().toLowerCase(Locale.ROOT));
        obj.put("key", node.getKey());
        obj.put("value", node.getValue());
        if(node.hasExpiry()) obj.put("expiry", node.getExpiry().getEpochSecond());
        obj.put("contexts", node.getContexts().toMap());

        if(node instanceof InheritanceNode parent) {
            obj.put("group", parent.getGroupName());
        } else if(node instanceof ChatMetaNode<?, ?> meta) {
            obj.put("priority", meta.getPriority());
            obj.put("text", meta.getMetaValue());
        } else if(node instanceof WeightNode weight) {
            obj.put("weight", weight.getWeight());
        }
        node.getMetadata(InheritanceOriginMetadata.KEY).ifPresent(origin -> {
            obj.put("source", origin.getOrigin().getName());
            obj.put("sourceType", origin.getOrigin().getType());
        });
        return obj;
    }
}
