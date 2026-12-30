// Brings products from a file or a link into the shop's product list.

import type { Product, ProductOption, ShopConfig } from "../../src/shop/config.ts";
import { readCsv } from "./csv.ts";
import { productsFromTable } from "./table.ts";
import { type Found, type FoundProduct, ImportProblem } from "./types.ts";
import { downloadTable, type Fetcher, productsFromWebsite } from "./website.ts";
import { readXlsx } from "./xlsx.ts";

export { ImportProblem } from "./types.ts";

export interface ImportResult {
  products: Product[];
  added: number;
  updated: number;
  notes: string[];
}

export function readFile(name: string, bytes: Uint8Array): Found {
  if (/\.(csv|tsv|txt)$/i.test(name)) return productsFromTable(readCsv(bytes));
  if (!/\.xlsx$/i.test(name)) {
    throw new ImportProblem(
      "Choose an Excel (.xlsx) or CSV file. From other table programs, save it as one of these. " +
        "For a PDF, Word file or photo, put it in this folder, open the folder in Claude Code and write: Add the products from this file",
    );
  }
  // The first sheet with a product table counts. If there is none, the first sheet's problem is the most helpful one.
  let problem: unknown;
  for (const rows of readXlsx(bytes)) {
    try {
      return productsFromTable(rows);
    } catch (error) {
      problem ??= error;
    }
  }
  throw problem;
}

export async function readLink(address: string, fetcher?: Fetcher): Promise<Found> {
  const table = await downloadTable(address, fetcher);
  return table ? readFile(table.name, table.bytes) : productsFromWebsite(address, fetcher);
}

/** Adds what was found to the products. One with the same name or page is updated, and keeps its id and its other names. */
export function mergeProducts(shop: ShopConfig["shop"], current: Product[], found: Found, replace: boolean): ImportResult {
  if (!found.products.length) throw new ImportProblem(["No products were found.", ...found.notes].join("\n"));
  const products = replace ? [] : [...current];
  const used = new Set(products.flatMap((product) => [product.id, ...(product.options ?? []).map((option) => option.id)]));
  let updated = 0;
  for (const item of found.products) {
    const isSame = (product: Product) => product.name.toLowerCase() === item.name.toLowerCase() || (item.url !== "" && product.url === item.url);
    const index = products.findIndex(isSame);
    const product = toProduct(item, products[index], used);
    if (index >= 0) products[index] = product;
    else products.push(product);
    if (index >= 0) updated++;
  }
  return { products, updated, added: found.products.length - updated, notes: [...currencyNote(shop, found.currency), ...photoNote(found.products), ...found.notes] };
}

function toProduct(item: FoundProduct, old: Product | undefined, used: Set<string>): Product {
  const id = old?.id ?? makeId(item.name, "product", used);
  const options = item.options.map((option): ProductOption => {
    const oldOption = old?.options?.find(({ label }) => label.toLowerCase() === option.label.toLowerCase());
    return { id: oldOption?.id ?? makeId(`${id}-${option.label}`, `${id}-option`, used), ...option, image: option.image || (oldOption?.image ?? "") };
  });
  return {
    id,
    name: item.name,
    description: item.description || (old?.description ?? ""),
    price: item.price,
    inStock: item.inStock,
    image: item.image || (old?.image ?? ""),
    url: item.url || (old?.url ?? ""),
    keywords: item.keywords.length ? item.keywords : (old?.keywords ?? []),
    options,
  };
}

/** An id from a name: "Blue Mug" → "blue-mug". Names in other scripts get a number. The form does the same. */
function makeId(name: string, prefix: string, used: Set<string>): string {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
  let id = base || `${prefix}-1`;
  for (let number = 2; used.has(id); number++) id = `${base || prefix}-${number}`;
  used.add(id);
  return id;
}

/** WhatsApp shows only JPG and PNG. */
function photoNote(products: FoundProduct[]): string[] {
  const count = products.filter(({ image }) => /\.(webp|avif|gif|svg)(\?|$)/i.test(image)).length;
  return count ? [`Photos that are not JPG or PNG: ${count}. WhatsApp can't show those, so use other photo links if you can.`] : [];
}

function currencyNote({ currency }: ShopConfig["shop"], code: string | undefined): string[] {
  const own = [currency.symbol, ...currency.words].map((word) => word.toLowerCase());
  if (!code || own.includes(code.toLowerCase())) return [];
  return [`Check the prices: they are in ${code} there, but your shop uses ${currency.symbol}. The numbers were not converted.`];
}
