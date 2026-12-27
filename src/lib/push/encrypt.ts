import "server-only";
import {
  createCipheriv,
  createECDH,
  createPrivateKey,
  hkdfSync,
  randomBytes,
  sign,
} from "node:crypto";

/**
 * The two cryptographic pieces of Web Push, with `node:crypto` only (ADR-0022):
 *   - the message, encrypted for one browser (RFC 8291, content coding "aes128gcm" of RFC 8188);
 *   - the signature that says who sends it (VAPID, RFC 8292), an ES256 token.
 * The unit test reproduces the example of RFC 8291, appendix A.
 */
const CURVE = "prime256v1";
const RECORD_SIZE = 4096;
/** Header (86) + tag (16) + end mark (1): what is left of one record for the message. */
export const MAX_PAYLOAD_BYTES = RECORD_SIZE - 103;

export interface VapidKeys {
  /** The 65 bytes of the point, uncompressed. */
  readonly publicKey: Buffer;
  /** The 32 bytes of the number. */
  readonly privateKey: Buffer;
}

export function newKeyPair(): VapidKeys {
  const ecdh = createECDH(CURVE);
  ecdh.generateKeys();
  const d = ecdh.getPrivateKey();
  // a leading zero byte is dropped by OpenSSL: the number is always 32 bytes here
  const privateKey = Buffer.concat([Buffer.alloc(32 - d.length), d]);
  return { publicKey: ecdh.getPublicKey(), privateKey };
}

const bytes = (key: ArrayBuffer) => Buffer.from(key);

/** `fixed` exists for the published example only: a real message has a new salt and a new pair each time. */
export function encryptMessage(
  payload: Buffer,
  browser: { p256dh: Buffer; auth: Buffer },
  fixed: { salt?: Buffer; privateKey?: Buffer } = {},
): Buffer {
  if (payload.length > MAX_PAYLOAD_BYTES) throw new RangeError("payload_too_large");
  const ecdh = createECDH(CURVE);
  if (fixed.privateKey) ecdh.setPrivateKey(fixed.privateKey);
  else ecdh.generateKeys();
  const ownPublic = ecdh.getPublicKey();
  const shared = ecdh.computeSecret(browser.p256dh);
  const info = Buffer.concat([Buffer.from("WebPush: info\0"), browser.p256dh, ownPublic]);
  const ikm = bytes(hkdfSync("sha256", shared, browser.auth, info, 32));
  const salt = fixed.salt ?? randomBytes(16);
  const key = bytes(hkdfSync("sha256", ikm, salt, "Content-Encoding: aes128gcm\0", 16));
  const nonce = bytes(hkdfSync("sha256", ikm, salt, "Content-Encoding: nonce\0", 12));
  const cipher = createCipheriv("aes-128-gcm", key, nonce);
  // one record only: 0x02 marks the last one
  const body = Buffer.concat([
    cipher.update(Buffer.concat([payload, Buffer.of(2)])),
    cipher.final(),
  ]);
  const header = Buffer.alloc(5);
  header.writeUInt32BE(RECORD_SIZE, 0);
  header.writeUInt8(ownPublic.length, 4);
  return Buffer.concat([salt, header, ownPublic, body, cipher.getAuthTag()]);
}

const b64 = (value: Buffer | string) => Buffer.from(value).toString("base64url");

/** The `Authorization` header for one push service: valid 12 hours, for that origin only. */
export function vapidAuthorization(input: {
  endpoint: string;
  keys: VapidKeys;
  /** Who to write to about these messages: the address of the site. */
  subject: string;
  now?: Date;
}): string {
  const { publicKey, privateKey } = input.keys;
  const expires = Math.floor((input.now ?? new Date()).getTime() / 1000) + 12 * 60 * 60;
  const token = `${b64(JSON.stringify({ typ: "JWT", alg: "ES256" }))}.${b64(
    JSON.stringify({ aud: new URL(input.endpoint).origin, exp: expires, sub: input.subject }),
  )}`;
  const signature = sign("sha256", Buffer.from(token), {
    key: createPrivateKey({
      format: "jwk",
      key: {
        kty: "EC",
        crv: "P-256",
        x: b64(publicKey.subarray(1, 33)),
        y: b64(publicKey.subarray(33, 65)),
        d: b64(privateKey),
      },
    }),
    dsaEncoding: "ieee-p1363",
  });
  return `vapid t=${token}.${b64(signature)}, k=${b64(publicKey)}`;
}
