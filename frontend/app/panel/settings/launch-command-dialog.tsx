import type { AxiosError } from "axios";
import type { APIResponse } from "@/lib/types";
import useSWR from "swr";
import dynamic from "next/dynamic";
import { useEffect, useState, type PropsWithChildren } from "react";
import { useTheme } from "next-themes";
import { toast } from "sonner";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { sendPostRequest, toastError } from "@/lib/api";
import { monacoSettingsOptions } from "@/lib/settings";
import { revalidateBeforePaint } from "@/lib/swr";
import { $ } from "@/lib/i18n";

const MonacoEditor = dynamic(() => import("@/components/monaco-editor"), { ssr: false });

export function LaunchCommandDialog({
  children,
  asChild,
  open,
  onOpenChange
}: PropsWithChildren & {
  asChild?: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { theme } = useTheme();
  const [draft, setDraft] = useState<string>();
  const { data, error, isValidating, mutate } = useSWR<APIResponse<{ launchCommand: string | null }>, AxiosError>(
    open ? "/api/control/launch-command" : null,
    {
      use: [revalidateBeforePaint],
      onError(e) {
        toastError(e, $("settings.server.launch-command.fetch.error"), [
          [401, $("common.error.401")],
          [500, $("common.error.500")]
        ]);
      }
    }
  );
  const original = data?.launchCommand ?? "";
  const launchCommand = draft ?? original;
  const readOnly = !data || isValidating || !!error;
  const canSave = !readOnly && launchCommand !== original;

  const handleSave = async () => {
    if(!canSave) return;
    
    try {
      await sendPostRequest("/api/control/launch-command", launchCommand);
      mutate((current) => current && { ...current, launchCommand }, { revalidate: false });
      toast.success($("settings.server.launch-command.save.success"));
      onOpenChange(false);
    } catch (e: any) {
      toastError(e, $("settings.server.launch-command.save.error"), [
        [400, $("common.error.400")],
        [401, $("common.error.401")],
        [500, $("common.error.500")]
      ]);
    }
  };

  useEffect(() => {
    if(!open) setDraft(undefined);
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild={asChild}>{children}</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{$("settings.server.launch-command")}</DialogTitle>
          <DialogDescription>
            {$("settings.server.launch-command.description")}
          </DialogDescription>
        </DialogHeader>
        <div className="h-72 border rounded-md overflow-hidden">
          <MonacoEditor
            defaultLanguage="txt"
            value={launchCommand}
            theme={theme === "dark" ? "opanel-theme-dark" : "opanel-theme"}
            options={{
              readOnly,
              minimap: { enabled: false },
              automaticLayout: true,
              tabSize: 2,
              ...monacoSettingsOptions
            }}
            onChange={(value, e) => {
              if(!e?.isFlush) setDraft(value ?? "");
            }}/>
        </div>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">{$("dialog.cancel")}</Button>
          </DialogClose>
          <Button
            disabled={!canSave}
            onClick={() => handleSave()}>
            {$("dialog.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
