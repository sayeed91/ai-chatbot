// Made by `npm run build-form` from scripts/import/. Don't change it here.
"use strict";
var productImport = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // scripts/import/browser.ts
  var browser_exports = {};
  __export(browser_exports, {
    mergeProducts: () => mergeProducts,
    readFile: () => readFile
  });

  // scripts/import/csv.ts
  function readCsv(file) {
    return parse(decode(file));
  }
  function decode(file) {
    if (file[0] === 255 && file[1] === 254) return new TextDecoder("utf-16le").decode(file);
    if (file[0] === 254 && file[1] === 255) return new TextDecoder("utf-16be").decode(file);
    try {
      return new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(file);
    } catch {
      return new TextDecoder("windows-1252").decode(file);
    }
  }
  function parse(text) {
    const separator = findSeparator(text);
    const rows = [];
    let row = [];
    let cell = "";
    let isQuoted = false;
    const endCell = () => {
      row.push(cell.trim());
      cell = "";
    };
    const endRow = () => {
      endCell();
      rows.push(row);
      row = [];
    };
    for (let i = 0; i < text.length; i++) {
      const letter = text[i];
      if (isQuoted) {
        if (letter !== '"') cell += letter;
        else if (text[i + 1] === '"') cell += text[++i];
        else isQuoted = false;
      } else if (letter === '"' && !cell.trim()) {
        isQuoted = true;
        cell = "";
      } else if (letter === separator) endCell();
      else if (letter === "\n") endRow();
      else if (letter !== "\r") cell += letter;
    }
    if (cell || row.length) endRow();
    return rows;
  }
  function findSeparator(text) {
    const start = text.slice(0, 5e3).replace(/"[^"]*"/g, "").split("\n").slice(0, 5).join("\n");
    const count = (separator) => start.split(separator).length;
    return [",", ";", "	"].reduce((best, separator) => count(separator) > count(best) ? separator : best);
  }

  // src/shop/money.ts
  var ZEROS = [1632, 1776, 2406, 2534, 2662, 2790, 3046, 3174, 3302, 3430];
  function plainDigits(text) {
    return text.replace(/\p{Nd}/gu, (digit) => {
      const code = digit.codePointAt(0);
      const zero = ZEROS.find((z) => code >= z && code <= z + 9);
      return zero === void 0 ? digit : String(code - zero);
    });
  }
  var roundMoney = (amount) => Math.round(amount * 100) / 100;
  function parseAmount(text) {
    let number = plainDigits(text).replace(/[\s'\u2019]/g, "");
    const decimal = Math.max(number.lastIndexOf("."), number.lastIndexOf(","));
    const mark = number[decimal];
    const isThousands = /^[1-9]\d{0,2}([.,]\d{3})+$/.test(number) && new Set(number.match(/[.,]/g)).size === 1;
    if (isThousands || number.split(mark).length > 2) number = number.replace(/[.,]/g, "");
    else if (decimal >= 0) number = `${number.slice(0, decimal).replace(/[.,]/g, "")}.${number.slice(decimal + 1)}`;
    return /^\d*\.?\d+$/.test(number) ? Number(number) : null;
  }

  // scripts/import/text.ts
  var ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", times: "×", deg: "°" };
  var MAX_DESCRIPTION = 500;
  function decodeEntities(text) {
    return text.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (whole, decimal, hex, name) => {
      if (name) return ENTITIES[name.toLowerCase()] ?? whole;
      const code = decimal ? Number(decimal) : parseInt(hex, 16);
      return code > 0 && code <= 1114111 ? String.fromCodePoint(code) : "";
    });
  }
  function plainText(html) {
    const text = String(html ?? "").replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, " ").replace(/<\/?[a-z][^>]*>/gi, " ");
    return decodeEntities(text).replace(/\s+/g, " ").trim();
  }
  function shortText(html) {
    const text = plainText(html);
    if (text.length <= MAX_DESCRIPTION) return text;
    return `${text.slice(0, MAX_DESCRIPTION).replace(/\s+\S*$/, "")}…`;
  }
  function link(value, base) {
    const text = decodeEntities(String(value ?? "")).trim();
    if (!text || !base && !/^(https?:)?\/\//i.test(text) || !URL.canParse(text, base ?? "https://x.invalid")) return "";
    const url = new URL(text, base ?? "https://x.invalid");
    if (url.protocol === "http:") url.protocol = "https:";
    return url.protocol === "https:" ? url.href : "";
  }

  // scripts/import/types.ts
  var ImportProblem = class extends Error {
  };

  // scripts/import/table.ts
  var COLUMNS = {
    name: ["name", "product name", "title", "product title", "product", "item", "item name"],
    salePrice: ["sale price", "discount price", "offer price"],
    price: ["price", "selling price", "variant price", "regular price", "unit price", "retail price", "mrp"],
    description: ["description", "short description", "body html", "details", "product description", "about", "info"],
    image: ["image", "photo", "image link", "photo link", "image url", "images", "image src", "picture", "variant image"],
    url: ["url", "link", "product link", "product url", "product page", "permalink", "page"],
    stock: ["in stock", "stock", "availability", "stock status", "available", "quantity", "qty", "inventory", "variant inventory qty"],
    keywords: ["other names", "keywords", "search words"],
    group: ["handle", "item group id", "group", "parent"],
    status: ["status"]
  };
  var OPTIONS = ["option", "options", "variant", "variation", "option1 value", "option2 value", "option3 value", "color", "colour", "size", "material", "pattern"];
  var plainHeader = (cell) => String(cell).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  function findColumns(header) {
    const names = header.map(plainHeader);
    const short = header.map((cell) => plainHeader(String(cell).replace(/\(.*?\)|\[.*?\]/g, "")));
    const find = (wanted) => wanted.flatMap((name) => names.flatMap((_, index) => names[index] === name || short[index] === name ? [index] : []));
    const columns = Object.fromEntries(Object.entries(COLUMNS).map(([column, wanted]) => [column, find(wanted)]));
    return { ...columns, options: find(OPTIONS).sort((a, b) => a - b) };
  }
  function productsFromTable(rows) {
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
    const found = /* @__PURE__ */ new Map();
    const notes = [];
    let lastGroup = "";
    rows.slice(start + 1).forEach((row, index) => {
      const cell = (column) => columns[column].map((at) => row[at] ?? "").find((value) => value !== "") ?? "";
      const text = (column) => plainText(cell(column));
      const note = (problem) => notes.push(`Row ${start + index + 2}${text("name") ? ` (${text("name")})` : ""}: ${problem}`);
      if (row.every((value) => value === "" || value === void 0) || /^(draft|archived)$/i.test(text("status"))) return;
      const written = cell("salePrice") !== "" ? cell("salePrice") : cell("price");
      const price = readPrice(written);
      const group = text("group");
      const isSameGroup = group !== "" && group === lastGroup;
      if (group) lastGroup = group;
      if (!text("name") && !isSameGroup) return note("left out, it has no name.");
      if (price === null) {
        if (text("name") || written !== "") note(written === "" ? "left out, it has no price." : `left out, "${written}" is not a price.`);
        return;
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
  function readPrice(cell) {
    if (typeof cell === "number") return cell >= 0 ? roundMoney(cell) : null;
    const numbers = cell.match(/\p{Nd}(?:[\p{Nd}.,'\u2019\s]*\p{Nd})?/gu) ?? [];
    const amount = numbers.length === 1 && !/-\s*\p{Sc}?\s*\p{Nd}/u.test(cell) ? parseAmount(numbers[0]) : null;
    return amount === null ? null : roundMoney(amount);
  }
  function readStock(cell) {
    if (typeof cell === "number" || /^-?\d+(\.\d+)?$/.test(cell)) return Number(cell) > 0;
    return !/^(no|n|false|none|out|unavailable|not available|discontinued)$|out[\s_-]*of[\s_-]*stock|sold[\s_-]*out/i.test(cell.trim());
  }
  var firstLink = (cell) => link(String(cell).split(/,\s*(?=https?:)|[;|\s]+(?=https?:)/)[0]);

  // scripts/import/xlsx.ts
  async function readXlsx(file) {
    try {
      const parts = unzip(file);
      const xml = async (name) => (await parts.get(name)?.() ?? "").replace(/<(\/?)\w+:/g, "<$1");
      const texts = blocks(await xml("xl/sharedStrings.xml"), "si").map(({ content }) => textIn(content));
      const targets = new Map(blocks(await xml("xl/_rels/workbook.xml.rels"), "Relationship").map(({ attributes }) => [attribute(attributes, "Id"), attribute(attributes, "Target")]));
      const sheets = blocks(await xml("xl/workbook.xml"), "sheet").map(({ attributes }) => targets.get(attribute(attributes, "r:id")) ?? "");
      if (!sheets.length) throw new Error("no sheets");
      return await Promise.all(sheets.map(async (target) => readSheet(await xml(target.startsWith("/") ? target.slice(1) : `xl/${target}`), texts)));
    } catch {
      throw new ImportProblem("This Excel file can't be opened. If it has a password, remove it. Or save it as CSV and try again.");
    }
  }
  function readSheet(xml, texts) {
    const rows = [];
    for (const { attributes, content } of blocks(xml, "row")) {
      const row = [];
      for (const cell of blocks(content, "c")) {
        const column = columnNumber(attribute(cell.attributes, "r")) ?? row.length;
        while (row.length < column) row.push("");
        row[column] = cellValue(attribute(cell.attributes, "t"), cell.content, texts);
      }
      const number = Number(attribute(attributes, "r"));
      while (number && number < 11e5 && rows.length < number - 1) rows.push([]);
      rows.push(row);
    }
    return rows;
  }
  function cellValue(type, content, texts) {
    if (type === "inlineStr") return textIn(content).trim();
    const value = decodeEntities(blocks(content, "v")[0]?.content ?? "");
    if (type === "s") return (texts[Number(value)] ?? "").trim();
    if (type === "b") return value === "1" ? "yes" : "no";
    if (type === "str" || type === "e" || type === "d" || value === "") return type === "e" ? "" : value.trim();
    return Number(value);
  }
  function columnNumber(reference) {
    const letters = /^[A-Z]+/.exec(reference)?.[0];
    return letters ? [...letters].reduce((number, letter) => number * 26 + letter.charCodeAt(0) - 64, 0) - 1 : null;
  }
  function blocks(xml, name) {
    const pattern = new RegExp(`<${name}(\\s(?:"[^"]*"|[^>"])*?)?(?:/>|>([\\s\\S]*?)</${name}>)`, "g");
    return [...xml.matchAll(pattern)].map(([, attributes = "", content = ""]) => ({ attributes, content }));
  }
  var attribute = (attributes, name) => decodeEntities(new RegExp(`\\s${name}="([^"]*)"`).exec(attributes)?.[1] ?? "");
  function textIn(xml) {
    return blocks(xml.replace(/<rPh[\s\S]*?<\/rPh>/g, ""), "t").map(({ content }) => decodeEntities(content)).join("");
  }
  function unzip(zip) {
    const files = /* @__PURE__ */ new Map();
    const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
    let end = zip.length - 22;
    while (view.getUint32(end, true) !== 101010256) end--;
    let entry = view.getUint32(end + 16, true);
    for (let left = view.getUint16(end + 10, true); left > 0; left--) {
      const method = view.getUint16(entry + 10, true);
      const size = view.getUint32(entry + 20, true);
      const nameLength = view.getUint16(entry + 28, true);
      const header = view.getUint32(entry + 42, true);
      const name = new TextDecoder().decode(zip.subarray(entry + 46, entry + 46 + nameLength));
      files.set(name, () => {
        const start = header + 30 + view.getUint16(header + 26, true) + view.getUint16(header + 28, true);
        const data = new Blob([zip.slice(start, start + size)]);
        return new Response(method === 0 ? data : data.stream().pipeThrough(new DecompressionStream("deflate-raw"))).text();
      });
      entry += 46 + nameLength + view.getUint16(entry + 30, true) + view.getUint16(entry + 32, true);
    }
    return files;
  }

  // scripts/import/file.ts
  async function readFile(name, bytes) {
    if (/\.(csv|tsv|txt)$/i.test(name)) return productsFromTable(readCsv(bytes));
    if (!/\.xlsx$/i.test(name)) {
      throw new ImportProblem(
        "Choose an Excel (.xlsx) or CSV file. From other table programs, save it as one of these. For a PDF, Word file or photo, put it in this folder, open the folder in Claude Code and write: Add the products from this file"
      );
    }
    let problem;
    for (const rows of await readXlsx(bytes)) {
      try {
        return productsFromTable(rows);
      } catch (error) {
        problem ??= error;
      }
    }
    throw problem;
  }

  // scripts/import/merge.ts
  function mergeProducts(shop, current, found, replace) {
    if (!found.products.length) throw new ImportProblem(["No products were found.", ...found.notes].join("\n"));
    const products = replace ? [] : [...current];
    const used = new Set(products.flatMap((product) => [product.id, ...(product.options ?? []).map((option) => option.id)]));
    let updated = 0;
    for (const item of found.products) {
      const isSame = (product2) => product2.name.toLowerCase() === item.name.toLowerCase() || item.url !== "" && product2.url === item.url;
      const index = products.findIndex(isSame);
      const product = toProduct(item, products[index], used);
      if (index >= 0) products[index] = product;
      else products.push(product);
      if (index >= 0) updated++;
    }
    return { products, updated, added: found.products.length - updated, notes: [...currencyNote(shop, found.currency), ...photoNote(found.products), ...found.notes] };
  }
  function toProduct(item, old, used) {
    const id = old?.id ?? makeId(item.name, "product", used);
    const options = item.options.map((option) => {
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
      keywords: item.keywords.length ? item.keywords : old?.keywords ?? [],
      options
    };
  }
  function makeId(name, prefix, used) {
    const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
    let id = base || `${prefix}-1`;
    for (let number = 2; used.has(id); number++) id = `${base || prefix}-${number}`;
    used.add(id);
    return id;
  }
  function photoNote(products) {
    const count = products.filter(({ image }) => /\.(webp|avif|gif|svg)(\?|$)/i.test(image)).length;
    return count ? [`Photos that are not JPG or PNG: ${count}. WhatsApp can't show those, so use other photo links if you can.`] : [];
  }
  function currencyNote({ currency }, code) {
    const own = [currency.symbol, ...currency.words].map((word) => word.toLowerCase());
    if (!code || own.includes(code.toLowerCase())) return [];
    return [`Check the prices: they are in ${code} there, but your shop uses ${currency.symbol}. The numbers were not converted.`];
  }
  return __toCommonJS(browser_exports);
})();
