import { useSWRConfig } from "swr";
import { toast } from "sonner";
import { SERVER_INFO_KEY } from "@/hooks/use-server-info";
import { sendPostRequest, toastError } from "@/lib/api";
import { emitter } from "@/lib/emitter";
import { $ } from "@/lib/i18n";
import { PLAYERS_KEY } from "./player-utils";

export function useSetWhitelistEnabled() {
  const { mutate } = useSWRConfig();

  return async (enabled: boolean, doToast = true) => {
    try {
      await sendPostRequest(`/api/whitelist/${enabled ? "enable" : "disable"}`);
      // The server can still report the previous state immediately after the change.
      mutate<{ whitelist: boolean }>(
        (key) => key === PLAYERS_KEY || key === SERVER_INFO_KEY,
        (current) => current && { ...current, whitelist: enabled },
        { revalidate: false }
      );
      emitter.emit("refresh-data");
      doToast && toast.success(
        enabled ? $("players.enable-whitelist.success") : $("players.disable-whitelist.success")
      );
    } catch (e: any) {
      toastError(e, enabled ? $("players.enable-whitelist.error") : $("players.disable-whitelist.error"), [
        [401, $("common.error.401")],
        [500, $("common.error.500")]
      ]);
    }
  };
}
