import "./ensureProcessVersions.sideEffect";

import EditorWorker from "@codingame/monaco-vscode-api/workers/editor.worker?worker";
import ExtensionHostWorker from "./extensionHost.worker?worker";
import TextMateWorker from "@codingame/monaco-vscode-textmate-service-override/worker?worker";
import SearchWorker from "@codingame/monaco-vscode-search-service-override/worker?worker";
import editorWorkerUrl from "@codingame/monaco-vscode-api/workers/editor.worker?worker&url";
import extensionHostWorkerUrl from "./extensionHost.worker?worker&url";
import textMateWorkerUrl from "@codingame/monaco-vscode-textmate-service-override/worker?worker&url";
import searchWorkerUrl from "@codingame/monaco-vscode-search-service-override/worker?worker&url";

function workerUrlFor(label: string): string {
  switch (label) {
    case "TextMateWorker":
      return textMateWorkerUrl;
    case "extensionHostWorkerMain":
      return extensionHostWorkerUrl;
    case "LocalFileSearchWorker":
      return searchWorkerUrl;
    default:
      return editorWorkerUrl;
  }
}

window.MonacoEnvironment = {
  getWorkerUrl(_moduleId, label) {
    return workerUrlFor(label);
  },
  getWorkerOptions() {
    return { type: "module" };
  },
  getWorker(_moduleId, label) {
    switch (label) {
      case "TextMateWorker":
        return new TextMateWorker();
      case "extensionHostWorkerMain":
        return new ExtensionHostWorker();
      case "LocalFileSearchWorker":
        return new SearchWorker();
      default:
        return new EditorWorker();
    }
  },
};
