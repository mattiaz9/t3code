import { describe, expect, it } from "@effect/vitest";
import * as Exit from "effect/Exit";
import * as Schema from "effect/Schema";

import { PreviewSessionSnapshot, PreviewSetEngineInput, previewEngineOf } from "./preview.ts";

const decodeSnapshot = Schema.decodeUnknownExit(PreviewSessionSnapshot);
const decodeSetEngine = Schema.decodeUnknownExit(PreviewSetEngineInput);

const baseSnapshot = {
  threadId: "thread-1",
  tabId: "tab-1",
  navStatus: { _tag: "Idle" },
  canGoBack: false,
  canGoForward: false,
  updatedAt: "2026-12-25T00:00:00.000Z",
};

describe("preview engine contracts", () => {
  it("treats a snapshot without engine as Chromium", () => {
    const decoded = decodeSnapshot(baseSnapshot);
    expect(Exit.isSuccess(decoded)).toBe(true);
    if (Exit.isSuccess(decoded)) {
      expect(previewEngineOf(decoded.value)).toBe("chromium");
    }
  });

  it("keeps an explicit WebKit engine on the snapshot", () => {
    const decoded = decodeSnapshot({ ...baseSnapshot, engine: "webkit" });
    expect(Exit.isSuccess(decoded)).toBe(true);
    if (Exit.isSuccess(decoded)) {
      expect(previewEngineOf(decoded.value)).toBe("webkit");
    }
  });

  it("rejects an unknown engine on a switch request", () => {
    expect(
      Exit.isFailure(decodeSetEngine({ threadId: "thread-1", tabId: "tab-1", engine: "safari" })),
    ).toBe(true);
  });
});
