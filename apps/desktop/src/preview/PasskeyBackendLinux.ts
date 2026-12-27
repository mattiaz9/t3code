// oxlint-disable effecttsgo/node-builtin-import -- Linux FIDO2 devices are reached through libfido2.
import * as NodeCrypto from "node:crypto";

import type { PasskeyBackend } from "./PasskeyBackend.ts";
import type { PasskeyCeremonyResult } from "./PasskeyBridge.ts";

const notAllowed: PasskeyCeremonyResult = { success: false, error: "NotAllowedError" };
const COSE_ES256 = -7;
const FIDO_OK = 0;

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

const encodeNoneAttestation = (authData: Buffer) => {
  const fmt = Buffer.from("none");
  const authKey = Buffer.from("authData");
  const stmtKey = Buffer.from("attStmt");
  const fmtKey = Buffer.from("fmt");
  return Buffer.concat([
    Buffer.from([0xa3]),
    Buffer.from([0x60 + fmtKey.length]),
    fmtKey,
    Buffer.from([0x60 + fmt.length]),
    fmt,
    Buffer.from([0x60 + authKey.length]),
    authKey,
    ...(authData.length < 256
      ? [Buffer.from([0x58, authData.length])]
      : [Buffer.from([0x59, authData.length >> 8, authData.length & 0xff])]),
    authData,
    Buffer.from([0x60 + stmtKey.length]),
    stmtKey,
    Buffer.from([0xa0]),
  ]);
};

const readBytes = (koffi: typeof import("koffi"), pointer: unknown, size: number) => {
  if (!pointer || size <= 0) return Buffer.alloc(0);
  return Buffer.from(koffi.decode(pointer, "uint8_t", size) as Uint8Array);
};

async function loadFido() {
  const koffi = await import("koffi");
  const names = ["libfido2.so.1", "libfido2.so", "libfido2.dylib"];
  let library: ReturnType<typeof koffi.load> | undefined;
  for (const name of names) {
    try {
      library = koffi.load(name);
      break;
    } catch {
      // Try the next soname.
    }
  }
  if (!library) throw new Error("libfido2 is not installed");
  return {
    koffi,
    init: library.func("fido_init", "void", ["int"]),
    infoNew: library.func("fido_dev_info_new", "void *", ["size_t"]),
    infoFree: library.func("fido_dev_info_free", "void", ["void **", "size_t"]),
    infoManifest: library.func("fido_dev_info_manifest", "int", ["void *", "size_t", "void *"]),
    infoPtr: library.func("fido_dev_info_ptr", "void *", ["void *", "size_t"]),
    infoPath: library.func("fido_dev_info_path", "str", ["void *"]),
    devNew: library.func("fido_dev_new", "void *", []),
    devOpen: library.func("fido_dev_open", "int", ["void *", "str"]),
    devClose: library.func("fido_dev_close", "int", ["void *"]),
    devFree: library.func("fido_dev_free", "void", ["void **"]),
    credNew: library.func("fido_cred_new", "void *", []),
    credFree: library.func("fido_cred_free", "void", ["void **"]),
    credSetType: library.func("fido_cred_set_type", "int", ["void *", "int"]),
    credSetClientHash: library.func("fido_cred_set_clientdata_hash", "int", [
      "void *",
      "uint8_t *",
      "size_t",
    ]),
    credSetRp: library.func("fido_cred_set_rp", "int", ["void *", "str", "str"]),
    credSetUser: library.func("fido_cred_set_user", "int", [
      "void *",
      "uint8_t *",
      "size_t",
      "str",
      "str",
      "str",
    ]),
    makeCred: library.func("fido_dev_make_cred", "int", ["void *", "void *", "str"]),
    credIdPtr: library.func("fido_cred_id_ptr", "void *", ["void *"]),
    credIdLen: library.func("fido_cred_id_len", "size_t", ["void *"]),
    credAuthPtr: library.func("fido_cred_authdata_raw_ptr", "void *", ["void *"]),
    credAuthLen: library.func("fido_cred_authdata_raw_len", "size_t", ["void *"]),
    credPubPtr: library.func("fido_cred_pubkey_ptr", "void *", ["void *"]),
    credPubLen: library.func("fido_cred_pubkey_len", "size_t", ["void *"]),
    assertNew: library.func("fido_assert_new", "void *", []),
    assertFree: library.func("fido_assert_free", "void", ["void **"]),
    assertSetRp: library.func("fido_assert_set_rp", "int", ["void *", "str"]),
    assertSetClientHash: library.func("fido_assert_set_clientdata_hash", "int", [
      "void *",
      "uint8_t *",
      "size_t",
    ]),
    assertAllowCred: library.func("fido_assert_allow_cred", "int", [
      "void *",
      "uint8_t *",
      "size_t",
    ]),
    getAssert: library.func("fido_dev_get_assert", "int", ["void *", "void *", "str"]),
    assertCount: library.func("fido_assert_count", "size_t", ["void *"]),
    assertIdPtr: library.func("fido_assert_id_ptr", "void *", ["void *", "size_t"]),
    assertIdLen: library.func("fido_assert_id_len", "size_t", ["void *", "size_t"]),
    assertAuthPtr: library.func("fido_assert_authdata_raw_ptr", "void *", ["void *", "size_t"]),
    assertAuthLen: library.func("fido_assert_authdata_raw_len", "size_t", ["void *", "size_t"]),
    assertSigPtr: library.func("fido_assert_sig_ptr", "void *", ["void *", "size_t"]),
    assertSigLen: library.func("fido_assert_sig_len", "size_t", ["void *", "size_t"]),
    assertUserPtr: library.func("fido_assert_user_id_ptr", "void *", ["void *", "size_t"]),
    assertUserLen: library.func("fido_assert_user_id_len", "size_t", ["void *", "size_t"]),
  };
}

const openFirstDevice = async (api: Awaited<ReturnType<typeof loadFido>>) => {
  api.init(0);
  const list = api.infoNew(8);
  if (!list) throw new Error("no device list");
  const countOut = Buffer.alloc(8);
  api.infoManifest(list, 8, countOut);
  const count = Number(countOut.readBigUInt64LE?.(0) ?? countOut.readUInt32LE(0));
  if (count < 1) {
    api.infoFree([list], 8);
    throw new Error("no fido device");
  }
  const info = api.infoPtr(list, 0);
  const path = api.infoPath(info);
  const device = api.devNew();
  if (!device || api.devOpen(device, path) !== FIDO_OK) {
    api.infoFree([list], 8);
    throw new Error("could not open fido device");
  }
  return {
    device,
    close: () => {
      api.devClose(device);
      api.devFree([device]);
      api.infoFree([list], 8);
    },
  };
};

/** Linux platform or FIDO2 path. Cancel and missing authenticators share NotAllowedError. */
export const linuxPasskeyBackend: PasskeyBackend = {
  create: async (publicKey, context) => {
    if (!rpIdAllowed(context.origin, publicKey.rp?.id)) {
      return { success: false, error: "SecurityError" };
    }
    const challenge = toBytes(publicKey.challenge);
    const userId = toBytes(publicKey.user?.id);
    if (!challenge || !userId) return { success: false, error: "TypeError" };
    try {
      const api = await loadFido();
      const opened = await openFirstDevice(api);
      const json = clientDataJSON("webauthn.create", challenge, context.origin);
      const hash = NodeCrypto.createHash("sha256").update(json).digest();
      const cred = api.credNew();
      const rpId = publicKey.rp?.id ?? new URL(context.origin).hostname;
      try {
        if (
          !cred ||
          api.credSetType(cred, COSE_ES256) !== FIDO_OK ||
          api.credSetClientHash(cred, hash, hash.length) !== FIDO_OK ||
          api.credSetRp(cred, rpId, publicKey.rp?.name ?? rpId) !== FIDO_OK ||
          api.credSetUser(
            cred,
            userId,
            userId.length,
            publicKey.user?.name ?? "user",
            publicKey.user?.displayName ?? publicKey.user?.name ?? "user",
            null,
          ) !== FIDO_OK ||
          api.makeCred(opened.device, cred, null) !== FIDO_OK
        ) {
          return notAllowed;
        }
        const credentialId = readBytes(api.koffi, api.credIdPtr(cred), Number(api.credIdLen(cred)));
        const authData = readBytes(api.koffi, api.credAuthPtr(cred), Number(api.credAuthLen(cred)));
        const publicKeyBytes = readBytes(
          api.koffi,
          api.credPubPtr(cred),
          Number(api.credPubLen(cred)),
        );
        return {
          success: true,
          data: {
            credentialId: credentialId.toString("base64url"),
            clientDataJSON: json.toString("base64url"),
            attestationObject: encodeNoneAttestation(authData).toString("base64url"),
            authData: authData.toString("base64url"),
            publicKey: publicKeyBytes.toString("base64url"),
            publicKeyAlgorithm: COSE_ES256,
            transports: [],
            extensions: {},
          },
        };
      } finally {
        if (cred) api.credFree([cred]);
        opened.close();
      }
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
      const api = await loadFido();
      const opened = await openFirstDevice(api);
      const json = clientDataJSON("webauthn.get", challenge, context.origin);
      const hash = NodeCrypto.createHash("sha256").update(json).digest();
      const assertion = api.assertNew();
      const rpId = publicKey.rpId ?? new URL(context.origin).hostname;
      try {
        if (
          !assertion ||
          api.assertSetRp(assertion, rpId) !== FIDO_OK ||
          api.assertSetClientHash(assertion, hash, hash.length) !== FIDO_OK
        ) {
          return notAllowed;
        }
        for (const allowed of publicKey.allowCredentials ?? []) {
          const id = toBytes(allowed.id);
          if (id) api.assertAllowCred(assertion, id, id.length);
        }
        if (api.getAssert(opened.device, assertion, null) !== FIDO_OK) return notAllowed;
        if (Number(api.assertCount(assertion)) < 1) return notAllowed;
        const credentialId = readBytes(
          api.koffi,
          api.assertIdPtr(assertion, 0),
          Number(api.assertIdLen(assertion, 0)),
        );
        const authData = readBytes(
          api.koffi,
          api.assertAuthPtr(assertion, 0),
          Number(api.assertAuthLen(assertion, 0)),
        );
        const signature = readBytes(
          api.koffi,
          api.assertSigPtr(assertion, 0),
          Number(api.assertSigLen(assertion, 0)),
        );
        const userHandle = readBytes(
          api.koffi,
          api.assertUserPtr(assertion, 0),
          Number(api.assertUserLen(assertion, 0)),
        );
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
      } finally {
        if (assertion) api.assertFree([assertion]);
        opened.close();
      }
    } catch {
      return notAllowed;
    }
  },
};
