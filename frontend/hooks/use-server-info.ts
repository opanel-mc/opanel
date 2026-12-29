import type { AxiosError } from "axios";
import type { APIResponse, InfoResponse } from "@/lib/types";
import useSWR from "swr";
import { toastError } from "@/lib/api";
import { $ } from "@/lib/i18n";

export const SERVER_INFO_KEY = "/api/info";

export function useServerInfo() {
  return useSWR<APIResponse<InfoResponse>, AxiosError>(SERVER_INFO_KEY, {
    onError(e) {
      toastError(e, $("dashboard.error"), [
        [401, $("common.error.401")],
        [500, $("common.error.500")]
      ]);
    }
  });
}
