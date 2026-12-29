"use client";

import type { AxiosError } from "axios";
import type { CreateTaskResponse, ScheduledTask, TasksResponse } from "@/lib/types";
import useSWR from "swr";
import { useState } from "react";
import { ClockFading, Plus } from "lucide-react";
import { toast } from "sonner";
import { SubPage } from "../sub-page";
import {
  FilesEditor,
  FilesEditorContent,
  FilesEditorSidebar,
  FilesEditorSidebarList
} from "@/components/ui/files-editor";
import {
  sendDeleteRequest, 
  sendPatchRequest, 
  sendPostRequest, 
  toastError 
} from "@/lib/api";
import { TaskItem } from "./task-item";
import { cn, stringToBase64 } from "@/lib/utils";
import { TaskForm, type TaskFormValues } from "./task-form";
import { useLoadingDone } from "@/hooks/use-loading-done";
import { revalidateBeforePaint } from "@/lib/swr";
import { $ } from "@/lib/i18n";
import { Skeleton } from "@/components/ui/skeleton";

type Selection = {
  taskId: string | null
  draftKey: number
};

// Task IDs are strings and new drafts have numeric keys.
type TaskKey = string | number;
type Operation = { type: "save", data: TaskFormValues } | { type: "delete" | "toggle" };

function newDraft({ draftKey }: Selection): Selection {
  return { taskId: null, draftKey: draftKey + 1 };
}

export default function Tasks() {
  const [selection, setSelection] = useState<Selection>({ taskId: null, draftKey: 0 });
  const [pendingOperations, setPendingOperations] = useState(() => new Map<TaskKey, Operation>());

  const { data, error, isValidating, mutate } = useSWR<TasksResponse, AxiosError>("/api/tasks", {
    use: [revalidateBeforePaint],
    onError(e) {
      toastError(e, $("tasks.fetch.error"), [
        [400, $("common.error.400")],
        [401, $("common.error.401")],
        [500, $("common.error.500")]
      ]);
    }
  });
  const tasks = data?.tasks ?? (error ? [] : null);
  const readOnly = tasks === null || isValidating || (!!error && !!data);
  useLoadingDone(tasks !== null);

  const currentTask = tasks?.find((task) => task.id === selection.taskId);
  const currentOperation = pendingOperations.get(selection.taskId ?? selection.draftKey);

  const runOperation = async (key: TaskKey, operation: Operation, action: () => Promise<void>) => {
    if(readOnly || pendingOperations.has(key)) return;

    setPendingOperations((current) => new Map(current).set(key, operation));
    try {
      await action();
    } finally {
      setPendingOperations((current) => {
        const next = new Map(current);
        next.delete(key);
        return next;
      });
    }
  };

  const updateTasks = (update: (tasks: ScheduledTask[]) => ScheduledTask[]) => {
    mutate((current) => ({
      ...current,
      tasks: update(current?.tasks ?? [])
    }), { revalidate: false });
  };

  const createTask = (data: TaskFormValues) => runOperation(selection.draftKey, { type: "save", data }, async () => {
    try {
      const definition = { ...data, name: stringToBase64(data.name) };
      const { taskId } = await sendPostRequest<CreateTaskResponse>("/api/tasks", definition);
      updateTasks((tasks) => (
        tasks.some((task) => task.id === taskId)
        ? tasks
        : [...tasks, { ...definition, id: taskId, enabled: true }]
      ));
      setSelection((current) => (
        current.taskId === null && current.draftKey === selection.draftKey ? newDraft(current) : current
      ));
      toast.success($("tasks.create.success"));
    } catch (e: any) {
      toastError(e, $("tasks.create.error"), [
        [400, $("tasks.error.400")],
        [401, $("common.error.401")],
        [500, $("common.error.500")]
      ]);
    }
  });

  const editTask = (id: string, data: TaskFormValues) => runOperation(id, { type: "save", data }, async () => {
    try {
      const definition = { ...data, name: stringToBase64(data.name) };
      await sendPostRequest(`/api/tasks/${id}`, data);
      updateTasks((tasks) => tasks.map((task) => task.id === id ? { ...task, ...definition } : task));
      toast.success($("tasks.edit.success"));
    } catch (e: any) {
      toastError(e, $("tasks.edit.error"), [
        [400, $("tasks.error.400")],
        [401, $("common.error.401")],
        [404, $("tasks.error.404")],
        [500, $("common.error.500")]
      ]);
    }
  });

  const deleteTask = (id: string) => runOperation(id, { type: "delete" }, async () => {
    try {
      await sendDeleteRequest(`/api/tasks/${id}`);
      updateTasks((tasks) => tasks.filter((task) => task.id !== id));
      setSelection((current) => current.taskId === id ? newDraft(current) : current);
    } catch (e: any) {
      toastError(e, $("tasks.delete.error"), [
        [400, $("common.error.400")],
        [401, $("common.error.401")],
        [404, $("tasks.error.404")],
        [500, $("common.error.500")]
      ]);
    }
  });

  const toggleTask = (id: string, enabled: boolean) => runOperation(id, { type: "toggle" }, async () => {
    try {
      await sendPatchRequest(`/api/tasks/${id}?enabled=${enabled ? "1" : "0"}`);
      updateTasks((tasks) => tasks.map((task) => task.id === id ? { ...task, enabled } : task));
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
  });

  return (
    <SubPage
      title={$("tasks.title")}
      description={$("tasks.description")}
      category={$("sidebar.config")}
      icon={<ClockFading />}
      pageClassName="min-h-0"
      className="flex-1 min-h-0">
      <FilesEditor className="min-lg:*:flex-1">
        <FilesEditorSidebar className="h-full min-h-0 block overflow-y-auto o-scrollbar">
          <FilesEditorSidebarList className="h-fit grid grid-cols-2 max-sm:grid-cols-1 gap-2 *:h-20 *:rounded-sm">
            {
              tasks === null
              ? (
                <>
                  <Skeleton />
                  <Skeleton />
                  <Skeleton />
                  <Skeleton />
                  <Skeleton />
                  <Skeleton />
                </>
              )
              : (
                <>
                  {tasks.map((task) => (
                    <TaskItem
                      task={task}
                      isActive={selection.taskId === task.id}
                      disabled={readOnly || pendingOperations.has(task.id)}
                      onToggle={(enabled) => toggleTask(task.id, enabled)}
                      onClick={() => {
                        if(pendingOperations.get(task.id)?.type !== "delete") {
                          setSelection((current) => ({ ...current, taskId: task.id }));
                        }
                      }}
                      onDelete={() => deleteTask(task.id)}
                      key={task.id}/>
                  ))}
                  <button
                    type="button"
                    className={cn(
                      "flex border justify-center items-center gap-2 hover:bg-muted text-sm transition-colors duration-75 cursor-pointer",
                      !currentTask && "bg-muted"
                    )}
                    onClick={() => setSelection(newDraft)}>
                    <Plus size={18}/>
                    {$("tasks.create")}
                  </button>
                </>
              )
            }
          </FilesEditorSidebarList>
        </FilesEditorSidebar>
        <FilesEditorContent className="min-lg:max-w-[50%]">
          <TaskForm
            task={currentTask}
            draftKey={selection.draftKey}
            pendingSave={currentOperation?.type === "save" ? currentOperation.data : undefined}
            disabled={readOnly || !!currentOperation}
            onSave={(data) => currentTask ? editTask(currentTask.id, data) : createTask(data)}/>
        </FilesEditorContent>
      </FilesEditor>
    </SubPage>
  );
}
