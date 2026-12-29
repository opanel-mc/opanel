import { apiUrl, sendDeleteRequest, sendPostRequest, toastError } from "@/lib/api";
import { $ } from "@/lib/i18n";

export const EXTENSION_PAGES_KEY = "/api/extension-res";

export function downloadExtension(fileName: string) {
  window.open(`${apiUrl}/api/extensions/${encodeURIComponent(fileName)}`, "_blank");
}

export async function toggleExtension(fileName: string, enabled: boolean) {
  try {
    await sendPostRequest(`/api/extensions/${encodeURIComponent(fileName)}?enabled=${enabled ? "1" : "0"}`);
    return true;
  } catch (e: any) {
    toastError(
      e,
      (
        enabled
        ? $("extensions.action.toggle.enable.error", fileName)
        : $("extensions.action.toggle.disable.error", fileName)
      ),
      [
        [400, $("common.error.400")],
        [401, $("common.error.401")],
        [403, $("extensions.action.error.403")],
        [404, $("extensions.action.toggle.error.404", fileName)],
        [500, $("common.error.500")]
      ]
    );
    return false;
  }
}

export async function deleteExtension(fileName: string) {
  try {
    await sendDeleteRequest(`/api/extensions/${encodeURIComponent(fileName)}`);
    return true;
  } catch (e: any) {
    toastError(e, $("extensions.action.delete.error", fileName), [
      [400, $("common.error.400")],
      [401, $("common.error.401")],
      [403, $("extensions.action.error.403")],
      [404, $("extensions.action.delete.error.404", fileName)],
      [500, $("common.error.500")]
    ]);
    return false;
  }
}
