"use client";

import type { AxiosError } from "axios";
import type { APIResponse, PaperServerConfigResponse } from "@/lib/types";
import useSWR from "swr";
import dynamic from "next/dynamic";
import { useContext, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { PaintBucket, RotateCw, Save } from "lucide-react";
import { SubPage } from "../sub-page";
import { VersionError } from "../version-error";
import {
  FilesEditor,
  FilesEditorContent,
  FilesEditorSidebar,
  FilesEditorSidebarList,
  FilesEditorStatusBar,
  FilesEditorStatusBarItem
} from "@/components/ui/files-editor";
import { changeSettings, getSettings, monacoSettingsOptions } from "@/lib/settings";
import { VersionContext } from "@/contexts/api-context";
import { base64ToString, stringToBase64 } from "@/lib/utils";
import { isPaperSeries } from "@/lib/server-type";
import { sendPostRequest, toastError } from "@/lib/api";
import { useLoadingDone } from "@/hooks/use-loading-done";
import { $ } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { ConfigItem } from "./config-item";
import { useKeydown } from "@/hooks/use-keydown";
import { Spinner } from "@/components/ui/spinner";
import { toastRestartAlert } from "@/components/restart-alert";

const MonacoEditor = dynamic(() => import("@/components/monaco-editor"), { ssr: false });

export type ConfigFile = "bukkit" | "spigot" | "paper" | "leaves";

export default function PaperConfig() {
  const { push } = useRouter();
  const { theme } = useTheme();
  const versionCtx = useContext(VersionContext);
  const [currentEditing, setCurrentEditing] = useState<ConfigFile>(getSettings("state.paper-config.current-editing"));
  const [draft, setDraft] = useState<string>();
  const [isSaving, setIsSaving] = useState(false);
  const supported = !!versionCtx && isPaperSeries(versionCtx.serverType);

  const { data, error, isValidating, mutate } = useSWR<APIResponse<PaperServerConfigResponse>, AxiosError>(
    supported ? "/api/control/paper-config" : null,
    {
      onSuccess() {
        setDraft(undefined);
      },
      onError(e) {
        toastError(e, $("paper-config.fetch.error"), [
          [400, $("common.error.400")],
          [401, $("common.error.401")],
          [500, $("common.error.500")],
          [503, $("paper-config.error.503")]
        ]);
      }
    }
  );
  const original = useMemo(() => base64ToString(data?.[currentEditing] ?? ""), [data, currentEditing]);
  const editorValue = draft ?? original;
  const saved = editorValue === original;
  const readOnly = !data || isValidating || !!error;

  useLoadingDone(!!versionCtx && (!supported || !!data || !!error));

  useEffect(() => {
    if(versionCtx && !supported) push("/panel/dashboard");
  }, [versionCtx, supported, push]);

  const handleSave = async () => {
    if(readOnly || saved || isSaving) return;

    setIsSaving(true);
    try {
      const content = stringToBase64(editorValue);
      await sendPostRequest(`/api/control/paper-config?target=${currentEditing}`, content);
      mutate((current) => current && { ...current, [currentEditing]: content }, { revalidate: false });
      toastRestartAlert();
    } catch (e: any) {
      toastError(e, $("paper-config.save.error", currentEditing), [
        [400, $("common.error.400")],
        [401, $("common.error.401")],
        [500, $("common.error.500")],
        [503, $("paper-config.error.503")]
      ]);
    } finally {
      setIsSaving(false);
    }
  };

  const handleSwitchFile = (file: ConfigFile) => {
    if(file === currentEditing) return;
    setCurrentEditing(file);
    setDraft(undefined);
    changeSettings("state.paper-config.current-editing", file);
  };

  useKeydown("s", { ctrl: true }, () => handleSave());

  if(versionCtx === null) return <VersionError />;

  return (
    <SubPage
      title={$("paper-config.title")}
      description={$("paper-config.description")}
      category={$("sidebar.config")}
      icon={<PaintBucket />}
      outerClassName="max-h-[100dvh] overflow-y-hidden max-lg:max-h-none max-lg:overflow-y-auto"
      pageClassName="min-h-0"
      className="flex-1 min-h-0">
      <FilesEditor>
        <FilesEditorSidebar className="h-full justify-between">
          <FilesEditorSidebarList>
            <ConfigItem
              name="bukkit.yml"
              isActive={currentEditing === "bukkit"}
              isSaved={saved}
              onClick={() => handleSwitchFile("bukkit")}/>
            {["Paper", "Folia", "Leaves"].includes(versionCtx?.serverType ?? "") && (
              <ConfigItem
                name="spigot.yml"
                isActive={currentEditing === "spigot"}
                isSaved={saved}
                onClick={() => handleSwitchFile("spigot")}/>
            )}
            {["Paper", "Folia", "Leaves"].includes(versionCtx?.serverType ?? "") && (
              <ConfigItem
                name={versionCtx?.version.startsWith("1.16.") ? "paper.yml" : "paper-global.yml"}
                isActive={currentEditing === "paper"}
                isSaved={saved}
                onClick={() => handleSwitchFile("paper")}/>
            )}
            {["Leaves"].includes(versionCtx?.serverType ?? "") && (
              <ConfigItem
                name="leaves.yml"
                isActive={currentEditing === "leaves"}
                isSaved={saved}
                onClick={() => handleSwitchFile("leaves")}/>
            )}
          </FilesEditorSidebarList>
          <div className="flex justify-end *:cursor-pointer">
            <Button
              variant="ghost"
              size="icon"
              disabled={isValidating || isSaving}
              onClick={() => mutate()}>
              <RotateCw />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              disabled={saved || isSaving || readOnly}
              onClick={() => handleSave()}>
              <Save />
            </Button>
          </div>
        </FilesEditorSidebar>
        <FilesEditorContent>
          <MonacoEditor
            defaultLanguage="yaml"
            value={editorValue}
            theme={theme === "dark" ? "opanel-theme-dark" : "opanel-theme"}
            options={{
              readOnly,
              minimap: {
                enabled: false
              },
              ...monacoSettingsOptions
            }}
            onChange={(value) => setDraft(value ?? "")}/>
          <FilesEditorStatusBar>
            <FilesEditorStatusBarItem side="right">
              {
                isSaving
                ? (
                  <>
                    <Spinner />
                    <span>{$("paper-config.editor.status-bar.saving")}</span>
                  </>
                )
                : (
                  saved
                  ? $("paper-config.editor.status-bar.saved")
                  : $("paper-config.editor.status-bar.edited")
                )
              }
            </FilesEditorStatusBarItem>
          </FilesEditorStatusBar>
        </FilesEditorContent>
      </FilesEditor>
    </SubPage>
  );
}
