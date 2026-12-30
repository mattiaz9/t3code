import * as Schema from "effect/Schema";
import { NonNegativeInt, TrimmedNonEmptyString } from "./baseSchemas.ts";

const VSCODE_PATH_MAX_LENGTH = 4096;
const VSCODE_SETTINGS_MAX_LENGTH = 256_000;
export const VSCODE_EDITOR_READ_MAX_BYTES = 8 * 1024 * 1024;

export const VsCodeUserSettings = Schema.Struct({
  contents: Schema.String.check(Schema.isMaxLength(VSCODE_SETTINGS_MAX_LENGTH)),
});
export type VsCodeUserSettings = typeof VsCodeUserSettings.Type;

export const VsCodeWorkspacePathInput = Schema.Struct({
  cwd: TrimmedNonEmptyString,
  relativePath: Schema.String.check(Schema.isMaxLength(VSCODE_PATH_MAX_LENGTH)),
});
export type VsCodeWorkspacePathInput = typeof VsCodeWorkspacePathInput.Type;

export const VsCodeWorkspaceRootInput = Schema.Struct({
  cwd: TrimmedNonEmptyString,
});
export type VsCodeWorkspaceRootInput = typeof VsCodeWorkspaceRootInput.Type;

/** Extensions whose install turns on a matching language server. The extension itself is not executed. */
export const VSCODE_TOOL_EXTENSION_IDS = [
  "oxc.oxc-vscode",
  "biomejs.biome",
  "dbaeumer.vscode-eslint",
  "esbenp.prettier-vscode",
  "dprint.dprint",
  "charliermarsh.ruff",
  "ms-python.black-formatter",
  "ms-dotnettools.csharp",
  "csharpier.csharpier-vscode",
  "redhat.java",
  "swiftlang.swift-vscode",
  "sswg.swift-lang",
  "fwcd.kotlin",
  "jetbrains.kotlin-server",
  "stylelint.vscode-stylelint",
  "astro-build.astro-vscode",
  "Vue.volar",
  "svelte.svelte-vscode",
  "unifiedjs.vscode-mdx",
  "bradlc.vscode-tailwindcss",
] as const;
export type VsCodeToolExtensionId = (typeof VSCODE_TOOL_EXTENSION_IDS)[number];

export function isVsCodeToolExtensionId(id: string): boolean {
  const normalized = id.toLowerCase();
  return VSCODE_TOOL_EXTENSION_IDS.some((known) => known.toLowerCase() === normalized);
}

export const VsCodeListLanguageServersInput = Schema.Struct({
  cwd: TrimmedNonEmptyString,
  extensionIds: Schema.optional(Schema.Array(TrimmedNonEmptyString)),
});
export type VsCodeListLanguageServersInput = typeof VsCodeListLanguageServersInput.Type;

export const VsCodeLanguageServer = Schema.Struct({
  id: TrimmedNonEmptyString,
  /** The VS Code extension this server stands in for, so settings can name it. */
  extensionId: Schema.optional(TrimmedNonEmptyString),
  languageIds: Schema.Array(TrimmedNonEmptyString),
});
export type VsCodeLanguageServer = typeof VsCodeLanguageServer.Type;

export const VsCodeLanguageServerList = Schema.Struct({
  servers: Schema.Array(VsCodeLanguageServer),
});
export type VsCodeLanguageServerList = typeof VsCodeLanguageServerList.Type;

export const VsCodeStatResult = Schema.Struct({
  kind: Schema.Literals(["file", "directory"]),
  byteLength: NonNegativeInt,
  mtimeMs: NonNegativeInt,
  ctimeMs: NonNegativeInt,
});
export type VsCodeStatResult = typeof VsCodeStatResult.Type;

export const VsCodeReadFileResult = Schema.Struct({
  contents: Schema.String,
  byteLength: NonNegativeInt,
});
export type VsCodeReadFileResult = typeof VsCodeReadFileResult.Type;

export const VsCodeWriteFileInput = Schema.Struct({
  cwd: TrimmedNonEmptyString,
  relativePath: TrimmedNonEmptyString.check(Schema.isMaxLength(VSCODE_PATH_MAX_LENGTH)),
  contents: Schema.String,
});
export type VsCodeWriteFileInput = typeof VsCodeWriteFileInput.Type;

export const VsCodeRenameInput = Schema.Struct({
  cwd: TrimmedNonEmptyString,
  fromRelativePath: TrimmedNonEmptyString.check(Schema.isMaxLength(VSCODE_PATH_MAX_LENGTH)),
  toRelativePath: TrimmedNonEmptyString.check(Schema.isMaxLength(VSCODE_PATH_MAX_LENGTH)),
  overwrite: Schema.Boolean,
});
export type VsCodeRenameInput = typeof VsCodeRenameInput.Type;

export const VsCodeOkResult = Schema.Struct({
  ok: Schema.Literal(true),
});
export type VsCodeOkResult = typeof VsCodeOkResult.Type;

export class VsCodeEditorError extends Schema.TaggedError<VsCodeEditorError>()(
  "VsCodeEditorError",
  {
    message: TrimmedNonEmptyString,
    cwd: Schema.optional(TrimmedNonEmptyString),
    relativePath: Schema.optional(Schema.String),
    cause: Schema.optional(Schema.Defect()),
  },
) {}
