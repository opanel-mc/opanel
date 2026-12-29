import type { AxiosError } from "axios";
import type { APIResponse, LuckPermsGroupsResponse } from "@/lib/types";
import useSWR from "swr";
import { toastError } from "@/lib/api";
import { revalidateBeforePaint } from "@/lib/swr";
import { $ } from "@/lib/i18n";

export const GROUPS_KEY = "/api/luckperms/groups";
export const USER_GROUPS_KEY = "/api/luckperms/users?groupsOnly=1";

export function isGroupKey(key: unknown) {
  return typeof key === "string" && (key === GROUPS_KEY || key.startsWith(GROUPS_KEY + "/"));
}

export function onGroupError(e: AxiosError) {
  toastError(e, $("permissions.fetch.error"), [
    [400, $("common.error.400")],
    [401, $("common.error.401")],
    [500, $("common.error.500")],
    [503, $("permissions.error.503")]
  ]);
}

export function usePermissionGroups(enabled = true) {
  return useSWR<APIResponse<LuckPermsGroupsResponse>, AxiosError>(enabled ? GROUPS_KEY : null, {
    use: [revalidateBeforePaint],
    onError: onGroupError
  });
}
