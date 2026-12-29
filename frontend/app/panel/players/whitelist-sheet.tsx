import type { AxiosError } from "axios";
import type { APIResponse, WhitelistResponse } from "@/lib/types";
import useSWR from "swr";
import dynamic from "next/dynamic";
import { useState, type PropsWithChildren } from "react";
import { useTheme } from "next-themes";
import { toast } from "sonner";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { sendPostRequest, toastError } from "@/lib/api";
import { WHITELIST_KEY } from "./player-utils";
import { useSetWhitelistEnabled } from "./use-set-whitelist-enabled";
import { emitter } from "@/lib/emitter";
import { monacoSettingsOptions } from "@/lib/settings";
import { revalidateBeforePaint } from "@/lib/swr";
import { $ } from "@/lib/i18n";
import { Text } from "@/components/i18n-text";

const MonacoEditor = dynamic(() => import("@/components/monaco-editor"), { ssr: false });

export function WhitelistSheet({
  children,
  asChild
}: PropsWithChildren & {
  asChild?: boolean
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<string>();
  const [isSaving, setIsSaving] = useState(false);
  const { theme } = useTheme();
  const setWhitelistEnabled = useSetWhitelistEnabled();
  const { data, error, isValidating, mutate } = useSWR<APIResponse<WhitelistResponse>, AxiosError>(open ? WHITELIST_KEY : null, {
    use: [revalidateBeforePaint],
    onError(e) {
      toastError(e, $("players.edit-whitelist.fetch.error"), [
        [401, $("common.error.401")],
        [500, $("common.error.500")]
      ]);
    }
  });
  const value = draft ?? (data && JSON.stringify(data.whitelist, undefined, 2));
  const readOnly = isValidating || isSaving || !!error;

  const handleOpenChange = (open: boolean) => {
    setOpen(open);
    if(!open) setDraft(undefined);
  };

  const saveServerWhitelist = async () => {
    if(!value || readOnly) return;
    setIsSaving(true);
    try {
      await sendPostRequest("/api/whitelist/write", JSON.parse(value));
      mutate(undefined, { revalidate: false });
      handleOpenChange(false);
      emitter.emit("refresh-data");
      toast.success($("players.edit-whitelist.save.success"));
    } catch (e: any) {
      toastError(e, $("players.edit-whitelist.save.error"), [
        [401, $("common.error.401")],
        [500, $("common.error.500")]
      ]);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={(open) => !isSaving && handleOpenChange(open)}>
      <SheetTrigger asChild={asChild}>{children}</SheetTrigger>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>{$("players.edit-whitelist.title")}</SheetTitle>
          <SheetDescription>
            <Text
              id="players.edit-whitelist.description"
              args={[
                <code key={0}>whitelist.json</code>
              ]}/>
          </SheetDescription>
        </SheetHeader>
        <div className="h-full flex flex-col">
          {value !== undefined && (
            <MonacoEditor
              defaultLanguage="json"
              value={value}
              theme={theme === "dark" ? "opanel-theme-dark" : "opanel-theme"}
              options={{
                readOnly,
                minimap: { enabled: false },
                automaticLayout: true,
                tabSize: 2,
                ...monacoSettingsOptions
              }}
              onChange={(newValue) => setDraft(newValue ?? "")}/>
          )}
        </div>
        <SheetFooter>
          <Button
            variant="destructive"
            className="cursor-pointer"
            disabled={isSaving}
            onClick={() => setWhitelistEnabled(false)}>
            {$("players.disable-whitelist")}
          </Button>
          <Button
            className="cursor-pointer"
            disabled={!value || readOnly}
            onClick={saveServerWhitelist}>
            {$("dialog.save")}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
