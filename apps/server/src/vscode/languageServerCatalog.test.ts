import { describe, expect, it } from "vite-plus/test";

import { languageServerById, listAvailableLanguageServers } from "./languageServerCatalog.ts";

describe("languageServerCatalog", () => {
  it("always exposes the bundled Python, YAML, and TypeScript servers", () => {
    const ids = listAvailableLanguageServers("").map((server) => server.id);
    expect(ids).toContain("python");
    expect(ids).toContain("yaml");
    expect(ids).toContain("typescript");
    expect(languageServerById("missing", "")).toBeNull();
  });
});
