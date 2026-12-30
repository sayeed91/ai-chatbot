// Turns the import code into one JavaScript file for the shop form.

import { join } from "node:path";
import { build } from "esbuild";
import { ROOT } from "../project.ts";

export const BUNDLE = join(ROOT, "setup/import.js");

export async function bundle(): Promise<string> {
  const { outputFiles } = await build({
    entryPoints: [join(ROOT, "scripts/import/browser.ts")],
    absWorkingDir: ROOT,
    bundle: true,
    write: false,
    format: "iife",
    globalName: "productImport",
    target: "es2022",
    charset: "utf8",
    banner: { js: "// Made by `npm run build-form` from scripts/import/. Don't change it here." },
  });
  return outputFiles[0].text;
}
