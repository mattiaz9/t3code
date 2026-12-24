import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { WS_METHODS } from "@t3tools/contracts/rpc";
import {
  FileChangeType,
  FileSystemProviderCapabilities,
  FileSystemProviderError,
  FileSystemProviderErrorCode,
  FileType,
  type IFileDeleteOptions,
  type IFileOverwriteOptions,
  type IFileSystemProviderWithFileReadWriteCapability,
  type IFileWriteOptions,
  type IStat,
} from "@codingame/monaco-vscode-api/vscode/vs/platform/files/common/files";
import { Emitter, Event } from "@codingame/monaco-vscode-api/vscode/vs/base/common/event";
import {
  Disposable,
  type IDisposable,
} from "@codingame/monaco-vscode-api/vscode/vs/base/common/lifecycle";
import type { URI } from "@codingame/monaco-vscode-api/vscode/vs/base/common/uri";

import { runEnvironmentRpc } from "./rpc";

export class WorkspaceFileSystemProvider
  extends Disposable
  implements IFileSystemProviderWithFileReadWriteCapability
{
  readonly capabilities =
    FileSystemProviderCapabilities.FileReadWrite | FileSystemProviderCapabilities.PathCaseSensitive;
  readonly onDidChangeCapabilities = Event.None;
  private readonly changeEmitter = this._register(
    new Emitter<readonly { type: FileChangeType; resource: URI }[]>(),
  );
  readonly onDidChangeFile = this.changeEmitter.event;

  constructor(
    private environmentId: EnvironmentId,
    private cwd: string,
  ) {
    super();
  }

  setTarget(environmentId: EnvironmentId, cwd: string): void {
    this.environmentId = environmentId;
    this.cwd = cwd;
  }

  watch(): IDisposable {
    return Disposable.None;
  }

  async stat(resource: URI): Promise<IStat> {
    const relativePath = this.relativePath(resource);
    const result = await runEnvironmentRpc(this.environmentId, WS_METHODS.vscodeStat, {
      cwd: this.cwd,
      relativePath,
    });
    if (result === null) {
      throw FileSystemProviderError.create(
        "File not found",
        FileSystemProviderErrorCode.FileNotFound,
      );
    }
    return {
      type: result.kind === "directory" ? FileType.Directory : FileType.File,
      ctime: result.ctimeMs,
      mtime: result.mtimeMs,
      size: result.byteLength,
    };
  }

  async readdir(resource: URI): Promise<[string, FileType][]> {
    const relativePath = this.relativePath(resource);
    const result = await runEnvironmentRpc(this.environmentId, WS_METHODS.projectsListEntries, {
      cwd: this.cwd,
      directoryPath: relativePath,
    });
    return result.entries.map((entry) => {
      const name = entry.path.split("/").at(-1) ?? entry.path;
      return [name, entry.kind === "directory" ? FileType.Directory : FileType.File];
    });
  }

  async readFile(resource: URI): Promise<Uint8Array> {
    const relativePath = this.relativePath(resource);
    try {
      const result = await runEnvironmentRpc(this.environmentId, WS_METHODS.vscodeReadFile, {
        cwd: this.cwd,
        relativePath,
      });
      return new TextEncoder().encode(result.contents);
    } catch (cause) {
      throw FileSystemProviderError.create(
        cause instanceof Error ? cause.message : "File not found",
        FileSystemProviderErrorCode.FileNotFound,
      );
    }
  }

  async writeFile(resource: URI, content: Uint8Array, _opts: IFileWriteOptions): Promise<void> {
    const relativePath = this.relativePath(resource);
    await runEnvironmentRpc(this.environmentId, WS_METHODS.vscodeWriteFile, {
      cwd: this.cwd,
      relativePath,
      contents: new TextDecoder().decode(content),
    });
    this.changeEmitter.fire([{ type: FileChangeType.UPDATED, resource }]);
  }

  async mkdir(resource: URI): Promise<void> {
    const relativePath = this.relativePath(resource);
    await runEnvironmentRpc(this.environmentId, WS_METHODS.vscodeMkdir, {
      cwd: this.cwd,
      relativePath,
    });
    this.changeEmitter.fire([{ type: FileChangeType.ADDED, resource }]);
  }

  async delete(resource: URI, _opts: IFileDeleteOptions): Promise<void> {
    const relativePath = this.relativePath(resource);
    await runEnvironmentRpc(this.environmentId, WS_METHODS.vscodeDelete, {
      cwd: this.cwd,
      relativePath,
    });
    this.changeEmitter.fire([{ type: FileChangeType.DELETED, resource }]);
  }

  async rename(from: URI, to: URI, opts: IFileOverwriteOptions): Promise<void> {
    await runEnvironmentRpc(this.environmentId, WS_METHODS.vscodeRename, {
      cwd: this.cwd,
      fromRelativePath: this.relativePath(from),
      toRelativePath: this.relativePath(to),
      overwrite: opts.overwrite,
    });
    this.changeEmitter.fire([
      { type: FileChangeType.DELETED, resource: from },
      { type: FileChangeType.ADDED, resource: to },
    ]);
  }

  relativePath(resource: URI): string {
    const absolute = resource.fsPath.replaceAll("\\", "/");
    const root = this.cwd.replaceAll("\\", "/").replace(/\/+$/, "");
    if (absolute === root) return "";
    const prefix = `${root}/`;
    if (absolute.startsWith(prefix)) return absolute.slice(prefix.length);
    if (absolute.toLowerCase().startsWith(prefix.toLowerCase())) {
      return absolute.slice(prefix.length);
    }
    return relativePathFromRoot(root, absolute);
  }
}

function relativePathFromRoot(root: string, absolute: string): string {
  const rootParts = root.split("/").filter((part) => part.length > 0);
  const absoluteParts = absolute.split("/").filter((part) => part.length > 0);
  let index = 0;
  while (
    index < rootParts.length &&
    index < absoluteParts.length &&
    rootParts[index]!.toLowerCase() === absoluteParts[index]!.toLowerCase()
  ) {
    index += 1;
  }
  const up = rootParts.length - index;
  return [...Array.from({ length: up }, () => ".."), ...absoluteParts.slice(index)].join("/");
}
