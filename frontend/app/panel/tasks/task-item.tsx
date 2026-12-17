import type { ScheduledTask } from "@/lib/types";
import { FileClock, Trash } from "lucide-react";
import { Alert } from "@/components/alert";
import { FilesEditorSidebarListItem } from "@/components/ui/files-editor";
import { base64ToString, cn } from "@/lib/utils";
import { googleSansCode } from "@/lib/fonts";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { $ } from "@/lib/i18n";

export function TaskItem({
  task,
  isActive,
  disabled,
  onToggle,
  onClick,
  onDelete
}: {
  task: ScheduledTask
  isActive: boolean
  disabled: boolean
  onToggle: (enabled: boolean) => void
  onClick: () => void
  onDelete: () => void
}) {
  const name = base64ToString(task.name);

  return (
    <FilesEditorSidebarListItem
      className="hover:bg-muted border grid grid-rows-2 grid-cols-2 gap-1"
      id={task.id}
      isActive={isActive}
      onClick={onClick}>
      <div className="flex items-center gap-2">
        <FileClock />
        <span className="whitespace-nowrap overflow-hidden text-ellipsis">
          {name}
        </span>
        {task.enabled && (
          <div className="rounded-full w-1 h-1 mr-2 bg-green-600 dark:bg-emerald-500"/>
        )}
      </div>
      <div className="ml-auto -mr-1 flex" onClick={(e) => e.stopPropagation()}>
        <Alert
          title={$("tasks.delete.alert.title", name)}
          description={$("tasks.delete.alert.description")}
          onAction={onDelete}
          asChild>
          <Button
            disabled={disabled}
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
        disabled={disabled}
        checked={task.enabled}
        onClick={(e) => e.stopPropagation()}
        onCheckedChange={onToggle}/>
    </FilesEditorSidebarListItem>
  );
}
