import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { openChatFileLinkOrSidebar } from "./chatFileActions";
import { hostRightPanel, useRightPanelStore } from "./rightPanelStore";
import { selectCodeViewLocation, useWorkspaceViewStore } from "./workspaceViewStore";

const threadRef = scopeThreadRef(
  EnvironmentId.make("environment-local"),
  ThreadId.make("thread-1"),
);
const threadKey = scopedThreadKey(threadRef);

beforeEach(() => {
  useRightPanelStore.setState({ byThreadKey: {}, threadPanelVisibilityByThreadKey: {} });
  useWorkspaceViewStore.setState({ viewByThreadKey: {}, codeLocationByThreadKey: {} });
});

describe("openChatFileLinkOrSidebar", () => {
  it("opens a workspace file in the code view at the link's line", () => {
    openChatFileLinkOrSidebar({
      threadRef,
      path: "src/App.tsx",
      workspaceRoot: "/repo",
      line: 12,
      column: 4,
    });

    const state = useWorkspaceViewStore.getState();
    expect(state.viewByThreadKey[threadKey]).toBe("code");
    expect(selectCodeViewLocation(state.codeLocationByThreadKey, threadKey)).toMatchObject({
      relativePath: "src/App.tsx",
      revealLine: 12,
      revealColumn: 4,
    });
  });

  it("keeps a file outside the workspace in the sidebar", () => {
    const openFile = vi
      .spyOn(useRightPanelStore.getState(), "openFile")
      .mockImplementation(() => {});
    openChatFileLinkOrSidebar({
      threadRef,
      path: "/other/notes.md",
      workspaceRoot: "/repo",
      line: 2,
    });

    expect(useWorkspaceViewStore.getState().viewByThreadKey[threadKey]).toBeUndefined();
    expect(openFile).toHaveBeenCalledWith(threadRef, "/other/notes.md", 2);
    openFile.mockRestore();
  });

  it("keeps a side chat's workspace file in the host panel", () => {
    const host = scopeThreadRef(threadRef.environmentId, ThreadId.make("host"));
    const guest = scopeThreadRef(threadRef.environmentId, ThreadId.make("guest"));
    const unhost = hostRightPanel(guest, host);
    const openFile = vi
      .spyOn(useRightPanelStore.getState(), "openFile")
      .mockImplementation(() => {});
    try {
      openChatFileLinkOrSidebar({
        threadRef: guest,
        path: "src/App.tsx",
        workspaceRoot: "/repo",
        line: 8,
      });

      expect(
        useWorkspaceViewStore.getState().viewByThreadKey[scopedThreadKey(guest)],
      ).toBeUndefined();
      expect(
        useWorkspaceViewStore.getState().viewByThreadKey[scopedThreadKey(host)],
      ).toBeUndefined();
      expect(openFile).toHaveBeenCalledWith(guest, "src/App.tsx", 8);
    } finally {
      openFile.mockRestore();
      unhost();
    }
  });
});
