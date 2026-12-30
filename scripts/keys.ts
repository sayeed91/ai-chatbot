// npm run keys: makes .dev.vars and fills in the values nobody has to invent: the inbox password, the webhook
// word and the key for notifications. Values that are there already stay. Nothing is printed.

import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes, webcrypto } from "node:crypto";
import { join } from "node:path";
import { ROOT, SECRETS_FILE } from "./project.ts";

if (!existsSync(SECRETS_FILE)) copyFileSync(join(ROOT, ".dev.vars.example"), SECRETS_FILE);

const pair = await webcrypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
const { kty, crv, x, y, d } = await webcrypto.subtle.exportKey("jwk", pair.privateKey);

const values = {
  INBOX_PASSWORD: randomBytes(12).toString("base64url"),
  META_VERIFY_TOKEN: randomBytes(24).toString("hex"),
  VAPID_PRIVATE_JWK: `'${JSON.stringify({ kty, crv, x, y, d })}'`,
};

let text = readFileSync(SECRETS_FILE, "utf8");
for (const [name, value] of Object.entries(values)) {
  text = text.replace(new RegExp(`^${name}=[ \\t]*$`, "m"), () => {
    console.log(`✔ ${name} made`);
    return `${name}=${value}`;
  });
}
writeFileSync(SECRETS_FILE, text, { mode: 0o600 });
console.log("Your passwords and tokens are in .dev.vars. Open it to see INBOX_PASSWORD. Never share this file.");
