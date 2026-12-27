import { describe, expect, it, vi } from "vite-plus/test";
import type { Page } from "playwright-core";

import { createPlaywrightEngineSession } from "./PlaywrightEngineSession.ts";

describe("PlaywrightEngineSession", () => {
  it("streams frames and clicks through Playwright, not CDP", async () => {
    let onFrame:
      | ((frame: {
          data: Buffer;
          timestamp: number;
          viewportWidth: number;
          viewportHeight: number;
        }) => void)
      | undefined;
    const page = {
      screencast: {
        start: vi.fn(async (options: { onFrame?: typeof onFrame }) => {
          onFrame = options.onFrame;
          return { dispose: vi.fn(async () => undefined) };
        }),
      },
      mouse: {
        move: vi.fn(async () => undefined),
        down: vi.fn(async () => undefined),
        up: vi.fn(async () => undefined),
        wheel: vi.fn(async () => undefined),
      },
      keyboard: { down: vi.fn(), up: vi.fn(), insertText: vi.fn() },
      viewportSize: () => ({ width: 800, height: 600 }),
      url: () => "https://example.test/",
      title: async () => "Example",
    } as unknown as Page;

    const session = createPlaywrightEngineSession(page);
    const frames: Array<{ data: string }> = [];
    session.on("Page.screencastFrame", (frame) => {
      frames.push(frame as { data: string });
    });

    await session.send("Page.startScreencast", {
      format: "jpeg",
      quality: 60,
      maxWidth: 800,
      maxHeight: 600,
    });
    onFrame?.({
      data: Buffer.from("jpeg"),
      timestamp: 1,
      viewportWidth: 800,
      viewportHeight: 600,
    });
    await session.send("Input.dispatchMouseEvent", {
      type: "mousePressed",
      x: 12,
      y: 24,
      button: "left",
    });

    expect(frames).toHaveLength(1);
    expect(page.mouse.down).toHaveBeenCalledWith({ button: "left" });
  });
});
