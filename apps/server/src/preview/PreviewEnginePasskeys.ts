import type { Page } from "playwright-core";

export const PREVIEW_ENGINE_PASSKEY_BINDING = "__t3PreviewPasskey";

export const previewEnginePasskeyScript = `(() => {
  if (typeof PublicKeyCredential !== "function") return;
  const container = CredentialsContainer.prototype;
  const invoke = window.${PREVIEW_ENGINE_PASSKEY_BINDING};
  if (typeof invoke !== "function") return;
  for (const name of ["create", "get"]) {
    container[name] = async function (options) {
      if (!options?.publicKey || options.mediation === "conditional") {
        throw new DOMException("The operation was not allowed.", "NotAllowedError");
      }
      const result = await invoke({ kind: name, publicKey: options.publicKey });
      if (!result || result.success !== true || !result.data) {
        throw new DOMException("The operation was not allowed.", result?.error || "NotAllowedError");
      }
      const fromB64 = (value) => {
        const binary = atob(String(value).replaceAll("-", "+").replaceAll("_", "/"));
        return Uint8Array.from(binary, (character) => character.charCodeAt(0)).buffer;
      };
      const data = result.data;
      const response = name === "create"
        ? {
            clientDataJSON: fromB64(data.clientDataJSON),
            attestationObject: fromB64(data.attestationObject),
            getTransports: () => data.transports ?? [],
            getAuthenticatorData: () => fromB64(data.authData),
            getPublicKey: () => data.publicKey ? fromB64(data.publicKey) : null,
            getPublicKeyAlgorithm: () => data.publicKeyAlgorithm ?? -7,
          }
        : {
            clientDataJSON: fromB64(data.clientDataJSON),
            authenticatorData: fromB64(data.authenticatorData),
            signature: fromB64(data.signature),
            userHandle: data.userHandle ? fromB64(data.userHandle) : null,
          };
      return {
        id: data.credentialId,
        rawId: fromB64(data.credentialId),
        type: "public-key",
        authenticatorAttachment: null,
        response,
        getClientExtensionResults: () => data.extensions ?? {},
      };
    };
  }
})()`;

export async function installPreviewEnginePasskeys(
  page: Page,
  ceremony: (input: { kind: "create" | "get"; publicKey: unknown }) => Promise<unknown>,
): Promise<void> {
  await page.exposeBinding(PREVIEW_ENGINE_PASSKEY_BINDING, async (_source, input) => {
    const request = input as { kind?: unknown; publicKey?: unknown };
    if (request.kind !== "create" && request.kind !== "get") {
      return { success: false, error: "NotAllowedError" };
    }
    return ceremony({ kind: request.kind, publicKey: request.publicKey });
  });
  await page.addInitScript(previewEnginePasskeyScript);
  await page.evaluate(previewEnginePasskeyScript).catch(() => undefined);
}

export const previewEngineOrigin = (url: string) => {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
};

export const previewEngineRpIdAllowed = (origin: string, rpId: string | undefined) => {
  try {
    const host = new URL(origin).hostname;
    const id = rpId ?? host;
    return host === id || host.endsWith(`.${id}`);
  } catch {
    return false;
  }
};
