import type { AxiosError } from "axios";
import type { ServerPropertiesResponse } from "@/lib/types";
import useSWR from "swr";
import { sendGetRequest, toastError } from "@/lib/api";
import { $ } from "@/lib/i18n";
import { base64ToString } from "@/lib/utils";

export function useServerProperties(errorMessage: string) {
  return useSWR<string, AxiosError>("/api/control/properties", async (route: string) => {
    const data = await sendGetRequest<ServerPropertiesResponse>(route);
    return base64ToString(data.properties);
  }, {
    // Fetch on every open, including a quick reopen after an external edit.
    revalidateOnMount: false,
    onError(e) {
      toastError(e, errorMessage, [
        [401, $("common.error.401")],
        [500, $("common.error.500")]
      ]);
    }
  });
}
