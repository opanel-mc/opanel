package net.opanel.luckperms;

import net.luckperms.api.LuckPerms;
import net.luckperms.api.LuckPermsProvider;
import net.luckperms.api.cacheddata.Result;
import net.luckperms.api.model.PermissionHolder;
import net.luckperms.api.model.data.NodeMap;
import net.luckperms.api.model.group.Group;
import net.luckperms.api.model.group.GroupManager;
import net.luckperms.api.model.user.User;
import net.luckperms.api.model.user.UserManager;
import net.luckperms.api.node.Node;
import net.luckperms.api.node.NodeEqualityPredicate;
import net.luckperms.api.node.NodeType;
import net.luckperms.api.node.matcher.NodeMatcher;
import net.luckperms.api.node.metadata.types.InheritanceOriginMetadata;
import net.luckperms.api.node.types.*;
import net.luckperms.api.query.QueryOptions;
import net.luckperms.api.util.Tristate;
import net.opanel.common.OPanelPlayer;
import net.opanel.common.OPanelServer;
import net.opanel.utils.Utils;

import java.util.*;
import java.util.concurrent.CompletableFuture;
import java.util.function.Function;
import java.util.function.Supplier;

public class LuckPermsManager {
    private final OPanelServer server;
    private volatile LuckPerms api;
    private CompletableFuture<Void> lastWrite = CompletableFuture.completedFuture(null);

    public LuckPermsManager(OPanelServer server) {
        this.server = server;
    }

    public boolean isAvailable() {
        // The provider can register after the web server starts.
        LuckPerms provider;
        try {
            provider = LuckPermsProvider.get();
        } catch (NoClassDefFoundError | IllegalStateException e) {
            return false;
        }
        if(provider == api) return true;

        // CachedPermissionData.queryPermission and its origin metadata require API 5.4.
        String version = provider.getPluginMetadata().getApiVersion();
        if(!version.matches("5\\.([4-9]|[1-9][0-9]+)(\\..*)?")) return false;

        api = provider;
        return true;
    }

    public CompletableFuture<List<UserGroups>> getUserGroups() {
        return getMemberships(null).thenApply(entries -> entries.stream()
                .map(entry -> new UserGroups(entry.uuid(), entry.groups()))
                .toList());
    }

    public CompletableFuture<List<UserEntry>> getUsers() {
        return getUsers(null);
    }

    private CompletableFuture<List<UserEntry>> getUsers(String groupName) {
        UserManager users = api.getUserManager();
        return getMemberships(groupName).thenCompose(entries -> {
            List<CompletableFuture<UserEntry>> results = new ArrayList<>();
            for(UserEntry entry : entries) {
                if(entry.name() != null) {
                    results.add(CompletableFuture.completedFuture(entry));
                    continue;
                }
                results.add(users.lookupUsername(entry.uuid())
                        .thenApply(name -> new UserEntry(entry.uuid(), name, entry.isOnline(), entry.groups())));
            }
            return CompletableFuture.allOf(results.toArray(CompletableFuture[]::new))
                    .thenApply(unused -> results.stream().map(CompletableFuture::join).toList());
        });
    }

    private CompletableFuture<List<UserEntry>> getMemberships(String groupName) {
        UserManager users = api.getUserManager();

        // LuckPerms omits users who only belong to the default group.
        Map<UUID, String> names = new TreeMap<>();
        Set<UUID> online = new HashSet<>();
        for(OPanelPlayer player : server.getPlayers()) {
            UUID uuid = UUID.fromString(player.getUUID());
            names.put(uuid, player.getName());
            if(player.isOnline()) online.add(uuid);
        }
        for(User user : users.getLoadedUsers()) {
            names.putIfAbsent(user.getUniqueId(), user.getUsername());
        }

        // Read stored memberships together without loading every offline user.
        CompletableFuture<Set<UUID>> uniqueUsers = (
            groupName == null || groupName.equals("default")
            ? users.getUniqueUsers()
            : CompletableFuture.completedFuture(Set.of())
        );
        return users.searchAll(NodeMatcher.type(NodeType.INHERITANCE)).thenCombine(uniqueUsers, (memberships, ids) -> {
            for(UUID id : ids) names.putIfAbsent(id, null);
            for(UUID id : memberships.keySet()) names.putIfAbsent(id, null);

            List<UserEntry> entries = new ArrayList<>();
            names.forEach((id, name) -> {
                User loaded = users.getUser(id);
                Collection<InheritanceNode> nodes = (
                    loaded == null ? memberships.getOrDefault(id, List.of()) : loaded.getNodes(NodeType.INHERITANCE)
                );
                List<String> groups = nodes.stream()
                        .filter(node -> node.getValue() && !node.hasExpired())
                        .map(InheritanceNode::getGroupName)
                        .distinct()
                        .sorted()
                        .toList();
                List<String> directGroups = groups.isEmpty() ? List.of(loaded == null ? "default" : loaded.getPrimaryGroup()) : groups;
                if(groupName != null && !directGroups.contains(groupName)) return;

                entries.add(new UserEntry(id, name, online.contains(id), directGroups));
            });
            return entries;
        });
    }

    public record UserGroups(UUID uuid, List<String> groups) {}

    public record UserEntry(UUID uuid, String name, boolean isOnline, List<String> groups) {}

    public CompletableFuture<HashMap<String, Object>> getUser(String uuid) {
        return withUser(uuid, false, user -> {
            HashMap<String, Object> obj = serializeHolder(user);
            obj.put("uuid", user.getUniqueId());
            obj.put("name", user.getUsername());
            obj.put("primaryGroup", user.getPrimaryGroup());
            return CompletableFuture.completedFuture(obj);
        });
    }

    public List<HashMap<String, Object>> getGroups() {
        return api.getGroupManager().getLoadedGroups().stream()
                .sorted(Comparator.comparing(Group::getName))
                .map(this::serializeGroup)
                .toList();
    }

    public CompletableFuture<HashMap<String, Object>> getGroup(String name) {
        return getGroup(name, false).thenApply(group -> {
            HashMap<String, Object> obj = serializeGroup(group);
            obj.putAll(serializeHolder(group));
            return obj;
        });
    }

    private HashMap<String, Object> serializeGroup(Group group) {
        HashMap<String, Object> obj = new HashMap<>();
        obj.put("name", group.getName());
        obj.put("displayName", group.getDisplayName());
        group.getWeight().ifPresent(weight -> obj.put("weight", weight));
        return obj;
    }

    private HashMap<String, Object> serializeHolder(PermissionHolder holder) {
        QueryOptions options = holder.getQueryOptions();
        HashMap<String, Object> obj = new HashMap<>();
        obj.put("contexts", options.context().toMap());
        obj.put("nodes", holder.data().toCollection().stream().map(LuckPermsNode::serialize).toList());
        obj.put("inheritedGroups", holder.getInheritedGroups(options).stream().map(Group::getName).toList());
        obj.put("inheritedNodes", holder.resolveInheritedNodes(options).stream()
                .filter(node -> node.getMetadata(InheritanceOriginMetadata.KEY)
                        .map(origin -> origin.wasInherited(holder.getIdentifier()))
                        .orElse(false))
                .map(LuckPermsNode::serialize)
                .toList());
        return obj;
    }

    public CompletableFuture<List<UserEntry>> getGroupMembers(String name) {
        return getGroup(name, false).thenCompose(group -> getUsers(group.getName()));
    }

    public CompletableFuture<Void> createGroup(String name) {
        return write(() -> loadGroup(name).thenCompose(group -> {
            if(group.isPresent()) throw new ConcurrentModificationException("Group already exists.");
            return api.getGroupManager().createAndLoadGroup(name).thenApply(created -> null);
        }));
    }

    public CompletableFuture<Void> deleteGroup(String name) {
        return write(() -> getGroup(name, true).thenCompose(group -> {
            if(group.getName().equals("default")) throw new IllegalArgumentException("Cannot delete the default group.");
            if(api.getTrackManager().getLoadedTracks().stream().anyMatch(track -> track.containsGroup(group))) {
                throw new ConcurrentModificationException("Group is part of a track.");
            }

            GroupManager groups = api.getGroupManager();
            NodeMatcher<InheritanceNode> matcher = NodeMatcher.key(InheritanceNode.builder(group).build());
            return groups.searchAll(matcher).thenCompose(children -> {
                if(!children.isEmpty()) throw new ConcurrentModificationException("Group is inherited by other groups.");
                return api.getUserManager().searchAll(matcher);
            }).thenCompose(members -> {
                if(!members.isEmpty()) throw new ConcurrentModificationException("Group still has members.");
                return groups.deleteGroup(group);
            });
        }));
    }

    private CompletableFuture<Optional<Group>> loadGroup(String name) {
        // Group names can become file names with LuckPerms' file-based storage.
        if(!Utils.isSafeFileName(name)) throw new IllegalArgumentException("Invalid group name.");
        return api.getGroupManager().loadGroup(name);
    }

    private CompletableFuture<Group> getGroup(String name, boolean refresh) {
        if(!refresh) {
            Group loaded = api.getGroupManager().getGroup(name);
            if(loaded != null) return CompletableFuture.completedFuture(loaded);
        }
        return loadGroup(name).thenApply(group -> group.orElseThrow(() -> new NoSuchElementException("Group not found.")));
    }

    public CompletableFuture<Void> editPermission(
            String type,
            String id,
            LuckPermsNode previous,
            LuckPermsNode replacement
    ) {
        return write(() -> {
            Node original = previous == null ? null : previous.toNode();
            Node updated = replacement == null ? null : replacement.toNode();
            if(
                (original != null && !(original instanceof PermissionNode))
                || (updated != null && !(updated instanceof PermissionNode))
            ) throw new IllegalArgumentException("Expected a permission node.");

            return editNode(type, id, original, updated);
        });
    }

    public CompletableFuture<Void> editParent(String type, String id, LuckPermsNode node, boolean add) {
        return write(() -> {
            Node parent = node.toNode();
            if(!(parent instanceof InheritanceNode)) throw new IllegalArgumentException("Invalid parent group.");
            return editNode(type, id, add ? null : parent, add ? parent : null);
        });
    }

    public CompletableFuture<Void> editMeta(String type, String id, LuckPermsNode previous, LuckPermsNode replacement) {
        return write(() -> {
            Node original = previous == null ? null : previous.toNode();
            Node updated = replacement == null ? null : replacement.toNode();
            if(
                (original != null && !isMetaNode(type, original))
                || (updated != null && !isMetaNode(type, updated))
            ) throw new IllegalArgumentException("Expected a prefix, suffix or group weight.");

            return editNode(type, id, original, updated);
        });
    }

    private boolean isMetaNode(String type, Node node) {
        return node instanceof ChatMetaNode<?, ?> || (type.equals("group") && node instanceof WeightNode);
    }

    private CompletableFuture<Void> editNode(String type, String id, Node original, Node updated) {
        return withHolder(type, id, true, holder -> {
            if(updated != null && updated.hasExpired()) throw new IllegalArgumentException("Node has already expired.");
            if(updated instanceof InheritanceNode parent) {
                Group group = api.getGroupManager().getGroup(parent.getGroupName());
                if(group == null) throw new NoSuchElementException("Parent group not found.");
                if(holder instanceof Group child && (
                    group.getName().equals(child.getName())
                    || group.getInheritedGroups(QueryOptions.nonContextual()).stream()
                            .anyMatch(ancestor -> ancestor.getName().equals(child.getName()))
                )) throw new IllegalArgumentException("Circular group inheritance.");
            }

            NodeMap data = holder.data();
            replaceNode(data, original, updated);
            CompletableFuture<Void> save;
            try {
                save = (
                    holder instanceof User user
                    ? api.getUserManager().saveUser(user)
                    : api.getGroupManager().saveGroup((Group) holder)
                );
            } catch (RuntimeException e) {
                save = CompletableFuture.failedFuture(e);
            }
            return save.whenComplete((unused, error) -> {
                if(error != null) replaceNode(data, updated, original);
            });
        });
    }

    private void replaceNode(NodeMap data, Node original, Node updated) {
        // LuckPerms removal ignores the value and exact expiry. Check the submitted snapshot first.
        if(original != null && data.contains(original, NodeEqualityPredicate.EXACT) == Tristate.UNDEFINED) {
            throw new ConcurrentModificationException("Original node no longer exists.");
        }
        if(
            updated != null
            && (original == null || !original.equals(updated, NodeEqualityPredicate.IGNORE_EXPIRY_TIME_AND_VALUE))
            && data.contains(updated, NodeEqualityPredicate.IGNORE_EXPIRY_TIME_AND_VALUE) != Tristate.UNDEFINED
        ) throw new ConcurrentModificationException("Node already exists.");

        if(original != null && !data.remove(original).wasSuccessful()) {
            throw new ConcurrentModificationException("Could not remove node.");
        }
        if(updated != null && !data.add(updated).wasSuccessful()) {
            if(original != null) data.add(original);
            throw new ConcurrentModificationException("Could not add node.");
        }
    }

    public CompletableFuture<HashMap<String, Object>> checkPermission(
            String type,
            String id,
            String permission,
            Map<String, Set<String>> contexts
    ) {
        return withHolder(type, id, false, holder -> {
            QueryOptions options = holder.getQueryOptions();
            if(contexts != null) options = options.toBuilder().context(LuckPermsNode.getContexts(contexts)).build();

            Result<Tristate, Node> result = holder.getCachedData().getPermissionData(options).queryPermission(permission);
            HashMap<String, Object> obj = new HashMap<>();
            obj.put("result", result.result().name().toLowerCase(Locale.ROOT));
            obj.put("contexts", options.context().toMap());
            if(result.node() != null) obj.put("node", LuckPermsNode.serialize(result.node()));
            return CompletableFuture.completedFuture(obj);
        });
    }

    private <T> CompletableFuture<T> withHolder(
            String type,
            String id,
            boolean refresh,
            Function<PermissionHolder, CompletableFuture<T>> action
    ) {
        return switch(type) {
            case "user" -> withUser(id, refresh, action);
            case "group" -> getGroup(id, refresh).thenCompose(action);
            default -> throw new IllegalArgumentException("Invalid permission holder type.");
        };
    }

    private <T> CompletableFuture<T> withUser(
            String id,
            boolean refresh,
            Function<? super User, CompletableFuture<T>> action
    ) {
        UUID uuid = UUID.fromString(id);
        if(!uuid.toString().equalsIgnoreCase(id)) throw new IllegalArgumentException("Invalid user UUID.");

        UserManager users = api.getUserManager();
        User loaded = users.getUser(uuid);
        if(loaded != null) {
            if(refresh) return users.loadUser(uuid).thenCompose(action);
            return action.apply(loaded);
        }

        // Check before loading: LuckPerms also caches a default user for an unknown UUID.
        CompletableFuture<User> loading = users.lookupUsername(uuid).thenCompose(name -> {
            if(name != null) return users.loadUser(uuid, name);
            return users.getUniqueUsers().thenCompose(ids -> {
                if(ids.contains(uuid)) return users.loadUser(uuid);

                OPanelPlayer player = server.getPlayer(uuid.toString());
                if(player == null) throw new NoSuchElementException("User not found.");
                return users.loadUser(uuid, player.getName());
            });
        });
        return loading.thenCompose(user -> CompletableFuture.completedFuture(user)
                .thenCompose(action)
                .whenComplete((result, error) -> users.cleanupUser(user)));
    }

    // Serialize panel writes across the asynchronous load, validation and save steps.
    private synchronized CompletableFuture<Void> write(Supplier<CompletableFuture<Void>> operation) {
        CompletableFuture<Void> result = lastWrite.thenCompose(unused -> operation.get());
        lastWrite = result.handle((unused, error) -> null);
        return result;
    }
}
