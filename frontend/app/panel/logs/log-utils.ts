import { toast } from "sonner";
import { apiUrl, sendDeleteRequest, sendPostRequest, toastError } from "@/lib/api";
import { $ } from "@/lib/i18n";

type LogType = "gzip" | "log";

interface LogData {
  name: string
  type: LogType
}

interface MclogsUploadResponse {
  id: string
}

export const LOGS_KEY = "/api/logs";
export const LOG_ARCHIVE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})-(\d+)\.log\.gz$/;

export function sortLogs(logs: string[]): LogData[] {
  return logs
    .map((name) => ({
      name,
      type: (name.endsWith(".log.gz") ? "gzip" : "log") as LogType
    }))
    .sort((a, b) => {
      const orderA = (
        a.name === "latest.log"
        ? 0
        : a.name === "debug.log"
        ? 1
        : 2
      );
      const orderB = (
        b.name === "latest.log"
        ? 0
        : b.name === "debug.log"
        ? 1
        : 2
      );
      if(orderA !== orderB) return orderA - orderB;
      if(orderA < 2) return 0;

      const archiveA = LOG_ARCHIVE_PATTERN.exec(a.name);
      const archiveB = LOG_ARCHIVE_PATTERN.exec(b.name);
      if(archiveA && archiveB) {
        const dateA = Number(`${archiveA[1]}${archiveA[2]}${archiveA[3]}`);
        const dateB = Number(`${archiveB[1]}${archiveB[2]}${archiveB[3]}`);
        if(dateA !== dateB) return dateB - dateA;
        return Number(archiveB[4]) - Number(archiveA[4]);
      }
      if(archiveA) return -1;
      if(archiveB) return 1;
      return a.name.localeCompare(b.name);
    });
}

export async function uploadLogToMclogs(name: string) {
  const mclogsWindow = window.open("", "_blank");
  if(mclogsWindow) mclogsWindow.opener = null;

  try {
    const { id } = await sendPostRequest<MclogsUploadResponse>(`/api/logs/${name}/upload-mclogs`);
    const url = `https://mclo.gs/${id}`;

    if(mclogsWindow) {
      mclogsWindow.location.href = url;
    } else if(!window.open(url, "_blank")) {
      toast.info(url, {
        action: {
          label: $("logs.action.upload.open"),
          onClick: () => {
            window.location.href = url;
          }
        }
      });
    }
  } catch (e: any) {
    mclogsWindow?.close();
    toastError(e, $("logs.action.upload.error"), [
      [400, $("common.error.400")],
      [401, $("common.error.401")],
      [404, $("logs.action.upload.error.404")],
      [500, $("common.error.500")],
      [502, $("logs.action.upload.error.502")]
    ]);
  }
}

export async function downloadLog(name: string) {
  window.open(`${apiUrl}/api/logs/${name}/download`, "_blank");
}

export async function deleteLog(name: string) {
  try {
    await sendDeleteRequest(`${LOGS_KEY}/${name}`);
    toast.success($("logs.action.delete.success"));
    return "deleted";
  } catch (e: any) {
    toastError(e, $("logs.action.delete.error"), [
      [400, $("common.error.400")],
      [401, $("common.error.401")],
      [403, $("logs.action.delete.error.403")],
      [404, $("logs.action.delete.error.404")]
    ]);
    return e.status === 404 ? "missing" : "failed";
  }
}
