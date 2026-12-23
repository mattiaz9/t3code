import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { isAbsolutePath, workspaceRelativeFilePath } from "@t3tools/shared/path";

import { rightPanelHostRef, useRightPanelStore } from "./rightPanelStore";
import { useWorkspaceViewStore } from "./workspaceViewStore";

function workspaceFilePathForLink(path: string, workspaceRoot: string | undefined): string | null {
  if (!workspaceRoot) return null;
  if (isAbsolutePath(path)) {
    const relative = workspaceRelativeFilePath(path, workspaceRoot);
    return relative && relative !== "." ? relative : null;
  }
  if (path.split(/[\\/]/).includes("..")) return null;
  const relative = path.replaceAll("\\", "/").replace(/^\.\//, "").replace(/^\/+/, "");
  return relative.length > 0 ? relative : null;
}

/** Opens a chat file link in the code view. A file outside the thread's folder stays in the sidebar. */
function openChatFileLink(input: {
  readonly threadRef: ScopedThreadRef;
  readonly path: string;
  readonly workspaceRoot: string | undefined;
  readonly line?: number | undefined;
  readonly column?: number | undefined;
}): boolean {
  // A side chat renders as Chat inside its host, so its links stay in that panel.
  if (scopedThreadKey(rightPanelHostRef(input.threadRef)) !== scopedThreadKey(input.threadRef)) {
    return false;
  }
  const relativePath = workspaceFilePathForLink(input.path, input.workspaceRoot);
  if (!relativePath) return false;
  useWorkspaceViewStore.getState().openCodeFile(scopedThreadKey(input.threadRef), relativePath, {
    line: input.line ?? null,
    column: input.column ?? null,
  });
  return true;
}

export function openChatFileLinkOrSidebar(input: {
  readonly threadRef: ScopedThreadRef;
  readonly path: string;
  readonly workspaceRoot: string | undefined;
  readonly line?: number | undefined;
  readonly column?: number | undefined;
}): void {
  if (openChatFileLink(input)) return;
  useRightPanelStore.getState().openFile(input.threadRef, input.path, input.line);
}
