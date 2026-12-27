import { describe, expect, it } from "vite-plus/test";

import { winPasskeyBackend } from "./PasskeyBackendWin.ts";

describe("winPasskeyBackend", () => {
  it("rejects a mismatched rpId and maps a missing authenticator to NotAllowedError", async () => {
    const context = { origin: "https://login.example.test", nativeWindowHandle: Buffer.alloc(0) };
    await expect(
      winPasskeyBackend.get({ rpId: "evil.test" } as PublicKeyCredentialRequestOptions, context),
    ).resolves.toEqual({ success: false, error: "SecurityError" });
    await expect(
      winPasskeyBackend.get(
        {
          rpId: "example.test",
          challenge: new Uint8Array([1]),
        } as PublicKeyCredentialRequestOptions,
        context,
      ),
    ).resolves.toEqual({ success: false, error: "NotAllowedError" });
  });
});
