// Reads the products of a shop's own website. Three ways, best first:
//   1. Shopify and WooCommerce give their products as data.
//   2. Product pages have a description for search engines (schema.org), which most shop systems write.
//   3. A link to a table: a Google Sheet that anyone with the link can view, or an .xlsx or .csv file.

import { gunzipSync } from "node:zlib";
import { parseAmount, roundMoney } from "../../src/shop/money.ts";
import { decodeEntities, link, plainText, shortText } from "./text.ts";
import { type Found, type FoundOption, type FoundProduct, ImportProblem } from "./types.ts";

export type Fetcher = typeof fetch;
type Json = any; // answers of other systems: every field may be missing

const MAX_PAGES = 400; // product pages to open on a website without product data
const AT_ONCE = 5;
const MAX_LIST_PAGES = 40;

export interface Download {
  bytes: Uint8Array;
  name: string;
}

/** The file behind a link to a table, or null when the link is a website. */
export async function downloadTable(address: string, fetcher: Fetcher = fetch): Promise<Download | null> {
  const url = readAddress(address);
  const sheet = url.hostname === "docs.google.com" ? /^\/spreadsheets\/d\/([\w-]+)/.exec(url.pathname)?.[1] : undefined;
  const page = /[#&?]gid=(\d+)/.exec(url.href)?.[1];
  if (!sheet && !/\.(xlsx|csv|tsv)$/i.test(url.pathname)) return null;

  const file = sheet ? `https://docs.google.com/spreadsheets/d/${sheet}/export?format=csv${page ? `&gid=${page}` : ""}` : url.href;
  const response = await get(file, fetcher);
  if (!response?.ok || /text\/html/.test(response.headers.get("content-type") ?? "")) {
    throw new ImportProblem(sheet ? 'This Google Sheet can\'t be opened. In Google Sheets, press Share and choose "Anyone with the link".' : `This file can't be downloaded: ${file}`);
  }
  return { bytes: new Uint8Array(await response.arrayBuffer()), name: sheet ? "sheet.csv" : url.pathname };
}

export async function productsFromWebsite(address: string, fetcher: Fetcher = fetch): Promise<Found> {
  const url = readAddress(address);
  const start = await get(url.href, fetcher);
  if (!start) throw new ImportProblem(`${url.hostname} can't be reached. Check the link and your internet connection.`);
  const html = await start.text();
  const home = new URL(start.url || url.href); // where a redirect led

  // A link to one product means that product, not the whole shop.
  const linked = home.pathname === "/" ? null : productOnPage(html, home.href);
  if (linked) return { products: [linked.product], notes: [], currency: linked.currency };

  const found = (await fromShopify(home, fetcher)) ?? (await fromWooCommerce(home, fetcher)) ?? (await fromPages(home, html, fetcher));
  if (found.products.length) return found;
  const reason = start.ok ? "it doesn't describe its products in a way programs can read" : `it answered with an error (${start.status})`;
  throw new ImportProblem(
    `No products could be read from ${home.hostname}: ${reason}. ` +
      `Export your products there as an Excel or CSV file and choose that. Or open this folder in Claude Code and write: Add the products from ${home.origin}`,
  );
}

function readAddress(address: string): URL {
  const text = address.trim();
  const full = /^https?:\/\//i.test(text) ? text : `https://${text}`;
  if (!text || !URL.canParse(full) || !new URL(full).hostname.includes(".")) throw new ImportProblem("Write a full link, such as https://example.com");
  return new URL(full);
}

async function get(url: string, fetcher: Fetcher): Promise<Response | null> {
  try {
    return await fetcher(url, { headers: { "user-agent": "Mozilla/5.0 (compatible; shop-product-import)", accept: "*/*" }, signal: AbortSignal.timeout(20_000) });
  } catch {
    return null;
  }
}

async function getJson(url: string, fetcher: Fetcher): Promise<Json> {
  const response = await get(url, fetcher);
  return response?.ok ? response.json().catch(() => null) : null;
}

/** Runs a job for every item, a few at a time, so that a small website isn't overloaded. */
async function forEach<T, R>(items: T[], job: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = [];
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await job(items[index]);
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, worker));
  return results;
}

/** Sets a product's own price and stock from its options. */
function withOptions(product: FoundProduct): FoundProduct {
  const { options } = product;
  if (!options.length) return product;
  return { ...product, price: Math.min(...options.map((option) => option.price)), inStock: options.some((option) => option.inStock) };
}

// ---- Shopify ----

async function fromShopify({ origin, pathname }: URL, fetcher: Fetcher): Promise<Found | null> {
  const collection = /\/collections\/[^/]+/.exec(pathname)?.[0] ?? "";
  const items: Json[] = [];
  for (let page = 1; page <= MAX_LIST_PAGES; page++) {
    const batch = (await getJson(`${origin}${collection}/products.json?limit=250&page=${page}`, fetcher))?.products;
    if (!Array.isArray(batch) || (page === 1 && batch.length && !Array.isArray(batch[0].variants))) break;
    items.push(...batch);
    if (batch.length < 250) break;
  }
  if (!items.length) return null;

  const currency = (await getJson(`${origin}/meta.json`, fetcher))?.currency;
  const products = items.flatMap((item): FoundProduct[] => {
    const variants: Json[] = item.variants ?? [];
    if (!variants.length) return [];
    const image = link(item.images?.[0]?.src, origin);
    const options = variants.map((variant): FoundOption => {
      const photo = link(variant.featured_image?.src, origin);
      return { label: plainText(variant.title), price: Number(variant.price), inStock: variant.available !== false, image: photo === image ? "" : photo };
    });
    const isSingle = options.length === 1 && options[0].label === "Default Title";
    const { price, inStock } = options[0];
    return [
      withOptions({ name: plainText(item.title), description: shortText(item.body_html), price, inStock, image, url: `${origin}/products/${item.handle}`, keywords: [], options: isSingle ? [] : options }),
    ];
  });
  return { products, notes: [], currency };
}

// ---- WooCommerce ----

async function fromWooCommerce({ origin }: URL, fetcher: Fetcher): Promise<Found | null> {
  const api = `${origin}/wp-json/wc/store/v1/products`;
  const readAll = async (query: string) => {
    const items: Json[] = [];
    for (let page = 1; page <= MAX_LIST_PAGES; page++) {
      const batch = await getJson(`${api}?per_page=100&page=${page}${query}`, fetcher);
      if (!Array.isArray(batch)) break;
      items.push(...batch);
      if (batch.length < 100) break;
    }
    return items;
  };
  const items = await readAll("");
  if (!items.length || !items[0].prices) return null;
  const hasVariations = items.some((item) => item.variations?.length);
  const variations = new Map<number, Json>((hasVariations ? await readAll("&type=variation") : []).map((variation) => [variation.id, variation]));

  const price = ({ prices }: Json) => roundMoney(Number(prices?.price) / 10 ** (prices?.currency_minor_unit ?? 2));
  const products = items.map((item): FoundProduct => {
    const image = link(item.images?.[0]?.src, origin);
    // Variations name their colour by its short name ("dark-blue"). The product has the full one ("Dark blue").
    const names = new Map<string, string>((item.attributes ?? []).flatMap(({ terms }: Json) => (terms ?? []).map((term: Json) => [term.slug, term.name])));
    const options = (item.variations ?? []).flatMap(({ id, attributes }: Json): FoundOption[] => {
      const variation = variations.get(id);
      const label = (attributes ?? []).map((attribute: Json) => plainText(names.get(attribute.value) ?? attribute.value)).filter(Boolean).join(" / ");
      if (!variation || !label) return [];
      const photo = link(variation.images?.[0]?.src, origin);
      return [{ label, price: price(variation), inStock: variation.is_in_stock !== false, image: photo === image ? "" : photo }];
    });
    return withOptions({
      name: plainText(item.name),
      description: shortText(item.short_description || item.description),
      price: price(item),
      inStock: item.is_in_stock !== false,
      image,
      url: link(item.permalink, origin),
      keywords: [],
      options,
    });
  });
  // An empty price means "ask us". Such a product can't be sold in a chat.
  const priced = products.filter((product, index) => items[index].prices?.price !== "" && Number.isFinite(product.price));
  const notes = products.filter((product) => !priced.includes(product)).map((product) => `${product.name}: left out, it has no price.`);
  return { products: priced, notes, currency: items[0].prices.currency_code };
}

// ---- Any website: its product pages ----

async function fromPages(home: URL, html: string, fetcher: Fetcher): Promise<Found> {
  const pages = home.pathname === "/" ? await pagesInSitemap(home.origin, fetcher) : [];
  if (!pages.length) pages.push(...linksOnPage(html, home));
  const isProduct = (page: string) => /\/(products?|item|items|p|dp|shop)\/[^/]+/i.test(new URL(page).pathname);
  const likely = pages.some(isProduct) ? pages.filter(isProduct) : pages;
  const opened = likely.slice(0, MAX_PAGES);

  const results = await forEach(opened, async (page) => {
    const response = await get(page, fetcher);
    return response?.ok ? productOnPage(await response.text(), page) : null;
  });
  const products = new Map<string, FoundProduct>();
  for (const result of results) if (result) products.set(result.product.name.toLowerCase(), result.product);
  const notes = likely.length > MAX_PAGES ? [`Only the first ${MAX_PAGES} of ${likely.length} pages were opened. An Excel or CSV file has no such limit.`] : [];
  return { products: [...products.values()], notes, currency: results.find((result) => result?.currency)?.currency };
}

async function pagesInSitemap(origin: string, fetcher: Fetcher): Promise<string[]> {
  const robots = await get(`${origin}/robots.txt`, fetcher);
  const named = robots?.ok ? [...(await robots.text()).matchAll(/^sitemap:\s*(\S+)/gim)].map((match) => match[1]) : [];
  const waiting = [...named, ...["sitemap.xml", "sitemap_index.xml", "sitemap-index.xml"].map((file) => `${origin}/${file}`)];
  const seen = new Set<string>();
  const pages = new Set<string>();
  while (waiting.length && seen.size < 60) {
    const address = waiting.shift()!;
    if (seen.has(address) || !URL.canParse(address)) continue;
    seen.add(address);
    const response = await get(address, fetcher);
    if (!response?.ok) continue;
    const bytes = Buffer.from(await response.arrayBuffer());
    const xml = (bytes[0] === 0x1f && bytes[1] === 0x8b ? gunzipSync(bytes) : bytes).toString("utf8");
    const addresses = [...xml.matchAll(/<loc>\s*(?:<!\[CDATA\[)?([^<\]]+)/g)].map((match) => decodeEntities(match[1].trim()));
    if (/<sitemapindex/.test(xml)) {
      const products = addresses.filter((inner) => /product/i.test(inner));
      waiting.unshift(...(products.length ? products : addresses));
    } else {
      for (const page of addresses) if (URL.canParse(page) && isSameSite(page, origin)) pages.add(page);
    }
  }
  return [...pages];
}

function linksOnPage(html: string, home: URL): string[] {
  const links = [...html.matchAll(/<a\s[^>]*?href=["']([^"'#]+)/gi)].map((match) => link(match[1], home.href));
  return [...new Set(links)].filter((page) => page && isSameSite(page, home.origin) && page !== home.href);
}

const siteName = (address: string) => new URL(address).hostname.replace(/^www\./, "");
const isSameSite = (page: string, origin: string) => siteName(page) === siteName(origin);

interface PageProduct {
  product: FoundProduct;
  currency?: string;
}

/** The product a page is about: from its schema.org description, or else from the tags for sharing on Facebook. */
export function productOnPage(html: string, page: string): PageProduct | null {
  const nodes = [...html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)].flatMap((match) => readNodes(match[1]));
  const isType = (node: Json, type: string) => [node["@type"]].flat().includes(type);
  const products = nodes.filter((node) => isType(node, "ProductGroup") || isType(node, "Product"));
  // A list page describes many products, each only briefly. Their own pages have more.
  const main = products.find((node) => isType(node, "ProductGroup")) ?? (products.length === 1 ? products[0] : null);
  return (main && fromSchema(main, page)) ?? (products.length ? null : fromTags(html, page));
}

function readNodes(json: string): Json[] {
  try {
    const parsed: Json = JSON.parse(json.trim());
    return [parsed].flat().flatMap((node) => (node?.["@graph"] ? [node["@graph"]].flat() : [node])).filter((node) => node && typeof node === "object");
  } catch {
    return [];
  }
}

function fromSchema(node: Json, page: string): PageProduct | null {
  const image = schemaImage(node.image, page);
  const variants = [node.hasVariant ?? []].flat().filter((variant: Json) => variant?.offers);
  const options = variants.flatMap((variant: Json): FoundOption[] => {
    const offer = readOffer(variant.offers);
    const own = [variant.color, variant.size, variant.material, variant.pattern].map((value) => plainText(value?.name ?? value)).filter(Boolean);
    const label = own.join(" / ") || plainText(variant.name).replace(plainText(node.name), "").replace(/^[\s\-–:|(]+|\)$/g, "");
    const photo = schemaImage(variant.image, page);
    return offer && label ? [{ label, price: offer.price, inStock: offer.inStock, image: photo === image ? "" : photo }] : [];
  });
  const offer = readOffer(node.offers) ?? readOffer(variants[0]?.offers);
  const name = plainText(node.name);
  if (!offer || !name) return null;
  const product = { name, description: shortText(node.description), price: offer.price, inStock: offer.inStock, image: image || (options[0]?.image ?? ""), url: page.replace(/^http:/, "https:"), keywords: [], options };
  return { product: withOptions(product), currency: offer.currency };
}

function readOffer(offers: Json): { price: number; inStock: boolean; currency?: string } | null {
  const all = [offers ?? []].flat().flatMap((offer: Json) => {
    const details = [offer?.priceSpecification ?? []].flat()[0];
    const written = offer?.price ?? offer?.lowPrice ?? details?.price;
    // Here a point is always the decimal mark.
    const price = typeof written === "number" || /^\d+(\.\d+)?$/.test(written ?? "") ? Number(written) : parseAmount(String(written ?? ""));
    if (price === null) return [];
    return [{ price: roundMoney(price), inStock: !/OutOfStock|SoldOut|Discontinued/i.test(offer.availability ?? ""), currency: offer.priceCurrency ?? details?.priceCurrency }];
  });
  if (!all.length) return null;
  const cheapest = all.reduce((best, offer) => (offer.price < best.price ? offer : best));
  return { ...cheapest, inStock: all.some((offer) => offer.inStock) };
}

function schemaImage(image: Json, page: string): string {
  const first = [image ?? []].flat()[0];
  return link(typeof first === "string" ? first : (first?.url ?? first?.contentUrl), page);
}

function fromTags(html: string, page: string): PageProduct | null {
  const tags = new Map(
    [...html.matchAll(/<meta\s[^>]*>/gi)].map(([tag]) => {
      const value = (name: string) => new RegExp(`\\s${name}=(?:"([^"]*)"|'([^']*)')`, "i").exec(tag)?.slice(1).find((part) => part !== undefined) ?? "";
      return [(value("property") || value("name")).toLowerCase(), value("content")];
    }),
  );
  const tag = (name: string) => tags.get(`product:${name}`) ?? tags.get(`og:${name}`) ?? "";
  const price = parseAmount(tag("price:amount"));
  const name = plainText(tag("title"));
  if (price === null || !name) return null;
  const inStock = !/out|sold/i.test(tag("availability"));
  return {
    product: { name, description: shortText(tag("description")), price: roundMoney(price), inStock, image: link(tag("image"), page), url: page.replace(/^http:/, "https:"), keywords: [], options: [] },
    currency: tag("price:currency") || undefined,
  };
}
