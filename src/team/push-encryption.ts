// The cryptography behind web notifications. A message is encrypted for one device (RFC 8291) and signed
// with this shop's own key, VAPID_PRIVATE_JWK (RFC 8292).

import type { Device } from "../inbox/database.ts";

const encoder = new TextEncoder();
const toBase64Url = (bytes: ArrayBuffer | Uint8Array) => Buffer.from(bytes as Uint8Array).toString("base64url");
export const fromBase64Url = (text: string) => new Uint8Array(Buffer.from(text, "base64url"));
const join = (...parts: Uint8Array[]) => new Uint8Array(Buffer.concat(parts));

async function derive(salt: Uint8Array, secret: Uint8Array, info: Uint8Array, length: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", secret, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, length * 8));
}

/** The public half of the key, which the browser needs to subscribe. */
export function publicKey(key: JsonWebKey): string {
  return toBase64Url(join(new Uint8Array([4]), fromBase64Url(key.x!), fromBase64Url(key.y!)));
}

export async function encrypt(message: Uint8Array, device: Pick<Device, "p256dh" | "auth">): Promise<Uint8Array> {
  const curve = { name: "ECDH", namedCurve: "P-256" };
  const devicePublic = fromBase64Url(device.p256dh);
  const own = (await crypto.subtle.generateKey(curve, true, ["deriveBits"])) as CryptoKeyPair;
  const ownPublic = new Uint8Array((await crypto.subtle.exportKey("raw", own.publicKey)) as ArrayBuffer);
  const deviceKey = await crypto.subtle.importKey("raw", devicePublic, curve, false, []);
  // Cloudflare's types call this field "$public"; the standard name is "public".
  const agreement = { name: "ECDH", public: deviceKey } as unknown as SubtleCryptoDeriveKeyAlgorithm;
  const shared = new Uint8Array(await crypto.subtle.deriveBits(agreement, own.privateKey, 256));

  const secret = await derive(fromBase64Url(device.auth), shared, join(encoder.encode("WebPush: info\0"), devicePublic, ownPublic), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const contentKey = await derive(salt, secret, encoder.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await derive(salt, secret, encoder.encode("Content-Encoding: nonce\0"), 12);
  const key = await crypto.subtle.importKey("raw", contentKey, "AES-GCM", false, ["encrypt"]);
  const sealed = await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, join(message, new Uint8Array([2])));

  const recordSize = new Uint8Array([0, 0, 16, 0]); // 4096
  return join(salt, recordSize, new Uint8Array([ownPublic.length]), ownPublic, new Uint8Array(sealed));
}

/** The Authorization header for one push service. `contact` is a web address of the sender. */
export async function authorization(endpoint: string, jwk: JsonWebKey, contact: string): Promise<string> {
  const key = await crypto.subtle.importKey("jwk", { ...jwk, key_ops: ["sign"] }, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const encode = (value: object) => toBase64Url(encoder.encode(JSON.stringify(value)));
  const claims = { aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: contact };
  const token = `${encode({ typ: "JWT", alg: "ES256" })}.${encode(claims)}`;
  const signature = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, encoder.encode(token));
  return `vapid t=${token}.${toBase64Url(signature)}, k=${publicKey(jwk)}`;
}
