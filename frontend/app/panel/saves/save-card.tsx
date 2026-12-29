import type { DownloadSaveResponse, Save } from "@/lib/types";
import { useSWRConfig } from "swr";
import { format } from "date-format-parse";
import { Download, FolderPen, Package, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { base64ToString, cn, formatDataSize, gameModeToString } from "@/lib/utils";
import { MinecraftText } from "@/components/mc-text";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Button } from "@/components/ui/button";
import {
  apiUrl, 
  sendDeleteRequest, 
  sendGetRequest, 
  sendPostRequest, 
  toastError 
} from "@/lib/api";
import { Alert } from "@/components/alert";
import { SaveSheet } from "./save-sheet";
import { googleSansCode } from "@/lib/fonts";
import { $ } from "@/lib/i18n";
import { SAVES_KEY } from "@/hooks/use-saves";
import { DatapacksDialog } from "./datapacks-dialog";
import { toastRestartAlert } from "@/components/restart-alert";

export function SaveCard({
  save,
  readOnly,
  className
}: {
  save: Save
  readOnly: boolean
  className?: string
}) {
  const { mutate } = useSWRConfig();
  const {
    name,
    displayName,
    path,
    size,
    isPrimaryWorld,
    isSelected,
    defaultGameMode
  } = save;

  const handleDownload = async () => {
    const res = await sendGetRequest<DownloadSaveResponse>(`/api/saves/${name}`);
    const archiveName = `${name}_${format(new Date(), "YYYY-MM-DD_HH-mm-ss")}.zip`;
    window.location.href = `${apiUrl}/file/${res.download}/${archiveName}`;
  };

  const handleDelete = async () => {
    try {
      await sendDeleteRequest(`/api/saves/${name}`);
      mutate(SAVES_KEY);
    } catch (e: any) {
      toast.error($("saves.list.item.delete.error", name), { description: e.message });
    }
  };

  const handleSetCurrent = async () => {
    if(isSelected) return;
    try {
      await sendPostRequest(`/api/control/world?save=${name}`);
      mutate(SAVES_KEY);
      toastRestartAlert();
    } catch (e: any) {
      toastError(e, $("saves.list.item.switch.error"), [
        [400, $("common.error.400")],
        [401, $("common.error.401")],
        [404, $("saves.list.item.switch.error.404")],
        [500, $("common.error.500")]
      ]);
    }
  };

  return (
    <Card
      className={cn(
        "min-h-fit p-3 rounded-md flex flex-col justify-between dark:bg-transparent hover:bg-muted cursor-pointer",
        isSelected && "bg-green-50 hover:bg-background border-green-600 dark:bg-green-950 dark:border-green-900",
        className
      )}
      onClick={() => handleSetCurrent()}>
      <Tooltip>
        <TooltipTrigger asChild>
          <div className="w-full px-1 flex flex-col gap-1 overflow-hidden">
            <MinecraftText className="wrap-anywhere">{base64ToString(displayName)}</MinecraftText>
            <span className="w-full overflow-hidden text-sm text-muted-foreground text-ellipsis whitespace-nowrap">{name}</span>
          </div>
        </TooltipTrigger>
        <TooltipContent>{path}</TooltipContent>
      </Tooltip>
      <div className="flex justify-between items-center">
        <div className="pl-1 flex flex-wrap items-center gap-3">
          <span className="text-sm">{gameModeToString(defaultGameMode)}</span>
          {isPrimaryWorld && (
            <Badge variant="outline" className="h-fit border-emerald-700 dark:border-green-900">
              <div className="w-2 h-2 rounded-full bg-green-600"/>
              {$("saves.list.item.current")}
            </Badge>
          )}
          <span className={cn("mr-2 text-xs text-muted-foreground", googleSansCode.className)}>{formatDataSize(size)}</span>
        </div>
        <div className="flex self-end [&_button]:cursor-pointer" onClick={(e) => e.stopPropagation()}>
          {
            isSelected
            ? (
              <Alert
                title={$("saves.list.item.download.alert.title", name)}
                description={$("saves.list.item.download.alert.description")}
                onAction={() => toast.promise(handleDownload(), {
                  loading: $("saves.list.item.download.loading"),
                  error: $("saves.list.item.download.error", name)
                })}
                asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  title={$("saves.list.item.download")}>
                  <Download />
                </Button>
              </Alert>
            )
            : (
              <Button
                variant="ghost"
                size="icon"
                title={$("saves.list.item.download")}
                onClick={() => toast.promise(handleDownload(), {
                  loading: $("saves.list.item.download.loading"),
                  error: $("saves.list.item.download.error", name)
                })}>
                <Download />
              </Button>
            )
          }
          <SaveSheet save={save} readOnly={readOnly} asChild>
            <Button
              variant="ghost"
              size="icon"
              disabled={readOnly}
              title={$("saves.list.item.edit")}>
              <FolderPen />
            </Button>
          </SaveSheet>
          <DatapacksDialog
            saveName={save.name}
            datapacks={save.datapacks}
            asChild>
            <Button
              variant="ghost"
              size="icon"
              title={$("saves.list.item.datapacks")}>
              <Package />
            </Button>
          </DatapacksDialog>
          <Alert
            title={$("saves.list.item.delete.alert.title", name)}
            description={$("saves.list.item.delete.alert.description")}
            onAction={() => handleDelete()}
            asChild>
            <Button
              variant="ghost"
              size="icon"
              disabled={isPrimaryWorld || isSelected || save.isLoaded}
              title={$("saves.list.item.delete")}>
              <Trash2 />
            </Button>
          </Alert>
        </div>
      </div>
    </Card>
  );
}
