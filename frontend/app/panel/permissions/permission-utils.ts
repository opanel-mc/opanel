import type { LuckPermsNode } from "@/lib/types";
import { format, parse } from "date-format-parse";
import { toast } from "sonner";
import { sendDeleteRequest, sendPatchRequest, sendPostRequest, toastError } from "@/lib/api";
import { emitter } from "@/lib/emitter";
import { $ } from "@/lib/i18n";

type NodeData = Pick<LuckPermsNode, "key" | "value" | "contexts" | "expiry">;

const EXPIRY_MINUTE_FORMAT = "YYYY-MM-DDTHH:mm";
export const EXPIRY_SECOND_FORMAT = "YYYY-MM-DDTHH:mm:ss";

export function getNodeRowId({
  type, 
  key, 
  value, 
  contexts, 
  expiry, 
  source 
}: LuckPermsNode) {
  // Contexts are unordered. Only a change to the rule should close its dialogs.
  const entries = Object.keys(contexts).sort().map((name) => [name, [...contexts[name]].sort()]);
  return JSON.stringify([type, key, value, entries, expiry, source]);
}

export function getExpiry(value: string, originalExpiry?: number) {
  if(!value) return undefined;

  const hasSeconds = value.length === EXPIRY_SECOND_FORMAT.length;
  const pattern = hasSeconds ? EXPIRY_SECOND_FORMAT : EXPIRY_MINUTE_FORMAT;
  const initialExpiry = originalExpiry ? new Date(originalExpiry * 1000) : undefined;
  // A local time can occur twice when daylight saving time ends.
  if(
    initialExpiry
    && (hasSeconds || initialExpiry.getSeconds() === 0)
    && format(initialExpiry, pattern) === value
  ) return originalExpiry;

  return Math.floor(parse(value, pattern).getTime() / 1000);
}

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
