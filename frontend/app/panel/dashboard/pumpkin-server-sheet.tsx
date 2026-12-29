import dynamic from "next/dynamic";
import { useState, type PropsWithChildren } from "react";
import { useTheme } from "next-themes";
import { toast } from "sonner";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { sendPostRequest, toastError } from "@/lib/api";
import { stringToBase64 } from "@/lib/utils";
import { monacoSettingsOptions } from "@/lib/settings";
import { $ } from "@/lib/i18n";
import { Text } from "@/components/i18n-text";
import { useRestartAlert } from "@/hooks/use-restart-alert";
import { useServerProperties } from "./use-server-properties";

const MonacoEditor = dynamic(() => import("@/components/monaco-editor"), { ssr: false });

export function PumpkinServerSheet({
  children,
  asChild
}: PropsWithChildren & {
  asChild?: boolean
}) {
  const { theme } = useTheme();
  const { restartAlert, openRestartAlert } = useRestartAlert();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<string>();
  const [isSaving, setSaving] = useState(false);
  const { data, error, isValidating, mutate } = useServerProperties($("dashboard.pumpkin-server.fetch.error"));
  const readOnly = data === undefined || !!error || isValidating;
  const configuration = draft ?? data ?? "";

  const saveConfiguration = async () => {
    setSaving(true);
    try {
      await sendPostRequest("/api/control/properties", stringToBase64(configuration));
      toast.success($("dashboard.pumpkin-server.save.success"));
      mutate(configuration, { revalidate: false });
      setOpen(false);
      openRestartAlert();
    } catch (e: any) {
      toastError(e, $("dashboard.pumpkin-server.save.error"), [
        [400, $("common.error.400")],
        [401, $("common.error.401")],
        [500, $("common.error.500")]
      ]);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Sheet
        open={open}
        onOpenChange={(nextOpen) => {
          setOpen(nextOpen);
          if(!nextOpen) return;
          setDraft(undefined);
          mutate();
        }}>
        <SheetTrigger asChild={asChild}>{children}</SheetTrigger>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>{$("dashboard.pumpkin-server.title")}</SheetTitle>
            <SheetDescription>
              <Text
                id="dashboard.pumpkin-server.description"
                args={[
                  <code key={0}>pumpkin.toml</code>
                ]}/>
            </SheetDescription>
          </SheetHeader>
          <div className="h-full flex flex-col">
            {
              isValidating
              ? (
                <div className="size-full flex justify-center items-center">
                  <Spinner />
                </div>
              )
              : (
                <MonacoEditor
                  defaultLanguage="ini"
                  value={configuration}
                  theme={theme === "dark" ? "opanel-theme-dark" : "opanel-theme"}
                  options={{
                    readOnly,
                    minimap: { enabled: false },
                    automaticLayout: true,
                    tabSize: 2,
                    ...monacoSettingsOptions
                  }}
                  onChange={(value) => setDraft(value ?? "")}/>
              )
            }
          </div>
          <SheetFooter>
            <span className="text-sm text-muted-foreground">
              {$("dashboard.pumpkin-server.hint")}
            </span>
            <SheetClose asChild>
              <Button variant="outline">{$("dialog.cancel")}</Button>
            </SheetClose>
            <Button
              className="cursor-pointer"
              disabled={configuration === data || readOnly || isSaving}
              onClick={() => saveConfiguration()}>
              {isSaving && <Spinner />}
              {$("dialog.save")}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
      {restartAlert}
    </>
  );
}
