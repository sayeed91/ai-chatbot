import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { deflateRawSync } from "node:zlib";
import { bundle, BUNDLE } from "../scripts/import/bundle.ts";
import { ImportProblem, mergeProducts, readFile, readLink } from "../scripts/import/index.ts";
import { findProblems } from "../src/shop/config.ts";
import { demoShop } from "./helpers.ts";

const csv = (text: string) => readFile("products.csv", new TextEncoder().encode(text));

/** A small .xlsx file: a zip archive without checksums, which our reader doesn't need. */
function xlsx(files: Record<string, string>): Buffer {
  const parts: Buffer[] = [];
  const list: Buffer[] = [];
  let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const data = deflateRawSync(text);
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0);
    header.writeUInt16LE(name.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(8, 10);
    entry.writeUInt32LE(data.length, 20);
    entry.writeUInt16LE(name.length, 28);
    entry.writeUInt32LE(at, 42);
    parts.push(header, Buffer.from(name), data);
    list.push(entry, Buffer.from(name));
    at += 30 + name.length + data.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, ...list, end]);
}

/** A website made of fixed answers. */
function website(pages: Record<string, unknown>): typeof fetch {
  return (async (address: string) => {
    const page = pages[address.replace("https://shop.example.com", "")];
    if (page === undefined) return new Response("", { status: 404 });
    return new Response(typeof page === "string" ? page : JSON.stringify(page));
  }) as unknown as typeof fetch;
}

test("the example table gives products the shop can use", async () => {
  const shop = demoShop();
  const found = await readFile("products.csv", readFileSync(join(import.meta.dirname, "../examples/products.csv")));
  const { products, added } = mergeProducts(shop.shop, [], found, true);
  assert.equal(added, 3);
  assert.deepEqual(products[0].options?.map(({ id, price, inStock }) => [id, price, inStock]), [["ceramic-mug-white", 12, true], ["ceramic-mug-blue", 14, true], ["ceramic-mug-black", 14, false]]);
  assert.deepEqual(findProblems({ ...shop, products }), []);
});

test("an Excel file is read from the sheet that has the products", async () => {
  const cell = (reference: string, text: string) => `<c r="${reference}" t="inlineStr"><is><t>${text}</t></is></c>`;
  const file = xlsx({
    "xl/workbook.xml": '<workbook><sheets><sheet name="Info" r:id="rId1"/><sheet name="List" r:id="rId2"/></sheets></workbook>',
    "xl/_rels/workbook.xml.rels": '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Target="/xl/worksheets/sheet2.xml" Id="rId2"/></Relationships>',
    "xl/sharedStrings.xml": "<sst><si><t>Salt &amp; </t></si><si><r><t>Pepper </t></r><r><t>mill</t></r></si></sst>",
    "xl/worksheets/sheet1.xml": `<worksheet><sheetData><row r="1">${cell("A1", "Hello")}</row></sheetData></worksheet>`,
    "xl/worksheets/sheet2.xml": `<worksheet><sheetData><row r="3">${cell("A3", "Name")}${cell("C3", "Price (USD)")}${cell("D3", "Stock")}</row>
      <row r="4"><c r="A4" t="s"><v>1</v></c><c r="B4"/><c r="C4"><v>19.989999999999998</v></c><c r="D4"><v>0</v></c></row>
      <row r="6">${cell("A6", "Lamp")}${cell("C6", "ask us")}</row></sheetData></worksheet>`,
  });
  const { products, notes } = await readFile("Products.XLSX", file);
  assert.deepEqual(products.map(({ name, price, inStock }) => [name, price, inStock]), [["Pepper mill", 19.99, false]]);
  assert.match(notes[0], /^Row 6 \(Lamp\).*not a price/);
  await assert.rejects(() => readFile("a.xlsx", Buffer.from("not a zip file at all, only some text")), ImportProblem);
});

test("tables from Shopify and Google are understood", async () => {
  const shopify = await csv(
    'Handle,Title,Body (HTML),Option1 Value,Variant Price,Variant Inventory Qty,Image Src,Status\nshirt,Shirt,"<p>Soft &amp; light,\nmade of ""cotton""</p>",S,19.99,3,https://x.example/1.jpg,active\nshirt,,,M,21.99,0,,\nshirt,,,,,,https://x.example/2.jpg,\nhat,Hat,,Default Title,9.50,,,active\nold,Old,,Default Title,1.00,,,draft\n',
  );
  assert.deepEqual(shopify.products.map(({ name, price, options }) => [name, price, options.map((o) => `${o.label} ${o.price} ${o.inStock}`)]), [["Shirt", 19.99, ["S 19.99 true", "M 21.99 false"]], ["Hat", 9.5, []]]);
  assert.equal(shopify.products[0].description, 'Soft & light, made of "cotton"');
  assert.deepEqual(shopify.notes, []);

  const google = await csv("id\ttitle\tprice\tsale_price\tavailability\timage_link\n1\tCup\t12.00 USD\t10.00 USD\tout_of_stock\thttp://x.example/c.jpg");
  assert.deepEqual([google.products[0].price, google.products[0].inStock, google.products[0].image], [10, false, "https://x.example/c.jpg"]);
});

test("rows that can't be used are named, and a price is never guessed", async () => {
  const { products, notes } = await csv("Name;Price\nCup;1.234,50\nBowl;10 - 20\nVase;\n;5\nCup;3");
  assert.deepEqual(products.map(({ name, price }) => [name, price]), [["Cup", 1234.5]]);
  assert.deepEqual(notes.map((note) => note.slice(0, 5)), ["Row 3", "Row 4", "Row 5", "Row 6"]);
  await assert.rejects(() => csv("Thing,Money\nCup,3"), /"Name" and "Price".*Thing, Money/);
  await assert.rejects(() => csv(""), /empty/);
  await assert.rejects(() => readFile("list.pdf", new Uint8Array()), /Claude Code/);
});

test("importing again updates products and keeps their ids and other names", async () => {
  const shop = demoShop();
  const { products, added, updated } = mergeProducts(shop.shop, shop.products, await csv("Name,Price,Colour\nceramic mug,13,Blue\nMug,5,\nMug!,6,"), false);
  assert.deepEqual([added, updated, products.length], [2, 1, 5]);
  assert.deepEqual([products[0].id, products[0].keywords, products[0].options?.[0].id], ["mug", ["mug", "cup"], "mug-blue"]);
  assert.deepEqual(products.slice(3).map(({ id }) => id), ["mug-2", "mug-3"]);
  assert.deepEqual(findProblems({ ...shop, products }), []);
});

test("a Shopify shop is read from its product data", async () => {
  const variant = (title: string, price: string, available: boolean) => ({ title, price, available, featured_image: null });
  const { products, currency } = await readLink("shop.example.com", website({
    "/": "<html></html>",
    "/products.json?limit=250&page=1": { products: [
      { title: "Shoe", handle: "shoe", body_html: "<p>Wool</p>", images: [{ src: "https://cdn.example/shoe.png" }], variants: [variant("8", "120.00", true), variant("9", "110.00", false)] },
      { title: "Sock", handle: "sock", body_html: null, images: [], variants: [variant("Default Title", "12.00", false)] },
    ] },
    "/meta.json": { currency: "EUR" },
  }));
  assert.equal(currency, "EUR");
  assert.deepEqual(products.map(({ name, price, inStock, url, options }) => [name, price, inStock, url, options.length]), [["Shoe", 110, true, "https://shop.example.com/products/shoe", 2], ["Sock", 12, false, "https://shop.example.com/products/sock", 0]]);
  assert.match(mergeProducts(demoShop().shop, [], { products, notes: [], currency }, true).notes[0], /EUR/);
});

test("a WooCommerce shop is read from its product data", async () => {
  const api = "/wp-json/wc/store/v1/products?per_page=100&page=1";
  const prices = (price: string) => ({ price, currency_minor_unit: 2, currency_code: "USD" });
  const { products, notes } = await readLink("https://shop.example.com/", website({
    "/": "<html></html>",
    [api]: [
      { id: 1, name: "Tea &#8211; Green", prices: prices("1050"), is_in_stock: true, images: [], permalink: "https://shop.example.com/product/tea", variations: [{ id: 5, attributes: [{ name: "Size", value: "very-big" }] }], attributes: [{ name: "Size", terms: [{ name: "Very big", slug: "very-big" }] }] },
      { id: 2, name: "Tour", prices: prices(""), is_in_stock: true },
    ],
    [`${api}&type=variation`]: [{ id: 5, prices: prices("1250"), is_in_stock: false, images: [] }],
  }));
  assert.deepEqual(products.map(({ name, price, options }) => [name, price, options]), [["Tea – Green", 12.5, [{ label: "Very big", price: 12.5, inStock: false, image: "" }]]]);
  assert.match(notes[0], /Tour.*no price/);
});

test("any other website is read from its product pages", async () => {
  const page = (data: object) => `<html><script type="application/ld+json">${JSON.stringify(data)}</script></html>`;
  const site = website({
    "/": "<html></html>",
    "/robots.txt": "User-agent: *\nSitemap: https://shop.example.com/map.xml",
    "/map.xml": "<sitemapindex><sitemap><loc>https://shop.example.com/product-map.xml</loc></sitemap></sitemapindex>",
    "/product-map.xml": "<urlset>" + ["/about", "/product/cup", "/product/pan", "/product/gone"].map((path) => `<url><loc>https://shop.example.com${path}</loc></url>`).join("") + "<url><loc>https://other.example/product/x</loc></url></urlset>",
    "/product/cup": page({ "@graph": [{ "@type": "Product", name: "Cup", image: ["/cup.jpg"], offers: { "@type": "Offer", price: "1.250", priceCurrency: "USD", availability: "https://schema.org/OutOfStock" } }] }),
    "/product/pan": '<meta property="og:title" content="Pan"><meta content="30.00" property="product:price:amount">',
  });
  const { products } = await readLink("https://shop.example.com", site);
  assert.deepEqual(products.map(({ name, price, inStock, image }) => [name, price, inStock, image]), [["Cup", 1.25, false, "https://shop.example.com/cup.jpg"], ["Pan", 30, true, ""]]);
  assert.equal((await readLink("https://shop.example.com/product/cup", site)).products.length, 1);
  await assert.rejects(readLink("https://shop.example.com", website({ "/": "<html></html>" })), /Excel or CSV/);
  await assert.rejects(readLink("hello"), /full link/);
});

test("a Google Sheet is downloaded as a table", async () => {
  const sheet = (async (address: string) => {
    assert.equal(address, "https://docs.google.com/spreadsheets/d/abc-1/export?format=csv&gid=7");
    return new Response("Name,Price\nCup,3", { headers: { "content-type": "text/csv" } });
  }) as unknown as typeof fetch;
  assert.equal((await readLink("https://docs.google.com/spreadsheets/d/abc-1/edit#gid=7", sheet)).products[0].price, 3);
});

test("the shop form has the newest import code", async () => {
  assert.equal(readFileSync(BUNDLE, "utf8"), await bundle(), "Run: npm run build-form");
});
