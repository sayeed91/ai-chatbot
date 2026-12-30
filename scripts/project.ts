// Shared by the scripts: where things are, and reading the settings.

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { findProblems, type ShopConfig } from "../src/shop/config.ts";

export const ROOT = join(import.meta.dirname, "..");
export const CONFIG_FILE = join(ROOT, "shop.config.json");
export const SECRETS_FILE = join(ROOT, ".dev.vars");
export const WRANGLER_FILE = join(ROOT, "wrangler.jsonc");

/** The shop's settings, or a clear message and stop. */
export function readShop(): ShopConfig {
  try {
    const config: unknown = JSON.parse(readFileSync(CONFIG_FILE, "utf8"));
    const problems = findProblems(config);
    if (!problems.length) return config as ShopConfig;
    console.error(`shop.config.json needs a fix:\n${problems.map((problem) => `  - ${problem}`).join("\n")}`);
  } catch (error) {
    console.error(`shop.config.json can't be read: ${(error as Error).message}`);
  }
  process.exit(1);
}

/** The filled-in lines of .dev.vars. */
export function readSecrets(): Record<string, string> {
  if (!existsSync(SECRETS_FILE)) return {};
  const lines = readFileSync(SECRETS_FILE, "utf8").matchAll(/^([A-Z_]+)=(.*)$/gm);
  const values = [...lines].map(([, name, value]) => [name, value.trim().replace(/^(['"])(.*)\1$/, "$2")]);
  return Object.fromEntries(values.filter(([, value]) => value));
}
