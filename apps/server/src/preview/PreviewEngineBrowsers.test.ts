import { describe, expect, it, vi } from "vite-plus/test";
// oxlint-disable-next-line effecttsgo/node-builtin-import -- the installer mock writes Playwright's on-disk layout outside Effect.
import * as NodeFSP from "node:fs/promises";
import * as NodeOS from "node:os";
// oxlint-disable-next-line effecttsgo/node-builtin-import -- the installer mock writes Playwright's on-disk layout outside Effect.
import * as NodePath from "node:path";

import {
  installPreviewEngine,
  previewEngineInstalled,
  PREVIEW_ENGINE_REVISIONS,
} from "./PreviewEngineBrowsers.ts";

describe("PreviewEngineBrowsers", () => {
  it("starts a download when the WebKit binary is missing", async () => {
    const browsersPath = await NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "t3-engine-"));
    const install = vi.fn(async (_cli: string, engine: string, path: string) => {
      await NodeFSP.mkdir(NodePath.join(path, `${engine}-${PREVIEW_ENGINE_REVISIONS.webkit}`), {
        recursive: true,
      });
      await NodeFSP.writeFile(
        NodePath.join(path, `${engine}-${PREVIEW_ENGINE_REVISIONS.webkit}`, "pw_run"),
        "ok",
      );
    });

    expect(await previewEngineInstalled(browsersPath, "webkit")).toBe(false);
    await installPreviewEngine(browsersPath, "webkit", install);
    expect(install).toHaveBeenCalledOnce();
    expect(await previewEngineInstalled(browsersPath, "webkit")).toBe(true);
  });

  it("leaves the engine uninstalled when the download fails", async () => {
    const browsersPath = await NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "t3-engine-"));
    await expect(
      installPreviewEngine(browsersPath, "firefox", async () => {
        throw new Error("network");
      }),
    ).rejects.toThrow("network");
    expect(await previewEngineInstalled(browsersPath, "firefox")).toBe(false);
  });
});
