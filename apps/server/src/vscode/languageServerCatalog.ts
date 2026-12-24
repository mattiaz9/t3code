// oxlint-disable effecttsgo/node-builtin-import -- PATH lookup is a synchronous X_OK scan.
import * as NodeFS from "node:fs";
import * as NodeModule from "node:module";
import * as NodePath from "node:path";

import "pyright/package.json" with { type: "json" };
import "typescript-language-server/package.json" with { type: "json" };
import "yaml-language-server/package.json" with { type: "json" };

export interface LanguageServerLaunch {
  readonly id: string;
  readonly languageIds: ReadonlyArray<string>;
  readonly command: string;
  readonly args: ReadonlyArray<string>;
}

const requireFromServer = NodeModule.createRequire(import.meta.url);

const BUNDLED_SERVERS = [
  {
    id: "python",
    languageIds: ["python"],
    resolve: () => requireFromServer.resolve("pyright/langserver.index.js"),
    args: ["--stdio"],
  },
  {
    id: "yaml",
    languageIds: ["yaml"],
    resolve: () => requireFromServer.resolve("yaml-language-server/bin/yaml-language-server"),
    args: ["--stdio"],
  },
  {
    id: "typescript",
    languageIds: ["typescript", "typescriptreact", "javascript", "javascriptreact"],
    resolve: () => requireFromServer.resolve("typescript-language-server/lib/cli.mjs"),
    args: ["--stdio"],
  },
] as const;

const PATH_SERVERS = [
  { id: "rust", languageIds: ["rust"], command: "rust-analyzer", args: [] },
  { id: "go", languageIds: ["go"], command: "gopls", args: [] },
  { id: "toml", languageIds: ["toml"], command: "taplo", args: ["lsp", "stdio"] },
  { id: "cpp", languageIds: ["c", "cpp"], command: "clangd", args: [] },
  { id: "lua", languageIds: ["lua"], command: "lua-language-server", args: [] },
  {
    id: "shell",
    languageIds: ["shellscript"],
    command: "bash-language-server",
    args: ["start"],
  },
] as const;

export function listAvailableLanguageServers(
  pathEnv: string | undefined = process.env.PATH,
): LanguageServerLaunch[] {
  const servers: LanguageServerLaunch[] = [];
  for (const server of BUNDLED_SERVERS) {
    try {
      const script = server.resolve();
      servers.push({
        id: server.id,
        languageIds: server.languageIds,
        command: process.execPath,
        args: [script, ...server.args],
      });
    } catch {
      // The bundled package is missing from this install.
    }
  }
  for (const server of PATH_SERVERS) {
    const command = findOnPath(server.command, pathEnv);
    if (command === null) continue;
    servers.push({
      id: server.id,
      languageIds: server.languageIds,
      command,
      args: server.args,
    });
  }
  return servers;
}

export function languageServerById(
  id: string,
  pathEnv: string | undefined = process.env.PATH,
): LanguageServerLaunch | null {
  return listAvailableLanguageServers(pathEnv).find((server) => server.id === id) ?? null;
}

function findOnPath(command: string, pathEnv: string | undefined): string | null {
  if (command.includes("/") || command.includes("\\")) {
    return NodeFS.existsSync(command) ? command : null;
  }
  for (const directory of (pathEnv ?? "").split(NodePath.delimiter)) {
    if (directory.length === 0) continue;
    const candidate = NodePath.join(directory, command);
    try {
      NodeFS.accessSync(candidate, NodeFS.constants.X_OK);
      return candidate;
    } catch {
      // Keep looking.
    }
  }
  return null;
}
