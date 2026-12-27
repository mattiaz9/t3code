import type { PasskeyBackend } from "./PasskeyBackend.ts";
import type { PasskeyCeremonyResult } from "./PasskeyBridge.ts";

const notAllowed: PasskeyCeremonyResult = { success: false, error: "NotAllowedError" };

const rpIdAllowed = (origin: string, rpId: string | undefined) => {
  try {
    const host = new URL(origin).hostname;
    const id = rpId ?? host;
    return host === id || host.endsWith(`.${id}`);
  } catch {
    return false;
  }
};

const toBytes = (value: unknown): Buffer | null => {
  if (value instanceof ArrayBuffer) return Buffer.from(value);
  if (ArrayBuffer.isView(value)) {
    return Buffer.from(value.buffer, value.byteOffset, value.byteLength);
  }
  if (typeof value === "string") return Buffer.from(value, "base64url");
  return null;
};

const clientDataJSON = (
  type: "webauthn.create" | "webauthn.get",
  challenge: Buffer,
  origin: string,
) =>
  Buffer.from(
    JSON.stringify({
      type,
      challenge: challenge.toString("base64url"),
      origin,
      crossOrigin: false,
    }),
  );

const hwndFromHandle = (handle: Buffer) =>
  handle.length >= 8 ? handle.readBigUInt64LE(0) : BigInt(handle.readUInt32LE(0));

async function loadWebAuthn() {
  const koffi = await import("koffi");
  const webauthn = koffi.load("webauthn.dll");
  const ClientData = koffi.struct("WEBAUTHN_CLIENT_DATA", {
    dwVersion: "uint32",
    cbClientDataJSON: "uint32",
    pbClientDataJSON: "uint8_t *",
    pwszHashAlgId: "str16",
  });
  const Rp = koffi.struct("WEBAUTHN_RP_ENTITY_INFORMATION", {
    dwVersion: "uint32",
    pwszId: "str16",
    pwszName: "str16",
    pwszIcon: "str16",
  });
  const User = koffi.struct("WEBAUTHN_USER_ENTITY_INFORMATION", {
    dwVersion: "uint32",
    cbId: "uint32",
    pbId: "uint8_t *",
    pwszName: "str16",
    pwszDisplayName: "str16",
    pwszIcon: "str16",
  });
  const CoseParam = koffi.struct("WEBAUTHN_COSE_CREDENTIAL_PARAMETER", {
    dwVersion: "uint32",
    pwszCredentialType: "str16",
    lAlg: "int32",
  });
  const Credential = koffi.struct("WEBAUTHN_CREDENTIAL", {
    dwVersion: "uint32",
    cbId: "uint32",
    pbId: "uint8_t *",
    pwszCredentialType: "str16",
  });
  const Credentials = koffi.struct("WEBAUTHN_CREDENTIALS", {
    cCredentials: "uint32",
    pCredentials: koffi.pointer(Credential),
  });
  const Extensions = koffi.struct("WEBAUTHN_EXTENSIONS", {
    cExtensions: "uint32",
    pExtensions: "void *",
  });
  const MakeOptions = koffi.struct("WEBAUTHN_AUTHENTICATOR_MAKE_CREDENTIAL_OPTIONS", {
    dwVersion: "uint32",
    dwTimeoutMilliseconds: "uint32",
    CredentialList: Credentials,
    Extensions: Extensions,
    dwAuthenticatorAttachment: "uint32",
    bRequireResidentKey: "int32",
    dwUserVerificationRequirement: "uint32",
    dwAttestationConveyancePreference: "uint32",
    dwFlags: "uint32",
  });
  const GetOptions = koffi.struct("WEBAUTHN_AUTHENTICATOR_GET_ASSERTION_OPTIONS", {
    dwVersion: "uint32",
    dwTimeoutMilliseconds: "uint32",
    CredentialList: Credentials,
    Extensions: Extensions,
    dwAuthenticatorAttachment: "uint32",
    dwUserVerificationRequirement: "uint32",
    dwFlags: "uint32",
  });
  const CoseParams = koffi.struct("WEBAUTHN_COSE_CREDENTIAL_PARAMETERS", {
    cCredentialParameters: "uint32",
    pCredentialParameters: koffi.pointer(CoseParam),
  });
  const Attestation = koffi.struct("WEBAUTHN_CREDENTIAL_ATTESTATION", {
    dwVersion: "uint32",
    pwszFormatType: "str16",
    cbAuthenticatorData: "uint32",
    pbAuthenticatorData: "void *",
    cbAttestation: "uint32",
    pbAttestation: "void *",
    dwAttestationDecodeType: "uint32",
    pvAttestationDecode: "void *",
    cbAttestationObject: "uint32",
    pbAttestationObject: "void *",
    cbCredentialId: "uint32",
    pbCredentialId: "void *",
  });
  const Assertion = koffi.struct("WEBAUTHN_ASSERTION", {
    dwVersion: "uint32",
    cbAuthenticatorData: "uint32",
    pbAuthenticatorData: "void *",
    cbSignature: "uint32",
    pbSignature: "void *",
    Credential: Credential,
    cbUserId: "uint32",
    pbUserId: "void *",
  });
  return {
    koffi,
    Attestation,
    Assertion,
    makeCredential: webauthn.func("__stdcall", "WebAuthNAuthenticatorMakeCredential", "int32", [
      "uint64_t",
      koffi.pointer(Rp),
      koffi.pointer(User),
      koffi.pointer(CoseParams),
      koffi.pointer(ClientData),
      koffi.pointer(MakeOptions),
      koffi.out(koffi.pointer("void *")),
    ]),
    getAssertion: webauthn.func("__stdcall", "WebAuthNAuthenticatorGetAssertion", "int32", [
      "uint64_t",
      "str16",
      koffi.pointer(ClientData),
      koffi.pointer(GetOptions),
      koffi.out(koffi.pointer("void *")),
    ]),
    freeAttestation: webauthn.func("__stdcall", "WebAuthNFreeCredentialAttestation", "void", [
      "void *",
    ]),
    freeAssertion: webauthn.func("__stdcall", "WebAuthNFreeAssertion", "void", ["void *"]),
  };
}

const readPointerBytes = (koffi: typeof import("koffi"), pointer: unknown, size: number) => {
  if (!pointer || size <= 0) return Buffer.alloc(0);
  return Buffer.from(koffi.decode(pointer, "uint8_t", size) as Uint8Array);
};

/** Windows Hello / webauthn.dll path. Cancel and missing authenticators share NotAllowedError. */
export const winPasskeyBackend: PasskeyBackend = {
  create: async (publicKey, context) => {
    if (!rpIdAllowed(context.origin, publicKey.rp?.id)) {
      return { success: false, error: "SecurityError" };
    }
    const challenge = toBytes(publicKey.challenge);
    const userId = toBytes(publicKey.user?.id);
    if (!challenge || !userId) return { success: false, error: "TypeError" };
    try {
      const api = await loadWebAuthn();
      const json = clientDataJSON("webauthn.create", challenge, context.origin);
      const rpId = publicKey.rp?.id ?? new URL(context.origin).hostname;
      const attestationOut: [unknown] = [null];
      const status = api.makeCredential(
        hwndFromHandle(context.nativeWindowHandle),
        {
          dwVersion: 1,
          pwszId: rpId,
          pwszName: publicKey.rp?.name ?? rpId,
          pwszIcon: null,
        },
        {
          dwVersion: 1,
          cbId: userId.length,
          pbId: userId,
          pwszName: publicKey.user?.name ?? "user",
          pwszDisplayName: publicKey.user?.displayName ?? publicKey.user?.name ?? "user",
          pwszIcon: null,
        },
        {
          cCredentialParameters: 1,
          pCredentialParameters: [{ dwVersion: 1, pwszCredentialType: "public-key", lAlg: -7 }],
        },
        {
          dwVersion: 1,
          cbClientDataJSON: json.length,
          pbClientDataJSON: json,
          pwszHashAlgId: "SHA-256",
        },
        {
          dwVersion: 1,
          dwTimeoutMilliseconds: 60_000,
          CredentialList: { cCredentials: 0, pCredentials: null },
          Extensions: { cExtensions: 0, pExtensions: null },
          dwAuthenticatorAttachment: 0,
          bRequireResidentKey: 0,
          dwUserVerificationRequirement: 1,
          dwAttestationConveyancePreference: 0,
          dwFlags: 0,
        },
        attestationOut,
      );
      if (status !== 0 || !attestationOut[0]) return notAllowed;
      const attestation = api.koffi.decode(attestationOut[0], api.Attestation) as {
        cbAuthenticatorData: number;
        pbAuthenticatorData: unknown;
        cbAttestationObject: number;
        pbAttestationObject: unknown;
        cbCredentialId: number;
        pbCredentialId: unknown;
      };
      const credentialId = readPointerBytes(
        api.koffi,
        attestation.pbCredentialId,
        attestation.cbCredentialId,
      );
      const authData = readPointerBytes(
        api.koffi,
        attestation.pbAuthenticatorData,
        attestation.cbAuthenticatorData,
      );
      const attestationObject = readPointerBytes(
        api.koffi,
        attestation.pbAttestationObject,
        attestation.cbAttestationObject,
      );
      api.freeAttestation(attestationOut[0]);
      return {
        success: true,
        data: {
          credentialId: credentialId.toString("base64url"),
          clientDataJSON: json.toString("base64url"),
          attestationObject: attestationObject.toString("base64url"),
          authData: authData.toString("base64url"),
          publicKey: "",
          publicKeyAlgorithm: -7,
          transports: [],
          extensions: {},
        },
      };
    } catch {
      return notAllowed;
    }
  },
  get: async (publicKey, context) => {
    if (!rpIdAllowed(context.origin, publicKey.rpId)) {
      return { success: false, error: "SecurityError" };
    }
    const challenge = toBytes(publicKey.challenge);
    if (!challenge) return { success: false, error: "TypeError" };
    try {
      const api = await loadWebAuthn();
      const json = clientDataJSON("webauthn.get", challenge, context.origin);
      const rpId = publicKey.rpId ?? new URL(context.origin).hostname;
      const assertionOut: [unknown] = [null];
      const status = api.getAssertion(
        hwndFromHandle(context.nativeWindowHandle),
        rpId,
        {
          dwVersion: 1,
          cbClientDataJSON: json.length,
          pbClientDataJSON: json,
          pwszHashAlgId: "SHA-256",
        },
        {
          dwVersion: 1,
          dwTimeoutMilliseconds: 60_000,
          CredentialList: { cCredentials: 0, pCredentials: null },
          Extensions: { cExtensions: 0, pExtensions: null },
          dwAuthenticatorAttachment: 0,
          dwUserVerificationRequirement: 1,
          dwFlags: 0,
        },
        assertionOut,
      );
      if (status !== 0 || !assertionOut[0]) return notAllowed;
      const assertion = api.koffi.decode(assertionOut[0], api.Assertion) as {
        cbAuthenticatorData: number;
        pbAuthenticatorData: unknown;
        cbSignature: number;
        pbSignature: unknown;
        Credential: { cbId: number; pbId: unknown };
        cbUserId: number;
        pbUserId: unknown;
      };
      const credentialId = readPointerBytes(
        api.koffi,
        assertion.Credential.pbId,
        assertion.Credential.cbId,
      );
      const authData = readPointerBytes(
        api.koffi,
        assertion.pbAuthenticatorData,
        assertion.cbAuthenticatorData,
      );
      const signature = readPointerBytes(api.koffi, assertion.pbSignature, assertion.cbSignature);
      const userHandle = readPointerBytes(api.koffi, assertion.pbUserId, assertion.cbUserId);
      api.freeAssertion(assertionOut[0]);
      return {
        success: true,
        data: {
          credentialId: credentialId.toString("base64url"),
          clientDataJSON: json.toString("base64url"),
          authenticatorData: authData.toString("base64url"),
          signature: signature.toString("base64url"),
          userHandle: userHandle.toString("base64url"),
          extensions: {},
        },
      };
    } catch {
      return notAllowed;
    }
  },
};
