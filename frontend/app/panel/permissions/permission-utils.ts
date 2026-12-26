import type { LuckPermsNode } from "@/lib/types";
import { toast } from "sonner";
import { sendDeleteRequest, sendPatchRequest, sendPostRequest, toastError } from "@/lib/api";
import { emitter } from "@/lib/emitter";
import { $ } from "@/lib/i18n";

type NodeData = Pick<LuckPermsNode, "key" | "value" | "contexts" | "expiry">;

function getNodeData({ key, value, contexts, expiry }: LuckPermsNode): NodeData {
  return { key, value, contexts, expiry };
}

export async function createGroup(name: string) {
  try {
    await sendPostRequest("/api/luckperms/groups", { name });
    toast.success($("permissions.groups.created", name));
    emitter.emit("refresh-data");
    return true;
  } catch (e: any) {
    toastError(e, $("permissions.write.error"), [
      [400, $("common.error.400")],
      [401, $("common.error.401")],
      [404, $("permissions.error.404")],
      [409, $("permissions.groups.exists")],
      [500, $("common.error.500")],
      [503, $("permissions.error.503")]
    ]);
    return false;
  }
}

export async function deleteGroup(name: string) {
  try {
    await sendDeleteRequest(`/api/luckperms/groups/${encodeURIComponent(name)}`);
    toast.success($("permissions.groups.deleted", name));
    emitter.emit("refresh-data");
    return true;
  } catch (e: any) {
    toastError(e, $("permissions.write.error"), [
      [400, $("common.error.400")],
      [401, $("common.error.401")],
      [404, $("permissions.error.404")],
      [409, $("permissions.groups.in-use")],
      [500, $("common.error.500")],
      [503, $("permissions.error.503")]
    ]);
    return false;
  }
}

export async function addPermission(groupName: string, node: NodeData) {
  try {
    await sendPostRequest("/api/luckperms/permissions", {
      type: "group",
      id: groupName,
      permission: node.key,
      value: node.value,
      contexts: node.contexts,
      expiry: node.expiry
    });
    toast.success($("permissions.nodes.saved"));
    emitter.emit("refresh-data");
    return true;
  } catch (e: any) {
    toastError(e, $("permissions.write.error"), [
      [400, $("common.error.400")],
      [401, $("common.error.401")],
      [404, $("permissions.error.404")],
      [409, $("permissions.error.409")],
      [500, $("common.error.500")],
      [503, $("permissions.error.503")]
    ]);
    return false;
  }
}

export async function editPermission(groupName: string, previous: LuckPermsNode, node: NodeData) {
  try {
    await sendPatchRequest("/api/luckperms/permissions", {
      type: "group",
      id: groupName,
      permission: node.key,
      value: node.value,
      contexts: node.contexts,
      expiry: node.expiry,
      previous: getNodeData(previous)
    });
    toast.success($("permissions.nodes.saved"));
    emitter.emit("refresh-data");
    return true;
  } catch (e: any) {
    toastError(e, $("permissions.write.error"), [
      [400, $("common.error.400")],
      [401, $("common.error.401")],
      [404, $("permissions.error.404")],
      [409, $("permissions.error.409")],
      [500, $("common.error.500")],
      [503, $("permissions.error.503")]
    ]);
    return false;
  }
}

export async function removePermission(groupName: string, node: LuckPermsNode) {
  try {
    await sendDeleteRequest("/api/luckperms/permissions", {
      type: "group",
      id: groupName,
      permission: node.key,
      value: node.value,
      contexts: node.contexts,
      expiry: node.expiry
    });
    toast.success($("permissions.nodes.removed"));
    emitter.emit("refresh-data");
  } catch (e: any) {
    toastError(e, $("permissions.write.error"), [
      [400, $("common.error.400")],
      [401, $("common.error.401")],
      [404, $("permissions.error.404")],
      [409, $("permissions.error.409")],
      [500, $("common.error.500")],
      [503, $("permissions.error.503")]
    ]);
  }
}

export async function addParent(groupName: string, parent: string, contexts: NodeData["contexts"], expiry?: number) {
  try {
    await sendPostRequest("/api/luckperms/inheritance", {
      type: "group",
      id: groupName,
      group: parent,
      contexts,
      expiry
    });
    toast.success($("permissions.nodes.saved"));
    emitter.emit("refresh-data");
    return true;
  } catch (e: any) {
    toastError(e, $("permissions.write.error"), [
      [400, $("common.error.400")],
      [401, $("common.error.401")],
      [404, $("permissions.error.404")],
      [409, $("permissions.error.409")],
      [500, $("common.error.500")],
      [503, $("permissions.error.503")]
    ]);
    return false;
  }
}

export async function removeParent(groupName: string, node: LuckPermsNode) {
  try {
    await sendDeleteRequest("/api/luckperms/inheritance", {
      type: "group",
      id: groupName,
      group: node.group,
      contexts: node.contexts,
      expiry: node.expiry
    });
    toast.success($("permissions.nodes.removed"));
    emitter.emit("refresh-data");
  } catch (e: any) {
    toastError(e, $("permissions.write.error"), [
      [400, $("common.error.400")],
      [401, $("common.error.401")],
      [404, $("permissions.error.404")],
      [409, $("permissions.error.409")],
      [500, $("common.error.500")],
      [503, $("permissions.error.503")]
    ]);
  }
}

export async function editMeta(groupName: string, previous?: LuckPermsNode, node?: NodeData) {
  try {
    await sendPatchRequest("/api/luckperms/meta", {
      type: "group",
      id: groupName,
      previous: previous && getNodeData(previous),
      node
    });
    toast.success(node ? $("permissions.nodes.saved") : $("permissions.nodes.removed"));
    emitter.emit("refresh-data");
    return true;
  } catch (e: any) {
    toastError(e, $("permissions.write.error"), [
      [400, $("common.error.400")],
      [401, $("common.error.401")],
      [404, $("permissions.error.404")],
      [409, $("permissions.error.409")],
      [500, $("common.error.500")],
      [503, $("permissions.error.503")]
    ]);
    return false;
  }
}
