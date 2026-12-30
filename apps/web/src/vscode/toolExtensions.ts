import {
  getService,
  IExtensionManagementServerService,
  IWorkbenchExtensionEnablementService,
  IWorkbenchExtensionManagementService,
} from "@codingame/monaco-vscode-api";
import { EnablementState } from "@codingame/monaco-vscode-api/vscode/vs/workbench/services/extensionManagement/common/extensionManagement";
import { isVsCodeToolExtensionId, VSCODE_TOOL_EXTENSION_IDS } from "@t3tools/contracts/vscode";

interface GalleryLike {
  readonly identifier?: { readonly id?: string };
  readonly manifest?: { readonly publisher?: string; readonly name?: string };
}

interface MutableManagement {
  canInstall: (extension: GalleryLike) => Promise<true | unknown>;
  getCompatibleVersion?: (
    extension: GalleryLike,
    sameVersion: boolean,
    includePreRelease: boolean,
    productVersion: unknown,
  ) => Promise<GalleryLike | null>;
  getInstallableExtensionManagementServers?: (manifest: {
    readonly publisher?: string;
    readonly name?: string;
  }) => unknown[];
}

/** Without a web kind, VS Code installs these but ignores their languages, grammars and settings. */
export const TOOL_EXTENSION_KINDS: Record<string, ["web"]> = Object.fromEntries(
  VSCODE_TOOL_EXTENSION_IDS.map((id) => [id, ["web"]]),
);

let watching = false;

export async function allowToolExtensionInstalls(): Promise<void> {
  const management = (await getService(
    IWorkbenchExtensionManagementService,
  )) as unknown as MutableManagement;
  const servers = await getService(IExtensionManagementServerService);
  const webServer = servers.webExtensionManagementServer;
  const originalCanInstall = management.canInstall.bind(management);
  management.canInstall = async (extension) => {
    const result = await originalCanInstall(extension);
    if (result === true || !isToolGalleryExtension(extension)) return result;
    return true;
  };

  if (webServer !== null) {
    const webManagement = webServer.extensionManagementService as unknown as MutableManagement;
    const originalWebCanInstall = webManagement.canInstall.bind(webManagement);
    webManagement.canInstall = async (extension) => {
      const result = await originalWebCanInstall(extension);
      if (result === true || !isToolGalleryExtension(extension)) return result;
      return true;
    };
    const originalCompatible = webManagement.getCompatibleVersion?.bind(webManagement);
    if (originalCompatible !== undefined) {
      webManagement.getCompatibleVersion = async (
        extension,
        sameVersion,
        includePreRelease,
        productVersion,
      ) => {
        const compatible = await originalCompatible(
          extension,
          sameVersion,
          includePreRelease,
          productVersion,
        );
        if (compatible !== null || !isToolGalleryExtension(extension)) return compatible;
        return extension;
      };
    }
  }

  const originalServers = management.getInstallableExtensionManagementServers?.bind(management);
  if (originalServers !== undefined && webServer !== null) {
    management.getInstallableExtensionManagementServers = (manifest) => {
      const installable = originalServers(manifest);
      if (installable.length > 0 || !isToolManifest(manifest)) return installable;
      return [webServer];
    };
  }
}

export async function listActiveToolExtensionIds(): Promise<string[]> {
  const management = await getService(IWorkbenchExtensionManagementService);
  const enablement = await getService(IWorkbenchExtensionEnablementService);
  const installed = await management.getInstalled();
  const ids: string[] = [];
  for (const extension of installed) {
    const id = extension.identifier.id;
    if (!isVsCodeToolExtensionId(id)) continue;
    const state = enablement.getEnablementState(extension);
    if (state === EnablementState.DisabledGlobally || state === EnablementState.DisabledWorkspace) {
      continue;
    }
    ids.push(id);
  }
  return ids.sort();
}

export async function watchToolExtensions(onChange: () => void): Promise<void> {
  if (watching) return;
  watching = true;
  const management = await getService(IWorkbenchExtensionManagementService);
  const enablement = await getService(IWorkbenchExtensionEnablementService);
  management.onDidInstallExtensions(() => onChange());
  management.onDidUninstallExtension(() => onChange());
  enablement.onEnablementChanged(() => onChange());
}

function isToolGalleryExtension(extension: GalleryLike): boolean {
  const id = extension.identifier?.id;
  if (id !== undefined && isVsCodeToolExtensionId(id)) return true;
  return isToolManifest(extension.manifest ?? {});
}

function isToolManifest(manifest: {
  readonly publisher?: string;
  readonly name?: string;
}): boolean {
  if (manifest.publisher === undefined || manifest.name === undefined) return false;
  return isVsCodeToolExtensionId(`${manifest.publisher}.${manifest.name}`);
}
