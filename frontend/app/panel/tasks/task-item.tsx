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
      className="grid border grid-cols-2 grid-rows-2 gap-1 hover:bg-muted"
      id={task.id}
      isActive={isActive}
      onClick={onClick}>
      <div className="flex items-center gap-2">
        <FileClock />
        <span className="overflow-hidden text-ellipsis whitespace-nowrap">
          {name}
        </span>
        {task.enabled && (
          <div className="w-1 h-1 mr-2 rounded-full bg-green-600 dark:bg-emerald-500"/>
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
      <span className={cn("overflow-hidden text-xs text-muted-foreground text-ellipsis align-bottom whitespace-nowrap", googleSansCode.className)}>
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
