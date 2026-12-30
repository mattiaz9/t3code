// oxlint-disable effecttsgo/node-builtin-import -- The fixture writes a temporary workspace binary.
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { describe, expect, it } from "vite-plus/test";

import {
  bundledTsserverPath,
  languageServerById,
  listAvailableLanguageServers,
} from "./languageServerCatalog.ts";

describe("languageServerCatalog", () => {
  it("always exposes the bundled Python, YAML, and TypeScript servers", () => {
    const ids = listAvailableLanguageServers("").map((server) => server.id);
    expect(ids).toContain("python");
    expect(ids).toContain("yaml");
    expect(ids).toContain("typescript");
    expect(languageServerById("missing", "")).toBeNull();
  });

  it("starts a workspace linter only after its extension is installed", () => {
    const cwd = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "t3-lsp-"));
    const binDir = NodePath.join(cwd, "node_modules", ".bin");
    NodeFS.mkdirSync(binDir, { recursive: true });
    const oxlint = NodePath.join(binDir, "oxlint");
    NodeFS.writeFileSync(oxlint, "#!/bin/sh\n");
    NodeFS.chmodSync(oxlint, 0o755);

    const withoutExtension = listAvailableLanguageServers({ cwd, pathEnv: "" }).map(
      (server) => server.id,
    );
    expect(withoutExtension).not.toContain("oxlint");

    const withExtension = listAvailableLanguageServers({
      cwd,
      pathEnv: "",
      extensionIds: ["oxc.oxc-vscode"],
    });
    expect(withExtension).toContainEqual(
      expect.objectContaining({ id: "oxlint", extensionId: "oxc.oxc-vscode" }),
    );
    expect(languageServerById("oxlint", { cwd, pathEnv: "" })?.command).toBe(oxlint);

    const effectTsgo = NodePath.join(binDir, "effect-tsgo");
    NodeFS.writeFileSync(effectTsgo, "#!/bin/sh\n");
    NodeFS.chmodSync(effectTsgo, 0o755);
    expect(languageServerById("oxlint", { cwd, pathEnv: "" })).toMatchObject({
      command: effectTsgo,
      args: ["oxlint", "--lsp"],
    });
  });

  it("resolves a classic tsserver.js for TypeScript 7 workspaces", () => {
    expect(bundledTsserverPath()).toMatch(/tsserver\.js$/);
  });
});
