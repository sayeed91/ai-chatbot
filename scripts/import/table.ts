// Turns a table of products into products. It knows the usual column names, and those that Shopify, WooCommerce,
// Google Merchant Center and Meta's catalog use.

import { parseAmount, roundMoney } from "../../src/shop/money.ts";
import { link, plainText, shortText } from "./text.ts";
import { type Found, type FoundProduct, ImportProblem } from "./types.ts";

export type Row = (string | number)[];

/** For each fact, the column names it may have. The first one with a value wins. */
const COLUMNS = {
  name: ["name", "product name", "title", "product title", "product", "item", "item name"],
  salePrice: ["sale price", "discount price", "offer price"],
  price: ["price", "selling price", "variant price", "regular price", "unit price", "retail price", "mrp"],
  description: ["description", "short description", "body html", "details", "product description", "about", "info"],
  image: ["image", "photo", "image link", "photo link", "image url", "images", "image src", "picture", "variant image"],
  url: ["url", "link", "product link", "product url", "product page", "permalink", "page"],
  stock: ["in stock", "stock", "availability", "stock status", "available", "quantity", "qty", "inventory", "variant inventory qty"],
  keywords: ["other names", "keywords", "search words"],
  group: ["handle", "item group id", "group", "parent"],
  status: ["status"],
} as const;

const OPTIONS = ["option", "options", "variant", "variation", "option1 value", "option2 value", "option3 value", "color", "colour", "size", "material", "pattern"];

type Column = keyof typeof COLUMNS;
type Columns = Record<Column | "options", number[]>;

const plainHeader = (cell: string | number) => String(cell).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** "Price (USD)" is a price column too. */
function findColumns(header: Row): Columns {
  const names = header.map(plainHeader);
  const short = header.map((cell) => plainHeader(String(cell).replace(/\(.*?\)|\[.*?\]/g, "")));
  const find = (wanted: readonly string[]) =>
    wanted.flatMap((name) => names.flatMap((_, index) => (names[index] === name || short[index] === name ? [index] : [])));
  const columns = Object.fromEntries(Object.entries(COLUMNS).map(([column, wanted]) => [column, find(wanted)]));
  return { ...columns, options: find(OPTIONS).sort((a, b) => a - b) } as Columns;
}

export function productsFromTable(rows: Row[]): Found {
  const start = rows.slice(0, 20).findIndex((row) => {
    const { name, price, salePrice } = findColumns(row);
    return name.length && (price.length || salePrice.length);
  });
  if (start < 0) {
    const first = rows.find((row) => row.some((cell) => cell !== "")) ?? [];
    const seen = first.filter((cell) => cell !== "").slice(0, 12).join(", ");
    throw new ImportProblem(`The first row must have the column names, with at least "Name" and "Price".${seen ? ` It has: ${seen}` : " The table is empty."}`);
  }

  const columns = findColumns(rows[start]);
  const found = new Map<string, FoundProduct>();
  const notes: string[] = [];
  let lastGroup = "";

  rows.slice(start + 1).forEach((row, index) => {
    const cell = (column: Column) => columns[column].map((at) => row[at] ?? "").find((value) => value !== "") ?? "";
    const text = (column: Column) => plainText(cell(column));
    const note = (problem: string) => notes.push(`Row ${start + index + 2}${text("name") ? ` (${text("name")})` : ""}: ${problem}`);
    if (row.every((value) => value === "" || value === undefined) || /^(draft|archived)$/i.test(text("status"))) return;

    const written = cell("salePrice") !== "" ? cell("salePrice") : cell("price");
    const price = readPrice(written);
    const group = text("group");
    const isSameGroup = group !== "" && group === lastGroup;
    if (group) lastGroup = group;
    if (!text("name") && !isSameGroup) return note("left out, it has no name.");
    if (price === null) {
      if (text("name") || written !== "") note(written === "" ? "left out, it has no price." : `left out, "${written}" is not a price.`);
      return; // Shopify also has rows with only one more photo
    }

    const label = columns.options.map((at) => plainText(row[at] ?? "")).filter((value) => value && !/^default title$/i.test(value)).join(" / ");
    const inStock = readStock(cell("stock"));
    const image = firstLink(cell("image"));
    const key = group ? `group ${group}` : `name ${text("name").toLowerCase()}`;
    let product = found.get(key);
    if (product && (!label || !product.options.length)) return note("left out, this product is already in the table. Rows of one product need a different colour or size.");
    if (product?.options.some((option) => option.label.toLowerCase() === label.toLowerCase())) return note(`left out, "${label}" is there twice.`);
    if (!product) {
      const keywords = String(cell("keywords")).split(/[,;]/).map((word) => word.trim()).filter(Boolean);
      product = { name: text("name"), description: shortText(cell("description")), price, inStock, image, url: link(cell("url")), keywords, options: [] };
      found.set(key, product);
    }
    if (label) {
      product.options.push({ label, price, inStock, image: image === product.image ? "" : image });
      product.price = Math.min(product.price, price);
      product.inStock ||= inStock;
    }
  });
  return { products: [...found.values()], notes };
}

function readPrice(cell: string | number): number | null {
  if (typeof cell === "number") return cell >= 0 ? roundMoney(cell) : null;
  const numbers = cell.match(/\p{Nd}(?:[\p{Nd}.,'\u2019\s]*\p{Nd})?/gu) ?? [];
  const amount = numbers.length === 1 && !/-\s*\p{Sc}?\s*\p{Nd}/u.test(cell) ? parseAmount(numbers[0]) : null;
  return amount === null ? null : roundMoney(amount);
}

/** An empty cell means it isn't counted, so it can be sold. */
function readStock(cell: string | number): boolean {
  if (typeof cell === "number" || /^-?\d+(\.\d+)?$/.test(cell)) return Number(cell) > 0;
  return !/^(no|n|false|none|out|unavailable|not available|discontinued)$|out[\s_-]*of[\s_-]*stock|sold[\s_-]*out/i.test(cell.trim());
}

/** Several photos in one cell are separated by commas. */
const firstLink = (cell: string | number) => link(String(cell).split(/,\s*(?=https?:)|[;|\s]+(?=https?:)/)[0]);
