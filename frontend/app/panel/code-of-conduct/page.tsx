"use client";

import type { AxiosError } from "axios";
import type { APIResponse, CodeOfConductResponse } from "@/lib/types";
import useSWR from "swr";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import {
  useContext,
  useEffect,
  useEffectEvent,
  useMemo,
  useState
} from "react";
import { useTheme } from "next-themes";
import { FilePlus2, HeartHandshake, Plus } from "lucide-react";
import { compare } from "semver";
import locale from "locale-codes";
import { VersionContext } from "@/contexts/api-context";
import { SubPage } from "../sub-page";
import { VersionError } from "../version-error";
import { sendPostRequest, toastError } from "@/lib/api";
import { base64ToString, stringToBase64, validateLocaleCode } from "@/lib/utils";
import {
  Empty, 
  EmptyContent, 
  EmptyDescription, 
  EmptyHeader, 
  EmptyMedia, 
  EmptyTitle 
} from "@/components/ui/empty";
import { Button } from "@/components/ui/button";
import { changeSettings, getSettings, monacoSettingsOptions } from "@/lib/settings";
import { CodeOfConductItem } from "./coc-item";
import { CreateCodeOfConductDialog } from "./create-coc-dialog";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/i18n-text";
import { useLoadingDone } from "@/hooks/use-loading-done";
import { $ } from "@/lib/i18n";
import {
  FilesEditor,
  FilesEditorContent,
  FilesEditorSidebar,
  FilesEditorSidebarList,
  FilesEditorStatusBar,
  FilesEditorStatusBarItem
} from "@/components/ui/files-editor";
import { toastRestartAlert } from "@/components/restart-alert";

const MonacoEditor = dynamic(() => import("@/components/monaco-editor"), { ssr: false });

export default function CodeOfConduct() {
  const { push } = useRouter();
  const { theme } = useTheme();
  const versionCtx = useContext(VersionContext);
  const [selection, setSelection] = useState(getSettings("state.code-of-conduct.current-editing"));
  const [draft, setDraft] = useState<{ lang: string, value: string }>();
  const [isSaving, setIsSaving] = useState(false);
  const supported = !!versionCtx && compare(versionCtx.version, "1.21.9") >= 0;
  const enabled = supported && versionCtx.codeOfConduct;

  const { data, error, mutate } = useSWR<APIResponse<CodeOfConductResponse>, AxiosError>(
    enabled ? "/api/control/code-of-conduct" : null,
    {
      onError(e) {
        toastError(e, $("coc.fetch.error"), [
          [400, $("common.error.400")],
          [401, $("common.error.401")],
          [500, $("common.error.500")],
          [503, $("coc.error.503")]
        ]);
      }
    }
  );

  const codeOfConducts = useMemo(() => {
    const files = new Map<string, string>();
    if(!data) return files;
    for(const [lang, value] of Object.entries(data.codeOfConducts)) {
      if(validateLocaleCode(lang)) files.set(lang, base64ToString(value));
    }
    return files;
  }, [data]);
  const currentEditing = (
    selection && codeOfConducts.has(selection)
    ? selection
    : codeOfConducts.keys().next().value
  );
  const original = currentEditing ? codeOfConducts.get(currentEditing) ?? "" : "";
  const editorValue = draft && draft.lang === currentEditing ? draft.value : original;

  useLoadingDone(!!versionCtx && (!enabled || !!data || !!error));

  useEffect(() => {
    if(versionCtx && !supported) push("/panel/dashboard");
  }, [versionCtx, supported, push]);

  useEffect(() => {
    if(!data) return;
    changeSettings("state.code-of-conduct.current-editing", currentEditing);
  }, [currentEditing, data]);

  const handleCreateCodeOfConduct = async (lang: string) => {
    try {
      await sendPostRequest(`/api/control/code-of-conduct?lang=${lang}`);
      mutate();
    } catch (e: any) {
      toastError(e, $("coc.empty.create.error"), [
        [400, $("common.error.400")],
        [401, $("common.error.401")],
        [500, $("common.error.500")],
        [503, $("coc.error.503")]
      ]);
    }
  };

  const handleSave = useEffectEvent(async () => {
    if(!currentEditing || isSaving || original === editorValue) return;

    setIsSaving(true);
    try {
      const content = stringToBase64(editorValue);
      await sendPostRequest(`/api/control/code-of-conduct?lang=${currentEditing}`, content);
      mutate((current) => current && {
        ...current,
        codeOfConducts: { ...current.codeOfConducts, [currentEditing]: content }
      });
      setDraft((current) => current === draft ? undefined : current);
      toastRestartAlert();
    } catch (e: any) {
      toastError(e, $("coc.save.error"), [
        [400, $("common.error.400")],
        [401, $("common.error.401")],
        [500, $("common.error.500")],
        [503, $("coc.error.503")]
      ]);
    } finally {
      setTimeout(() => setIsSaving(false), 300);
    }
  });

  // Auto-save the code-of-conduct content
  useEffect(() => {
    const timer = setInterval(() => {
      handleSave();
    }, getSettings("code-of-conduct.auto-saving-interval"));

    return () => clearInterval(timer);
  }, []);

  if(versionCtx === null) return <VersionError />;
  if(!supported || (enabled && !data && !error)) return <></>;

  return (
    <SubPage
      title={$("coc.title")}
      description={$("coc.description")}
      category={$("sidebar.management")}
      icon={<HeartHandshake />}
      outerClassName="max-h-[100dvh] overflow-y-hidden max-lg:max-h-none max-lg:overflow-y-auto"
      pageClassName="min-h-0"
      className="flex-1 min-h-0">
      <FilesEditor>
        {
          currentEditing
          ? (
            <>
              <FilesEditorSidebar>
                <FilesEditorSidebarList>
                  {Array.from(codeOfConducts).map(([lang]) => (
                    <CodeOfConductItem
                      lang={lang}
                      isActive={lang === currentEditing}
                      onClick={() => {
                        if(currentEditing === lang) return;
                        setSelection(lang);
                        setDraft(undefined);
                      }}
                      onDelete={() => {
                        if(lang === currentEditing) setDraft(undefined);
                        mutate();
                      }}
                      key={lang}/>
                  ))}
                </FilesEditorSidebarList>
                <CreateCodeOfConductDialog
                  excludedLocales={Array.from(codeOfConducts.keys())}
                  asChild
                  onAction={(lang) => handleCreateCodeOfConduct(lang)}>
                  <Button
                    size="sm"
                    className="w-full mb-1 cursor-pointer">
                    <Plus />
                  </Button>
                </CreateCodeOfConductDialog>
              </FilesEditorSidebar>
              <FilesEditorContent>
                <MonacoEditor
                  defaultLanguage="txt"
                  value={editorValue}
                  theme={theme === "dark" ? "opanel-theme-dark" : "opanel-theme"}
                  options={{
                    minimap: {
                      enabled: false
                    },
                    ...monacoSettingsOptions
                  }}
                  onChange={(value) => setDraft({ lang: currentEditing, value: value ?? "" })}/>
                <FilesEditorStatusBar>
                  <FilesEditorStatusBarItem className="flex items-center gap-3">
                    <span>{locale.getByTag(currentEditing.toLowerCase().replaceAll("_", "-")).name}</span>
                    <span>{$("coc.editor.status-bar.words", editorValue.length)}</span>
                  </FilesEditorStatusBarItem>
                  <FilesEditorStatusBarItem side="right" className="flex items-center gap-1">
                    {
                      isSaving
                      ? (
                        <>
                          <Spinner />
                          <span>{$("coc.editor.status-bar.saving")}</span>
                        </>
                      )
                      : <span>{$("coc.editor.status-bar.saved")}</span>
                    }
                  </FilesEditorStatusBarItem>
                </FilesEditorStatusBar>
              </FilesEditorContent>
            </>
          )
          : error && !data
          ? <Empty><EmptyTitle>{$("coc.fetch.error")}</EmptyTitle></Empty>
          : !enabled
          ? (
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <HeartHandshake />
                </EmptyMedia>
                <EmptyTitle>{$("coc.not-enabled.title")}</EmptyTitle>
                <EmptyDescription>
                  <Text
                    id="coc.not-enabled.description"
                    args={[
                      <code key={0}>server.properties</code>
                    ]}/>
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          )
          : (
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <HeartHandshake />
                </EmptyMedia>
                <EmptyTitle>{$("coc.empty.title")}</EmptyTitle>
                <EmptyDescription>
                  {$("coc.empty.description")}
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button
                  className="cursor-pointer"
                  onClick={() => handleCreateCodeOfConduct(getSettings("system.language").replace("-", "_"))}>
                  <FilePlus2 />
                  {$("coc.empty.create")}
                </Button>
              </EmptyContent>
            </Empty>
          )
        }
      </FilesEditor>
    </SubPage>
  );
}
