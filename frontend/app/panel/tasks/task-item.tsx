import type { ScheduledTask } from "@/lib/types";
import { useEffect, useState } from "react";
import { FileClock, Trash } from "lucide-react";
import { Alert } from "@/components/alert";
import { FilesEditorSidebarListItem } from "@/components/ui/files-editor";
import { base64ToString, cn } from "@/lib/utils";
import { googleSansCode } from "@/lib/fonts";
import { Button } from "@/components/ui/button";
import { sendDeleteRequest, sendPatchRequest, toastError } from "@/lib/api";
import { Switch } from "@/components/ui/switch";
import { $ } from "@/lib/i18n";

export function TaskItem({
  task,
  isActive,
  onClick,
  onDelete
}: {
  task: ScheduledTask
  isActive: boolean
  onClick?: () => void
  onDelete?: () => void
}) {
  const [enabled, setEnabled] = useState(task.enabled);
  const name = base64ToString(task.name);

  useEffect(() => {
    setEnabled(task.enabled);
  }, [task]);

  const handleDelete = async () => {
    try {
      await sendDeleteRequest(`/api/tasks/${task.id}`);
      onDelete && onDelete();
    } catch (e: any) {
      toastError(e, $("tasks.delete.error"), [
        [400, $("common.error.400")],
        [401, $("common.error.401")],
        [404, $("tasks.error.404")],
        [500, $("common.error.500")]
      ]);
    }
  };

  const handleToggle = async (enabled: boolean) => {
    try {
      await sendPatchRequest(`/api/tasks/${task.id}?enabled=${enabled ? "1" : "0"}`);
      setEnabled(enabled);
    } catch (e: any) {
      const error = e.response?.data?.error;
      const detail = typeof error === "string" ? error.trim() : "";

      toastError(e, enabled ? $("tasks.toggle.enable.error") : $("tasks.toggle.disable.error"), [
        [400, detail || $("common.error.400")],
        [401, $("common.error.401")],
        [404, $("tasks.error.404")],
        [500, $("common.error.500")]
      ]);
    }
  };

  return (
    <FilesEditorSidebarListItem
      className="hover:bg-muted border grid grid-rows-2 grid-cols-2 gap-1"
      id={task.id}
      isActive={isActive}
      onClick={() => onClick && onClick()}>
      <div className="flex items-center gap-2">
        <FileClock />
        <span className="whitespace-nowrap overflow-hidden text-ellipsis">
          {name}
        </span>
        {enabled && (
          <div className="rounded-full w-1 h-1 mr-2 bg-green-600 dark:bg-emerald-500"/>
        )}
      </div>
      <div className="ml-auto -mr-1 flex" onClick={(e) => e.stopPropagation()}>
        <Alert
          title={$("tasks.delete.alert.title", name)}
          description={$("tasks.delete.alert.description")}
          onAction={handleDelete}
          asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            className="cursor-pointer"
            title={$("tasks.delete")}>
            <Trash />
          </Button>
        </Alert>
      </div>
      <span className={cn("align-bottom text-xs text-muted-foreground whitespace-nowrap overflow-hidden text-ellipsis", googleSansCode.className)}>
        {task.cron}
      </span>
      <Switch
        className="ml-auto"
        checked={enabled}
        onClick={(e) => e.stopPropagation()}
        onCheckedChange={handleToggle}/>
    </FilesEditorSidebarListItem>
  );
}
