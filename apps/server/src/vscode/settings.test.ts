import { describe, expect, it } from "vite-plus/test";

import { mergeUserSettings, parseSettingsJson, VSCODE_DEFAULT_SETTINGS } from "./settings.ts";

describe("VS Code settings", () => {
  it("lets the user file override defaults and keeps comments", () => {
    const user = parseSettingsJson(`{
      // editor choices stay
      "editor.minimap.enabled": true,
      "editor.fontSize": 15
    }`);
    const merged = mergeUserSettings(VSCODE_DEFAULT_SETTINGS, user);
    expect(merged["editor.minimap.enabled"]).toBe(true);
    expect(merged["editor.fontSize"]).toBe(15);
    expect(merged["workbench.statusBar.visible"]).toBe(true);
  });
});
