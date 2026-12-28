"use client";

import { useEffect } from "react";
import { Editor, type EditorProps, loader } from "@monaco-editor/react";
import * as monaco from "monaco-editor/esm/vs/editor/editor.api";

// Keep editor features and register only the languages used by the panel.
import "monaco-editor/esm/vs/editor/edcore.main";
import "monaco-editor/esm/vs/language/json/monaco.contribution";
import "monaco-editor/esm/vs/basic-languages/ini/ini.contribution";
import "monaco-editor/esm/vs/basic-languages/python/python.contribution";
import "monaco-editor/esm/vs/basic-languages/typescript/typescript.contribution";
import "monaco-editor/esm/vs/basic-languages/yaml/yaml.contribution";

import EditorWorker from "monaco-editor/esm/vs/editor/editor.worker?worker";
import JsonWorker from "monaco-editor/esm/vs/language/json/json.worker?worker";

import { enableAutomaticLayout } from "@/lib/monaco/editor-layout";
import "@/lib/monaco/opanel-theme-def";
import "@/lib/monaco/server-log-def";
import "@/lib/monaco/task-command-def";

monaco.languages.onLanguage("yaml", () => import("@/lib/monaco/yaml-def"));

export default function MonacoEditor({
  onMount,
  options,
  autoFitHeight = false,
  ...props
}: EditorProps & {
  autoFitHeight?: boolean
}) {
  const automaticLayout = options?.automaticLayout ?? true;

  useEffect(() => {
    if(typeof window === "undefined") return;

    document.fonts.ready.then(() => {
      monaco.editor.remeasureFonts();
    });

    (window as any).MonacoEnvironment = {
      getWorker: (_workerId: string, label: string) => {
        if(label === "json") return new JsonWorker();
        return new EditorWorker();
      }
    };
  }, []);

  const handleEditorDidMount = (editor: monaco.editor.IStandaloneCodeEditor) => {
    if(automaticLayout) {
      enableAutomaticLayout(editor);
    }

    if(!autoFitHeight) return;

    const container = editor.getDomNode();
    if(!container) return;

    const lineCount = editor.getModel()?.getLineCount() ?? 1;
    const lineHeight = editor.getOption(monaco.editor.EditorOption.lineHeight);
    const fitHeight = lineCount * lineHeight + editor.getOption(monaco.editor.EditorOption.padding).top + editor.getOption(monaco.editor.EditorOption.padding).bottom;
    container.style.height = `${fitHeight}px`;
    editor.layout();
  };

  loader.config({ monaco });

  return (
    <Editor
      options={{
        ...options,
        // @monaco-editor/react enables this internally. Its synchronous
        // ResizeObserver callback can trigger a browser resize loop, so the
        // observer above performs the layout on the next animation frame.
        automaticLayout: false
      }}
      onMount={(editor, monaco) => {
        handleEditorDidMount(editor);
        onMount && onMount(editor, monaco);
      }}
      {...props}/>
  );
}
