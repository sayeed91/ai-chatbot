// npm run secrets: sends the filled-in values of .dev.vars to Cloudflare, where they are stored encrypted.

import { spawnSync } from "node:child_process";
import { readSecrets, ROOT } from "./project.ts";

const secrets = readSecrets();
const names = Object.keys(secrets);
if (!names.length) {
  console.error("There is nothing in .dev.vars yet. Run: npm run keys");
  process.exit(1);
}
console.log(`Sending ${names.join(", ")}`);
const { status } = spawnSync("npx", ["wrangler", "secret", "bulk"], {
  cwd: ROOT,
  input: JSON.stringify(secrets), // through the pipe, so the values never show up in a command
  stdio: ["pipe", "inherit", "inherit"],
  shell: process.platform === "win32",
});
process.exit(status ?? 1);
