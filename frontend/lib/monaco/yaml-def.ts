import * as monaco from "monaco-editor/esm/vs/editor/editor.api";
import { configureMonacoYaml } from "monaco-yaml";
import YamlWorker from "./yaml-worker?worker";

configureMonacoYaml({
  ...monaco,
  editor: {
    ...monaco.editor,
    createWebWorker(options) {
      if("worker" in options) return monaco.editor.createWebWorker(options);

      // Monaco 0.53 only initializes legacy workers in the full editor.main entry.
      const worker = new YamlWorker();
      worker.postMessage("ignore");
      worker.postMessage(options.createData);
      return monaco.editor.createWebWorker({ worker });
    }
  }
});
