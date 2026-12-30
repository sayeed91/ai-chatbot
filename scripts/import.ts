// npm run import -- products.xlsx            adds the products of a table (.xlsx or .csv)
// npm run import -- https://example.com      adds the products of your website, or of a Google Sheet
// With --replace, your products are replaced instead of added to. The shop form has the same.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename } from "node:path";
import { findProblems, type ShopConfig } from "../src/shop/config.ts";
import { ImportProblem, mergeProducts, readFile, readLink } from "./import/index.ts";
import { CONFIG_FILE } from "./project.ts";

const source = process.argv.slice(2).find((argument) => !argument.startsWith("--"));
const replace = process.argv.includes("--replace");

try {
  if (!source) throw new ImportProblem("Name a file or a link: npm run import -- products.xlsx");
  const config: ShopConfig = JSON.parse(readFileSync(CONFIG_FILE, "utf8"));
  const found = existsSync(source) ? await readFile(basename(source), readFileSync(source)) : await readLink(source);
  const { products, added, updated, notes } = mergeProducts(config.shop, config.products, found, replace);
  writeFileSync(CONFIG_FILE, `${JSON.stringify({ ...config, products }, null, 2)}\n`);
  console.log(`✔ ${added} products added, ${updated} updated. shop.config.json now has ${products.length}.`);
  for (const text of [...notes, ...findProblems({ ...config, products })]) console.log(`  - ${text}`);
} catch (error) {
  if (!(error instanceof ImportProblem)) throw error;
  console.error(error.message);
  process.exitCode = 1;
}
