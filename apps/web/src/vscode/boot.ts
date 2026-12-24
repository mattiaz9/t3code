import "./workers";
import "./languages";

import {
  getService,
  IConfigurationService,
  IEditorService,
  IExplorerService,
  initialize,
  IWorkbenchLayoutService,
  type IWorkbenchConstructionOptions,
} from "@codingame/monaco-vscode-api";
import { Parts } from "@codingame/monaco-vscode-api/vscode/vs/workbench/services/layout/browser/layoutService";
import { ConfigurationTarget } from "@codingame/monaco-vscode-api/vscode/vs/platform/configuration/common/configuration";
import { URI } from "@codingame/monaco-vscode-api/vscode/vs/base/common/uri";
import getConfigurationServiceOverride, {
  getUserConfiguration,
  initUserConfiguration,
  onUserConfigurationChange,
  reinitializeWorkspace,
  updateUserConfiguration,
} from "@codingame/monaco-vscode-configuration-service-override";
import getDialogsServiceOverride from "@codingame/monaco-vscode-dialogs-service-override";
import getExplorerServiceOverride from "@codingame/monaco-vscode-explorer-service-override";
import getExtensionGalleryServiceOverride from "@codingame/monaco-vscode-extension-gallery-service-override";
import getExtensionServiceOverride from "@codingame/monaco-vscode-extensions-service-override";
import {
  createIndexedDBProviders,
  registerFileSystemOverlay,
} from "@codingame/monaco-vscode-files-service-override";
import getKeybindingsServiceOverride from "@codingame/monaco-vscode-keybindings-service-override";
import getLanguagesServiceOverride from "@codingame/monaco-vscode-languages-service-override";
import getLifecycleServiceOverride from "@codingame/monaco-vscode-lifecycle-service-override";
import getLogServiceOverride from "@codingame/monaco-vscode-log-service-override";
import getMarkersServiceOverride from "@codingame/monaco-vscode-markers-service-override";
import getModelServiceOverride from "@codingame/monaco-vscode-model-service-override";
import getNotificationsServiceOverride from "@codingame/monaco-vscode-notifications-service-override";
import getOutlineServiceOverride from "@codingame/monaco-vscode-outline-service-override";
import getPreferencesServiceOverride from "@codingame/monaco-vscode-preferences-service-override";
import getSearchServiceOverride from "@codingame/monaco-vscode-search-service-override";
import getSnippetsServiceOverride from "@codingame/monaco-vscode-snippets-service-override";
import getStorageServiceOverride from "@codingame/monaco-vscode-storage-service-override";
import getTextmateServiceOverride from "@codingame/monaco-vscode-textmate-service-override";
import getThemeServiceOverride from "@codingame/monaco-vscode-theme-service-override";
import getWorkbenchServiceOverride from "@codingame/monaco-vscode-workbench-service-override";
import getWorkingCopyServiceOverride from "@codingame/monaco-vscode-working-copy-service-override";
import getWorkspaceTrustOverride from "@codingame/monaco-vscode-workspace-trust-service-override";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { WS_METHODS } from "@t3tools/contracts/rpc";
import "vscode/localExtensionHost";

import type { ThemeAppearance } from "~/themePalette";
import { subscribeToThemeSyntax } from "~/themePalette";

import { registerExtraCodeLanguages } from "./extraLanguages";
import { WorkspaceFileSystemProvider } from "./filesystem";
import { startIconThemeAssetRewrite } from "./iconThemeAssets";
import { syncLanguageClients } from "./languageClients";
import { runEnvironmentRpc } from "./rpc";
import { readT3ChromeColors, readT3TokenColors } from "./theme";
import "./workbench.css";

export interface CodeWorkbenchTarget {
  readonly environmentId: EnvironmentId;
  readonly cwd: string;
  readonly appearance: ThemeAppearance;
  readonly absolutePath: string | null;
  readonly revealLine: number | null;
  readonly revealColumn: number | null;
  readonly revealRequestId: number;
  readonly httpBaseUrl: string | null;
}

const VSCODE_DEFAULT_SETTINGS = {
  "workbench.startupEditor": "none",
  "workbench.activityBar.location": "top",
  "workbench.statusBar.visible": true,
  "workbench.editor.showTabs": "multiple",
  "workbench.tips.enabled": false,
  "breadcrumbs.enabled": true,
  "breadcrumbs.filePath": "on",
  "breadcrumbs.symbolPath": "on",
  "explorer.autoReveal": true,
  "editor.minimap.enabled": false,
  "window.commandCenter": false,
  "window.menuBarVisibility": "hidden",
  "telemetry.telemetryLevel": "off",
  "security.workspace.trust.enabled": false,
  "chat.disableAIFeatures": true,
  "workbench.secondarySideBar.defaultVisibility": "hidden",
  "extensions.autoUpdate": false,
  "window.density.layout": "compact",
} as const;

interface CodeWorkbenchRuntime {
  hostElement?: HTMLDivElement;
  started?: Promise<void>;
  fileSystem?: WorkspaceFileSystemProvider;
  currentTarget?: CodeWorkbenchTarget;
  lastSavedSettings: string;
  persistTimer: number;
  initialized: boolean;
}

const runtime: CodeWorkbenchRuntime = ((
  window as Window & { __t3VsCodeRuntime?: CodeWorkbenchRuntime }
).__t3VsCodeRuntime ??= {
  lastSavedSettings: "",
  persistTimer: 0,
  initialized: false,
});

function openVsxUnpkgProxyBase(httpBaseUrl: string | null): string {
  const origin = (httpBaseUrl ?? window.location.origin).replace(/\/$/, "");
  return `${origin}/api/open-vsx-unpkg`;
}

function workbenchMounted(): boolean {
  return Boolean(runtime.hostElement?.querySelector(".monaco-workbench"));
}

function workspaceId(cwd: string): string {
  return `t3-${cwd}`;
}

async function persistUserSettings(environmentId: EnvironmentId): Promise<void> {
  const contents = await getUserConfiguration();
  if (contents === runtime.lastSavedSettings) return;
  runtime.lastSavedSettings = contents;
  await runEnvironmentRpc(environmentId, WS_METHODS.vscodeWriteUserSettings, { contents });
}

async function applyTheme(appearance: ThemeAppearance): Promise<void> {
  const configuration = await getService(IConfigurationService);
  await configuration.updateValue(
    "workbench.colorCustomizations",
    readT3ChromeColors(),
    ConfigurationTarget.MEMORY,
  );
  const userTheme = configuration.getValue<string>("workbench.colorTheme");
  const usingCustomTheme =
    typeof userTheme === "string" &&
    userTheme.length > 0 &&
    userTheme !== "Default Dark Modern" &&
    userTheme !== "Default Light Modern";
  await configuration.updateValue(
    "editor.tokenColorCustomizations",
    usingCustomTheme ? {} : { textMateRules: readT3TokenColors(appearance) },
    ConfigurationTarget.MEMORY,
  );
  await configuration.updateValue(
    "workbench.colorTheme",
    usingCustomTheme
      ? userTheme
      : appearance === "light"
        ? "Default Light Modern"
        : "Default Dark Modern",
    ConfigurationTarget.MEMORY,
  );
  await configuration.updateValue(
    "workbench.activityBar.location",
    "top",
    ConfigurationTarget.MEMORY,
  );
  await configuration.updateValue("window.density.layout", "compact", ConfigurationTarget.MEMORY);
}

type WorkbenchLayoutWithTitleBar = IWorkbenchLayoutService & {
  workbenchGrid?: { setViewVisible(view: unknown, visible: boolean): void };
  titleBarPartView?: unknown;
};

async function collapseHiddenTitleBar(): Promise<void> {
  const layout = (await getService(IWorkbenchLayoutService)) as WorkbenchLayoutWithTitleBar;
  if (
    layout.workbenchGrid &&
    layout.titleBarPartView &&
    layout.isVisible(Parts.TITLEBAR_PART, window)
  ) {
    layout.workbenchGrid.setViewVisible(layout.titleBarPartView, false);
  }
  layout.layout();
}

async function ensureSidebarWidth(): Promise<void> {
  const layout = await getService(IWorkbenchLayoutService);
  const size = layout.getSize(Parts.SIDEBAR_PART);
  if (size.width < 240) {
    layout.setSize(Parts.SIDEBAR_PART, { width: 260, height: size.height });
  }
  await collapseHiddenTitleBar();
}

export async function layoutCodeWorkbench(): Promise<void> {
  if (!runtime.initialized) return;
  await ensureSidebarWidth();
}

async function revealInExplorer(resource: URI | undefined): Promise<void> {
  if (!resource) return;
  const explorer = await getService(IExplorerService);
  await explorer.select(resource, true);
}

async function revealActiveFileInExplorer(): Promise<void> {
  const editorService = await getService(IEditorService);
  await revealInExplorer(editorService.activeEditor?.resource);
}

async function openTargetFile(target: CodeWorkbenchTarget): Promise<void> {
  if (!target.absolutePath) return;
  const editorService = await getService(IEditorService);
  const resource = URI.file(target.absolutePath);
  await editorService.openEditor({
    resource,
    options: {
      pinned: true,
      selection:
        target.revealLine === null
          ? undefined
          : {
              startLineNumber: target.revealLine,
              startColumn: target.revealColumn ?? 1,
              endLineNumber: target.revealLine,
              endColumn: target.revealColumn ?? 1,
            },
    },
  });
  await revealInExplorer(resource);
}

async function startWorkbench(container: HTMLElement, target: CodeWorkbenchTarget): Promise<void> {
  const alreadyInitialized =
    runtime.initialized ||
    Boolean((window as Window & { __t3VsCodeInitialized?: boolean }).__t3VsCodeInitialized);
  if (alreadyInitialized) {
    runtime.initialized = true;
    if (!workbenchMounted()) window.location.reload();
    return;
  }
  startIconThemeAssetRewrite(openVsxUnpkgProxyBase(target.httpBaseUrl));
  await createIndexedDBProviders();
  runtime.fileSystem = new WorkspaceFileSystemProvider(target.environmentId, target.cwd);
  registerFileSystemOverlay(
    1,
    runtime.fileSystem as unknown as Parameters<typeof registerFileSystemOverlay>[1],
  );

  const stored = await runEnvironmentRpc(
    target.environmentId,
    WS_METHODS.vscodeReadUserSettings,
    {},
  );
  runtime.lastSavedSettings = stored.contents;
  await initUserConfiguration(stored.contents);

  const constructOptions: IWorkbenchConstructionOptions = {
    enableWorkspaceTrust: false,
    workspaceProvider: {
      trusted: true,
      workspace: { folderUri: URI.file(target.cwd) },
      async open() {
        return true;
      },
    },
    configurationDefaults: {
      ...VSCODE_DEFAULT_SETTINGS,
      "workbench.colorTheme":
        target.appearance === "light" ? "Default Light Modern" : "Default Dark Modern",
    },
    productConfiguration: {
      nameShort: "T3 Code",
      nameLong: "T3 Code",
      extensionsGallery: {
        serviceUrl: "https://open-vsx.org/vscode/gallery",
        resourceUrlTemplate: `${openVsxUnpkgProxyBase(target.httpBaseUrl)}/{publisher}/{name}/{version}/{path}`,
        extensionUrlTemplate: "https://open-vsx.org/vscode/gallery/{publisher}/{name}/latest",
        controlUrl: "",
        nlsBaseUrl: "",
      },
    },
  };

  await initialize(
    {
      ...getWorkbenchServiceOverride(),
      ...getLogServiceOverride(),
      ...getExtensionServiceOverride({ enableWorkerExtensionHost: true }),
      ...getExtensionGalleryServiceOverride({ webOnly: true }),
      ...getModelServiceOverride(),
      ...getNotificationsServiceOverride(),
      ...getDialogsServiceOverride(),
      ...getConfigurationServiceOverride(),
      ...getKeybindingsServiceOverride(),
      ...getTextmateServiceOverride(),
      ...getThemeServiceOverride(),
      ...getLanguagesServiceOverride(),
      ...getPreferencesServiceOverride(),
      ...getOutlineServiceOverride(),
      ...getSnippetsServiceOverride(),
      ...getSearchServiceOverride(),
      ...getMarkersServiceOverride(),
      ...getExplorerServiceOverride(),
      ...getStorageServiceOverride({
        fallbackOverride: {
          "workbench.activity.showAccounts": false,
        },
      }),
      ...getLifecycleServiceOverride(),
      ...getWorkspaceTrustOverride(),
      ...getWorkingCopyServiceOverride(),
    },
    container,
    constructOptions,
  );
  runtime.initialized = true;
  (window as Window & { __t3VsCodeInitialized?: boolean }).__t3VsCodeInitialized = true;
  await registerExtraCodeLanguages();

  onUserConfigurationChange(() => {
    const environmentId = runtime.currentTarget?.environmentId;
    if (!environmentId) return;
    window.clearTimeout(runtime.persistTimer);
    runtime.persistTimer = window.setTimeout(() => {
      void persistUserSettings(environmentId);
    }, 400);
  });
  subscribeToThemeSyntax(() => {
    if (runtime.currentTarget) void applyTheme(runtime.currentTarget.appearance);
  });
  const editorService = await getService(IEditorService);
  editorService.onDidActiveEditorChange(() => {
    void revealActiveFileInExplorer();
  });
}

export async function attachCodeWorkbench(
  parent: HTMLElement,
  target: CodeWorkbenchTarget,
): Promise<void> {
  const previous = runtime.currentTarget;
  runtime.currentTarget =
    previous && previous.cwd === target.cwd && previous.revealRequestId > target.revealRequestId
      ? previous
      : target;
  startIconThemeAssetRewrite(openVsxUnpkgProxyBase(target.httpBaseUrl));
  if (!runtime.hostElement) {
    runtime.hostElement = document.createElement("div");
    runtime.hostElement.dataset.vscodeHost = "";
    runtime.hostElement.style.height = "100%";
    runtime.hostElement.style.width = "100%";
  }
  runtime.hostElement.style.display = "block";
  runtime.hostElement.style.background = "var(--background)";
  parent.append(runtime.hostElement);
  if (!runtime.started) {
    runtime.started = startWorkbench(runtime.hostElement, target);
  }
  await runtime.started;
  if (runtime.initialized && !workbenchMounted()) {
    window.location.reload();
    return;
  }
  runtime.fileSystem?.setTarget(target.environmentId, target.cwd);
  await reinitializeWorkspace({ id: workspaceId(target.cwd), uri: URI.file(target.cwd) });
  const stored = await runEnvironmentRpc(
    target.environmentId,
    WS_METHODS.vscodeReadUserSettings,
    {},
  );
  if (stored.contents !== runtime.lastSavedSettings) {
    runtime.lastSavedSettings = stored.contents;
    await updateUserConfiguration(stored.contents);
  }
  await applyTheme(target.appearance);
  await ensureSidebarWidth();
  void syncLanguageClients(target.environmentId, target.cwd);
  await openTargetFile(runtime.currentTarget ?? target);
}

export async function openCodeWorkbenchFile(target: CodeWorkbenchTarget): Promise<void> {
  runtime.currentTarget = target;
  if (!runtime.initialized) return;
  await openTargetFile(target);
}

export function detachCodeWorkbench(parent: HTMLElement): void {
  if (runtime.hostElement && runtime.hostElement.parentElement === parent) {
    runtime.hostElement.remove();
  }
}
