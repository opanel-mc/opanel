import type { AxiosError } from "axios";
import type { APIResponse, SavesResponse } from "@/lib/types";
import useSWR from "swr";
import { toastError } from "@/lib/api";
import { $ } from "@/lib/i18n";

export const SAVES_KEY = "/api/saves";

export function useSaves() {
  return useSWR<APIResponse<SavesResponse>, AxiosError>(SAVES_KEY, {
    onError(e) {
      toastError(e, $("saves.fetch.error"), [
        [400, $("common.error.400")],
        [401, $("common.error.401")]
      ]);
    }
  });
}
