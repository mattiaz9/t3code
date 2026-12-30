// oxlint-disable effecttsgo/node-builtin-import -- Tool lookup walks the workspace and PATH.
import * as NodeFS from "node:fs";
import * as NodeModule from "node:module";
import * as NodePath from "node:path";
import * as NodeSea from "node:sea";

import type { LanguageServerLaunch } from "./languageServerCatalog.ts";

interface ToolCommand {
  readonly bin: string;
  readonly args: ReadonlyArray<string>;
}

interface ToolServerSpec {
  readonly id: string;
  readonly extensionIds: ReadonlyArray<string>;
  readonly languageIds: ReadonlyArray<string>;
  readonly commands: ReadonlyArray<ToolCommand>;
  readonly formatter?: "prettier" | "black" | "csharpier";
  /** Used when the workspace and PATH have none of `commands`. */
  readonly bundledScript?: string;
}

const requireFromServer = NodeModule.createRequire(import.meta.url);

const JS_TS = ["javascript", "javascriptreact", "typescript", "typescriptreact"] as const;

const WEB_STYLE = ["css", "scss", "less", "html"] as const;

const TOOL_SERVERS: ReadonlyArray<ToolServerSpec> = [
  {
    id: "oxlint",
    extensionIds: ["oxc.oxc-vscode"],
    languageIds: [...JS_TS, "vue", "astro", "svelte"],
    commands: [
      { bin: "oxlint", args: ["--lsp"] },
      { bin: "vp", args: ["lint", "--lsp"] },
    ],
  },
  {
    id: "oxfmt",
    extensionIds: ["oxc.oxc-vscode"],
    languageIds: [
      ...JS_TS,
      "json",
      "jsonc",
      ...WEB_STYLE,
      "vue",
      "astro",
      "svelte",
      "markdown",
      "mdx",
      "yaml",
      "toml",
      "graphql",
    ],
    commands: [
      { bin: "oxfmt", args: ["--lsp"] },
      { bin: "vp", args: ["fmt", "--lsp"] },
    ],
  },
  {
    id: "biome",
    extensionIds: ["biomejs.biome"],
    languageIds: [...JS_TS, "json", "jsonc", ...WEB_STYLE, "vue", "astro", "svelte"],
    commands: [{ bin: "biome", args: ["lsp-proxy"] }],
  },
  {
    id: "eslint",
    extensionIds: ["dbaeumer.vscode-eslint"],
    languageIds: [...JS_TS, "vue", "svelte", "html", "markdown"],
    commands: [{ bin: "vscode-eslint-language-server", args: ["--stdio"] }],
  },
  {
    id: "prettier",
    extensionIds: ["esbenp.prettier-vscode"],
    languageIds: [
      ...JS_TS,
      "json",
      "jsonc",
      ...WEB_STYLE,
      "vue",
      "astro",
      "svelte",
      "markdown",
      "mdx",
      "yaml",
      "graphql",
    ],
    commands: [{ bin: "prettier", args: [] }],
    formatter: "prettier",
  },
  {
    id: "dprint",
    extensionIds: ["dprint.dprint"],
    languageIds: [...JS_TS, "json", "jsonc", "markdown", "toml"],
    commands: [{ bin: "dprint", args: ["lsp"] }],
  },
  {
    id: "ruff",
    extensionIds: ["charliermarsh.ruff"],
    languageIds: ["python"],
    commands: [{ bin: "ruff", args: ["server"] }],
  },
  {
    id: "black",
    extensionIds: ["ms-python.black-formatter"],
    languageIds: ["python"],
    commands: [{ bin: "black", args: [] }],
    formatter: "black",
  },
  {
    id: "csharp",
    extensionIds: ["ms-dotnettools.csharp"],
    languageIds: ["csharp"],
    commands: [
      { bin: "csharp-ls", args: [] },
      { bin: "omnisharp", args: ["--languageserver"] },
    ],
  },
  {
    id: "csharpier",
    extensionIds: ["csharpier.csharpier-vscode"],
    languageIds: ["csharp"],
    commands: [{ bin: "csharpier", args: [] }],
    formatter: "csharpier",
  },
  {
    id: "java",
    extensionIds: ["redhat.java"],
    languageIds: ["java"],
    commands: [{ bin: "jdtls", args: [] }],
  },
  {
    id: "swift",
    extensionIds: ["swiftlang.swift-vscode", "sswg.swift-lang"],
    languageIds: ["swift"],
    commands: [{ bin: "sourcekit-lsp", args: [] }],
  },
  {
    id: "kotlin",
    extensionIds: ["fwcd.kotlin", "jetbrains.kotlin-server"],
    languageIds: ["kotlin"],
    commands: [
      { bin: "kotlin-language-server", args: [] },
      { bin: "kotlin-lsp", args: ["--stdio"] },
    ],
  },
  {
    id: "stylelint",
    extensionIds: ["stylelint.vscode-stylelint"],
    languageIds: ["css", "scss", "less"],
    commands: [
      { bin: "stylelint-language-server", args: ["--stdio"] },
      { bin: "stylelint-lsp", args: ["--stdio"] },
    ],
  },
  {
    id: "astro",
    extensionIds: ["astro-build.astro-vscode"],
    languageIds: ["astro"],
    commands: [{ bin: "astro-ls", args: ["--stdio"] }],
  },
  {
    id: "vue",
    extensionIds: ["Vue.volar"],
    languageIds: ["vue"],
    commands: [{ bin: "vue-language-server", args: ["--stdio"] }],
  },
  {
    id: "svelte",
    extensionIds: ["svelte.svelte-vscode"],
    languageIds: ["svelte"],
    commands: [{ bin: "svelteserver", args: ["--stdio"] }],
  },
  {
    // Highlighting comes from the extension itself; the server only adds heading and link features.
    id: "mdx",
    extensionIds: ["unifiedjs.vscode-mdx"],
    languageIds: ["mdx"],
    commands: [{ bin: "mdx-language-server", args: ["--stdio"] }],
  },
  {
    id: "tailwindcss",
    extensionIds: ["bradlc.vscode-tailwindcss"],
    languageIds: [
      ...JS_TS,
      ...WEB_STYLE,
      "tailwindcss",
      "vue",
      "astro",
      "svelte",
      "markdown",
      "mdx",
      "php",
      "handlebars",
      "razor",
    ],
    commands: [{ bin: "tailwindcss-language-server", args: ["--stdio"] }],
    bundledScript: "@tailwindcss/language-server/bin/tailwindcss-language-server",
  },
];

export function listToolLanguageServers(input: {
  readonly cwd?: string;
  readonly pathEnv?: string;
  readonly extensionIds?: ReadonlyArray<string>;
}): LanguageServerLaunch[] {
  const enabled = new Set((input.extensionIds ?? []).map((id) => id.toLowerCase()));
  const servers: LanguageServerLaunch[] = [];
  for (const spec of TOOL_SERVERS) {
    const extensionId = spec.extensionIds.find((id) => enabled.has(id.toLowerCase()));
    if (extensionId === undefined) continue;
    const launch = resolveToolServer(spec, input.cwd, input.pathEnv);
    if (launch !== null) servers.push({ ...launch, extensionId });
  }
  return servers;
}

export function toolLanguageServerById(
  id: string,
  input: { readonly cwd?: string; readonly pathEnv?: string },
): LanguageServerLaunch | null {
  const spec = TOOL_SERVERS.find((server) => server.id === id);
  if (spec === undefined) return null;
  return resolveToolServer(spec, input.cwd, input.pathEnv ?? process.env.PATH);
}

function resolveToolServer(
  spec: ToolServerSpec,
  cwd: string | undefined,
  pathEnv: string | undefined,
): LanguageServerLaunch | null {
  for (const command of spec.commands) {
    const binary = findToolCommand(command.bin, cwd, pathEnv);
    if (binary === null) continue;
    if (spec.formatter !== undefined) {
      if (spec.formatter === "csharpier" && command.bin === "dotnet") {
        return formatterLaunch(spec, "dotnet", binary);
      }
      return formatterLaunch(spec, spec.formatter, binary);
    }
    // Configs with Effect rules fail to parse in stock Oxlint, so prefer the project's patched build.
    const effectLauncher =
      spec.id === "oxlint" ? findToolCommand("effect-tsgo", cwd, undefined) : null;
    return {
      id: spec.id,
      languageIds: spec.languageIds,
      command: effectLauncher ?? binary,
      args: effectLauncher === null ? command.args : [command.bin, ...command.args],
    };
  }
  if (spec.bundledScript !== undefined) {
    try {
      return {
        id: spec.id,
        languageIds: spec.languageIds,
        command: process.execPath,
        args: [requireFromServer.resolve(spec.bundledScript), "--stdio"],
      };
    } catch {
      // The bundled package is missing from this install.
    }
  }
  return null;
}

function formatterLaunch(
  spec: ToolServerSpec,
  tool: "prettier" | "black" | "csharpier" | "dotnet",
  binary: string,
): LanguageServerLaunch {
  const formatterArgs = NodeSea.isSea()
    ? ["__vscode-formatter-server", tool, binary]
    : [process.argv[1] ?? "", "__vscode-formatter-server", tool, binary];
  return {
    id: spec.id,
    languageIds: spec.languageIds,
    command: process.execPath,
    args: formatterArgs,
  };
}

function findToolCommand(
  command: string,
  cwd: string | undefined,
  pathEnv: string | undefined,
): string | null {
  if (cwd !== undefined && cwd.length > 0) {
    let directory = NodePath.resolve(cwd);
    for (;;) {
      const local = executableIn(NodePath.join(directory, "node_modules", ".bin"), command);
      if (local !== null) return local;
      const venv = executableIn(NodePath.join(directory, ".venv", "bin"), command);
      if (venv !== null) return venv;
      const parent = NodePath.dirname(directory);
      if (parent === directory) break;
      directory = parent;
    }
  }
  for (const directory of (pathEnv ?? "").split(NodePath.delimiter)) {
    if (directory.length === 0) continue;
    const found = executableIn(directory, command);
    if (found !== null) return found;
  }
  return null;
}

function executableIn(directory: string, command: string): string | null {
  const candidate = NodePath.join(directory, command);
  try {
    NodeFS.accessSync(candidate, NodeFS.constants.X_OK);
    return candidate;
  } catch {
    return null;
  }
}
