import assert from "node:assert/strict";
import { createDecipheriv, createECDH, createHmac, hkdfSync, randomBytes } from "node:crypto";
import { test } from "node:test";
import { DAY } from "../src/constants.ts";
import { fileResponse, readUpload } from "../src/inbox/files.ts";
import { isLoggedIn, isPassword, loginCookie } from "../src/inbox/login.ts";

test("only the right password logs in, and the cookie expires", async () => {
  assert.equal(await isPassword("secret", "secret"), true);
  for (const wrong of ["Secret", "", undefined, 1]) assert.equal(await isPassword("secret", wrong), false);

  const cookie = (await loginCookie("secret")).split(";")[0];
  assert.equal(await isLoggedIn("secret", `other=1; ${cookie}`), true);
  assert.equal(await isLoggedIn("changed", cookie), false);
  assert.equal(await isLoggedIn("secret", cookie, Date.now() + 31 * DAY), false);
  assert.equal(await isLoggedIn("secret", null), false);
  const [name, value] = cookie.split("=");
  const later = `${name}=${Number(value.split(".")[0]) + DAY}.${value.split(".")[1]}`;
  assert.equal(await isLoggedIn("secret", later), false, "the date can't be changed");
  const guess = createHmac("sha256", "secret").update("secret").digest("hex");
  assert.equal(await isLoggedIn("secret", `${name}=9999999999999.${guess}`), false);
});

test("uploads: allowed types go through, others get a reason", async () => {
  const upload = (type: string, size = 10) =>
    readUpload(new Request("https://x/", { method: "POST", headers: { "content-type": type }, body: new Uint8Array(size) }), new URLSearchParams({ name: "../a b.jpg", caption: " hi " }));
  const photo = await upload("image/jpeg");
  assert.ok(!("error" in photo));
  assert.deepEqual([photo.kind, photo.name, photo.caption], ["image", "..a b.jpg", "hi"]);
  assert.ok("error" in (await upload("image/webp")));
  assert.ok("error" in (await upload("image/png", 6 * 1024 * 1024)));
  assert.ok("error" in (await upload("image/png", 0)));
});

test("files: a part can be asked for, and a web page is never shown", async () => {
  const bytes = new TextEncoder().encode("0123456789").buffer as ArrayBuffer;
  const part = fileResponse({ bytes, mimeType: "audio/ogg" }, "bytes=2-4");
  assert.equal(part.status, 206);
  assert.equal(await part.text(), "234");
  assert.equal(part.headers.get("content-range"), "bytes 2-4/10");
  assert.equal(await fileResponse({ bytes, mimeType: "audio/ogg" }, "bytes=-3").text(), "789");
  assert.equal(fileResponse({ bytes, mimeType: "audio/ogg" }, "bytes=20-").status, 416);
  assert.equal(fileResponse({ bytes, mimeType: "text/html" }, null).headers.get("content-disposition"), "attachment");
  assert.equal(fileResponse({ bytes, mimeType: "image/svg+xml" }, null).headers.get("content-disposition"), "attachment");
});

test("a notification can be decrypted by the device it is for", async () => {
  const { encrypt } = await import("../src/team/push-encryption.ts");
  const device = createECDH("prime256v1");
  const p256dh = device.generateKeys();
  const auth = randomBytes(16);
  const body = Buffer.from(await encrypt(new TextEncoder().encode("New order"), { p256dh: p256dh.toString("base64url"), auth: auth.toString("base64url") }));

  // What a browser does with it (RFC 8291).
  const salt = body.subarray(0, 16);
  const sender = body.subarray(21, 21 + body[20]);
  const sealed = body.subarray(21 + body[20]);
  const derive = (secret: Uint8Array, saltPart: Uint8Array, info: Buffer, length: number) => Buffer.from(hkdfSync("sha256", secret, saltPart, info, length));
  const secret = derive(device.computeSecret(sender), auth, Buffer.concat([Buffer.from("WebPush: info\0"), p256dh, sender]), 32);
  const decipher = createDecipheriv("aes-128-gcm", derive(secret, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16), derive(secret, salt, Buffer.from("Content-Encoding: nonce\0"), 12));
  decipher.setAuthTag(sealed.subarray(-16));
  const text = Buffer.concat([decipher.update(sealed.subarray(0, -16)), decipher.final()]);
  assert.equal(text.toString(), "New order\u0002");
});
