import { beforeEach, describe, expect, it } from "vite-plus/test";

import {
  nextWorkspaceView,
  selectCodeViewLocation,
  selectWorkspaceView,
  useWorkspaceViewStore,
} from "./workspaceViewStore";

beforeEach(() => {
  useWorkspaceViewStore.setState({
    viewByThreadKey: {},
    codeLocationByThreadKey: {},
  });
});

describe("nextWorkspaceView", () => {
  it("cycles the three views and wraps", () => {
    expect(nextWorkspaceView("chat", 1, true)).toBe("browser");
    expect(nextWorkspaceView("browser", 1, true)).toBe("code");
    expect(nextWorkspaceView("code", 1, true)).toBe("chat");
    expect(nextWorkspaceView("chat", -1, true)).toBe("code");
    expect(nextWorkspaceView("code", -1, true)).toBe("browser");
  });

  it("skips code when the thread has no workspace", () => {
    expect(nextWorkspaceView("chat", 1, false)).toBe("browser");
    expect(nextWorkspaceView("browser", 1, false)).toBe("chat");
    expect(nextWorkspaceView("browser", -1, false)).toBe("chat");
    expect(nextWorkspaceView("code", 1, false)).toBe("chat");
    expect(nextWorkspaceView("code", -1, false)).toBe("browser");
  });
});

describe("openCodeFile", () => {
  it("switches the thread to the code view and shows the file", () => {
    useWorkspaceViewStore.getState().openCodeFile("env:thread", "src/app.ts");

    const state = useWorkspaceViewStore.getState();
    expect(selectWorkspaceView(state.viewByThreadKey, "env:thread")).toBe("code");
    expect(selectCodeViewLocation(state.codeLocationByThreadKey, "env:thread")).toEqual({
      relativePath: "src/app.ts",
      revealRequestId: 1,
    });
  });

  it("remembers a line and column and bumps the request when the same file is opened again", () => {
    useWorkspaceViewStore
      .getState()
      .openCodeFile("env:thread", "src/app.ts", { line: 10, column: 4 });
    useWorkspaceViewStore
      .getState()
      .openCodeFile("env:thread", "src/app.ts", { line: 12, column: 1 });

    expect(
      selectCodeViewLocation(
        useWorkspaceViewStore.getState().codeLocationByThreadKey,
        "env:thread",
      ),
    ).toEqual({
      relativePath: "src/app.ts",
      revealLine: 12,
      revealColumn: 1,
      revealRequestId: 2,
    });
  });
});
