import {
  VSCODE_EDITOR_READ_MAX_BYTES,
  VsCodeEditorError,
  type VsCodeReadFileResult,
  type VsCodeRenameInput,
  type VsCodeStatResult,
  type VsCodeUserSettings,
  type VsCodeWorkspacePathInput,
  type VsCodeWriteFileInput,
} from "@t3tools/contracts/vscode";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";

import * as ServerConfig from "../config.ts";
import * as KnownWorkspaces from "../workspace/KnownWorkspaces.ts";
import * as WorkspacePaths from "../workspace/WorkspacePaths.ts";
import { parseSettingsJson } from "./settings.ts";

export class VsCodeEditor extends Context.Service<
  VsCodeEditor,
  {
    readonly readUserSettings: () => Effect.Effect<VsCodeUserSettings, VsCodeEditorError>;
    readonly writeUserSettings: (
      input: VsCodeUserSettings,
    ) => Effect.Effect<VsCodeUserSettings, VsCodeEditorError>;
    readonly stat: (
      input: VsCodeWorkspacePathInput,
    ) => Effect.Effect<VsCodeStatResult | null, VsCodeEditorError>;
    readonly readFile: (
      input: VsCodeWorkspacePathInput,
    ) => Effect.Effect<VsCodeReadFileResult, VsCodeEditorError>;
    readonly writeFile: (input: VsCodeWriteFileInput) => Effect.Effect<void, VsCodeEditorError>;
    readonly mkdir: (input: VsCodeWorkspacePathInput) => Effect.Effect<void, VsCodeEditorError>;
    readonly delete: (input: VsCodeWorkspacePathInput) => Effect.Effect<void, VsCodeEditorError>;
    readonly rename: (input: VsCodeRenameInput) => Effect.Effect<void, VsCodeEditorError>;
  }
>()("t3/vscode/VsCodeEditor") {}

const fail = (message: string, extra?: { cwd?: string; relativePath?: string; cause?: unknown }) =>
  new VsCodeEditorError({
    message,
    ...(extra?.cwd === undefined ? {} : { cwd: extra.cwd }),
    ...(extra?.relativePath === undefined ? {} : { relativePath: extra.relativePath }),
    ...(extra?.cause === undefined ? {} : { cause: extra.cause }),
  });

const make = Effect.gen(function* () {
  const config = yield* ServerConfig.ServerConfig;
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const workspacePaths = yield* WorkspacePaths.WorkspacePaths;
  const knownWorkspaces = yield* KnownWorkspaces.KnownWorkspaces;
  const settingsDir = path.join(config.stateDir, "vscode");
  const settingsPath = path.join(settingsDir, "settings.json");

  const resolvePath = Effect.fn("VsCodeEditor.resolvePath")(function* (
    cwd: string,
    relativePath: string,
  ) {
    yield* knownWorkspaces
      .assertContains(cwd)
      .pipe(Effect.mapError((cause) => fail("The workspace is not available.", { cwd, cause })));
    if (relativePath === "" || relativePath === ".") {
      const root = yield* workspacePaths
        .normalizeWorkspaceRoot(cwd)
        .pipe(
          Effect.mapError((cause) =>
            fail("The workspace folder could not be opened.", { cwd, cause }),
          ),
        );
      return { absolutePath: root, relativePath: "" };
    }
    return yield* workspacePaths
      .resolveRelativePathWithinRoot({ workspaceRoot: cwd, relativePath })
      .pipe(
        Effect.mapError((cause) =>
          fail("The path is outside the workspace.", { cwd, relativePath, cause }),
        ),
      );
  });

  const resolveReadablePath = Effect.fn("VsCodeEditor.resolveReadablePath")(function* (
    cwd: string,
    relativePath: string,
  ) {
    const resolved = yield* resolvePath(cwd, relativePath).pipe(Effect.option);
    if (resolved._tag === "Some") return resolved.value;
    yield* knownWorkspaces
      .assertContains(cwd)
      .pipe(Effect.mapError((cause) => fail("The workspace is not available.", { cwd, cause })));
    if (relativePath.length === 0 || relativePath === ".") {
      return yield* fail("The path is outside the workspace.", { cwd, relativePath });
    }
    const root = yield* workspacePaths
      .normalizeWorkspaceRoot(cwd)
      .pipe(
        Effect.mapError((cause) =>
          fail("The workspace folder could not be opened.", { cwd, cause }),
        ),
      );
    const absolutePath = path.isAbsolute(relativePath)
      ? path.normalize(relativePath)
      : path.resolve(root, relativePath);
    return { absolutePath, relativePath };
  });

  const readUserSettings: VsCodeEditor["Service"]["readUserSettings"] = Effect.fn(
    "VsCodeEditor.readUserSettings",
  )(function* () {
    const exists = yield* fileSystem.exists(settingsPath).pipe(Effect.orElseSucceed(() => false));
    if (!exists) return { contents: "{}\n" };
    const contents = yield* fileSystem
      .readFileString(settingsPath)
      .pipe(Effect.mapError((cause) => fail("User settings could not be read.", { cause })));
    return { contents };
  });

  const writeUserSettings: VsCodeEditor["Service"]["writeUserSettings"] = Effect.fn(
    "VsCodeEditor.writeUserSettings",
  )(function* (input) {
    yield* Effect.try({
      try: () => parseSettingsJson(input.contents),
      catch: (cause) => fail("User settings must be a JSON object.", { cause }),
    });
    yield* fileSystem
      .makeDirectory(settingsDir, { recursive: true })
      .pipe(Effect.mapError((cause) => fail("User settings could not be saved.", { cause })));
    yield* fileSystem
      .writeFileString(settingsPath, input.contents)
      .pipe(Effect.mapError((cause) => fail("User settings could not be saved.", { cause })));
    return input;
  });

  const stat: VsCodeEditor["Service"]["stat"] = Effect.fn("VsCodeEditor.stat")(function* (input) {
    const target = yield* resolveReadablePath(input.cwd, input.relativePath);
    const info = yield* fileSystem.stat(target.absolutePath).pipe(Effect.option);
    if (info._tag === "None") return null;
    const kind =
      info.value.type === "Directory" ? "directory" : info.value.type === "File" ? "file" : null;
    if (kind === null) return null;
    return {
      kind,
      byteLength: Number(info.value.size),
      mtimeMs: info.value.mtime._tag === "Some" ? info.value.mtime.value.getTime() : 0,
      ctimeMs: info.value.birthtime._tag === "Some" ? info.value.birthtime.value.getTime() : 0,
    };
  });

  const readFile: VsCodeEditor["Service"]["readFile"] = Effect.fn("VsCodeEditor.readFile")(
    function* (input) {
      if (input.relativePath === "" || input.relativePath === ".") {
        return yield* fail("A folder cannot be opened as a file.", input);
      }
      const target = yield* resolveReadablePath(input.cwd, input.relativePath);
      const info = yield* fileSystem
        .stat(target.absolutePath)
        .pipe(Effect.mapError((cause) => fail("The file could not be read.", { ...input, cause })));
      if (info.type !== "File") {
        return yield* fail("The path is not a file.", input);
      }
      if (Number(info.size) > VSCODE_EDITOR_READ_MAX_BYTES) {
        return yield* fail("The file is too large to open in the editor.", input);
      }
      const bytes = yield* fileSystem
        .readFile(target.absolutePath)
        .pipe(Effect.mapError((cause) => fail("The file could not be read.", { ...input, cause })));
      if (bytes.includes(0)) {
        return yield* fail("The file is binary and cannot be opened as text.", input);
      }
      const contents = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
      return { contents, byteLength: bytes.byteLength };
    },
  );

  const writeFile: VsCodeEditor["Service"]["writeFile"] = Effect.fn("VsCodeEditor.writeFile")(
    function* (input) {
      const target = yield* resolvePath(input.cwd, input.relativePath);
      yield* fileSystem
        .makeDirectory(path.dirname(target.absolutePath), { recursive: true })
        .pipe(
          Effect.mapError((cause) => fail("The file could not be saved.", { ...input, cause })),
        );
      yield* fileSystem
        .writeFileString(target.absolutePath, input.contents)
        .pipe(
          Effect.mapError((cause) => fail("The file could not be saved.", { ...input, cause })),
        );
    },
  );

  const mkdir: VsCodeEditor["Service"]["mkdir"] = Effect.fn("VsCodeEditor.mkdir")(
    function* (input) {
      if (input.relativePath === "" || input.relativePath === ".") {
        return yield* fail("The workspace folder already exists.", input);
      }
      const target = yield* resolvePath(input.cwd, input.relativePath);
      yield* fileSystem
        .makeDirectory(target.absolutePath, { recursive: true })
        .pipe(
          Effect.mapError((cause) => fail("The folder could not be created.", { ...input, cause })),
        );
    },
  );

  const remove: VsCodeEditor["Service"]["delete"] = Effect.fn("VsCodeEditor.delete")(
    function* (input) {
      if (input.relativePath === "" || input.relativePath === ".") {
        return yield* fail("The workspace folder cannot be deleted.", input);
      }
      const target = yield* resolvePath(input.cwd, input.relativePath);
      yield* fileSystem
        .remove(target.absolutePath, { recursive: true })
        .pipe(
          Effect.mapError((cause) => fail("The path could not be deleted.", { ...input, cause })),
        );
    },
  );

  const rename: VsCodeEditor["Service"]["rename"] = Effect.fn("VsCodeEditor.rename")(
    function* (input) {
      const from = yield* resolvePath(input.cwd, input.fromRelativePath);
      const to = yield* resolvePath(input.cwd, input.toRelativePath);
      if (!input.overwrite) {
        const exists = yield* fileSystem
          .exists(to.absolutePath)
          .pipe(Effect.orElseSucceed(() => false));
        if (exists) {
          return yield* fail("The destination already exists.", {
            cwd: input.cwd,
            relativePath: input.toRelativePath,
          });
        }
      }
      yield* fileSystem.makeDirectory(path.dirname(to.absolutePath), { recursive: true }).pipe(
        Effect.mapError((cause) =>
          fail("The path could not be renamed.", {
            cwd: input.cwd,
            relativePath: input.fromRelativePath,
            cause,
          }),
        ),
      );
      yield* fileSystem.rename(from.absolutePath, to.absolutePath).pipe(
        Effect.mapError((cause) =>
          fail("The path could not be renamed.", {
            cwd: input.cwd,
            relativePath: input.fromRelativePath,
            cause,
          }),
        ),
      );
    },
  );

  return {
    readUserSettings,
    writeUserSettings,
    stat,
    readFile,
    writeFile,
    mkdir,
    delete: remove,
    rename,
  };
});

export const layer = Layer.effect(VsCodeEditor, make);
