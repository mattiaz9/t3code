import { describe, expect, it } from "vite-plus/test";

import { previewEngineOrigin, previewEngineRpIdAllowed } from "./PreviewEnginePasskeys.ts";

describe("PreviewEnginePasskeys", () => {
  it("takes origin from the committed URL and rejects a mismatched rpId", () => {
    expect(previewEngineOrigin("https://login.example.test/path")).toBe(
      "https://login.example.test",
    );
    expect(previewEngineRpIdAllowed("https://login.example.test", "example.test")).toBe(true);
    expect(previewEngineRpIdAllowed("https://login.example.test", "evil.test")).toBe(false);
  });
});
