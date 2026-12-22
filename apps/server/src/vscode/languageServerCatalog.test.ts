import { describe, expect, it } from "vite-plus/test";

import { languageServerById, listAvailableLanguageServers } from "./languageServerCatalog.ts";

describe("languageServerCatalog", () => {
  it("always exposes the bundled Python and YAML servers", () => {
    const ids = listAvailableLanguageServers("").map((server) => server.id);
    expect(ids).toContain("python");
    expect(ids).toContain("yaml");
    expect(languageServerById("missing", "")).toBeNull();
  });
});
