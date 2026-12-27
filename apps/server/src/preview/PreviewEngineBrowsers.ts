// oxlint-disable effecttsgo/node-builtin-import -- Playwright's installer is a child process.
import type { PreviewBrowserEngine } from "@t3tools/contracts/preview";
import * as NodeChildProcess from "node:child_process";
import * as NodeFSP from "node:fs/promises";
import * as NodeModule from "node:module";
import * as NodePath from "node:path";
import * as NodeUtil from "node:util";

const requirePlaywright = NodeModule.createRequire(import.meta.url);
const execFile = NodeUtil.promisify(NodeChildProcess.execFile);

export const PREVIEW_ENGINE_REVISIONS = {
  webkit: "2370",
  firefox: "1555",
} as const;

export type PreviewInstallableEngine = keyof typeof PREVIEW_ENGINE_REVISIONS;

export const isInstallablePreviewEngine = (
  engine: PreviewBrowserEngine,
): engine is PreviewInstallableEngine => engine === "webkit" || engine === "firefox";

export const previewEngineBrowsersPath = (stateDir: string) =>
  NodePath.join(stateDir, "preview-engines");

const playwrightCli = () =>
  NodePath.join(
    NodePath.dirname(requirePlaywright.resolve("playwright-core/package.json")),
    "cli.js",
  );

const engineDirectory = (browsersPath: string, engine: PreviewInstallableEngine) =>
  NodePath.join(browsersPath, `${engine}-${PREVIEW_ENGINE_REVISIONS[engine]}`);

export async function previewEngineInstalled(
  browsersPath: string,
  engine: PreviewInstallableEngine,
): Promise<boolean> {
  try {
    const entries = await NodeFSP.readdir(engineDirectory(browsersPath, engine));
    return entries.length > 0;
  } catch {
    return false;
  }
}

export async function installPreviewEngine(
  browsersPath: string,
  engine: PreviewInstallableEngine,
  install: (
    cli: string,
    engine: PreviewInstallableEngine,
    browsersPath: string,
  ) => Promise<void> = defaultInstall,
): Promise<void> {
  await NodeFSP.mkdir(browsersPath, { recursive: true });
  if (await previewEngineInstalled(browsersPath, engine)) return;
  await install(playwrightCli(), engine, browsersPath);
  if (!(await previewEngineInstalled(browsersPath, engine))) {
    throw new Error(`Playwright did not install ${engine} into the T3 browsers path.`);
  }
}

async function defaultInstall(
  cli: string,
  engine: PreviewInstallableEngine,
  browsersPath: string,
): Promise<void> {
  await execFile(process.execPath, [cli, "install", engine], {
    env: { ...process.env, PLAYWRIGHT_BROWSERS_PATH: browsersPath },
  });
}
