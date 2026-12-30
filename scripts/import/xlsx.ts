// Reads the sheets of an Excel file (.xlsx). Such a file is a zip archive with XML files inside.

import { inflateRawSync } from "node:zlib";
import type { Row } from "./table.ts";
import { decodeEntities } from "./text.ts";
import { ImportProblem } from "./types.ts";

const MAX_SIZE = 200 * 1024 * 1024;

/** The rows of every sheet, in the order of the tabs. */
export function readXlsx(file: Uint8Array): Row[][] {
  try {
    const parts = unzip(Buffer.from(file));
    const xml = (name: string) => (parts.get(name)?.() ?? "").replace(/<(\/?)\w+:/g, "<$1"); // some programs write <x:row>
    const texts = blocks(xml("xl/sharedStrings.xml"), "si").map(({ content }) => textIn(content));
    const targets = new Map(blocks(xml("xl/_rels/workbook.xml.rels"), "Relationship").map(({ attributes }) => [attribute(attributes, "Id"), attribute(attributes, "Target")]));
    const sheets = blocks(xml("xl/workbook.xml"), "sheet").map(({ attributes }) => targets.get(attribute(attributes, "r:id")) ?? "");
    if (!sheets.length) throw new Error("no sheets");
    return sheets.map((target) => readSheet(xml(target.startsWith("/") ? target.slice(1) : `xl/${target}`), texts));
  } catch {
    throw new ImportProblem("This Excel file can't be opened. If it has a password, remove it. Or save it as CSV and try again.");
  }
}

function readSheet(xml: string, texts: string[]): Row[] {
  const rows: Row[] = [];
  for (const { attributes, content } of blocks(xml, "row")) {
    const row: Row = [];
    for (const cell of blocks(content, "c")) {
      const column = columnNumber(attribute(cell.attributes, "r")) ?? row.length;
      while (row.length < column) row.push("");
      row[column] = cellValue(attribute(cell.attributes, "t"), cell.content, texts);
    }
    // Empty rows are left out of the file. Keeping them makes our row numbers the same as in Excel.
    const number = Number(attribute(attributes, "r"));
    while (number && number < 1_100_000 && rows.length < number - 1) rows.push([]);
    rows.push(row);
  }
  return rows;
}

function cellValue(type: string, content: string, texts: string[]): string | number {
  if (type === "inlineStr") return textIn(content).trim();
  const value = decodeEntities(blocks(content, "v")[0]?.content ?? "");
  if (type === "s") return (texts[Number(value)] ?? "").trim();
  if (type === "b") return value === "1" ? "yes" : "no";
  if (type === "str" || type === "e" || type === "d" || value === "") return type === "e" ? "" : value.trim();
  return Number(value);
}

/** "C12" → 2 */
function columnNumber(reference: string): number | null {
  const letters = /^[A-Z]+/.exec(reference)?.[0];
  return letters ? [...letters].reduce((number, letter) => number * 26 + letter.charCodeAt(0) - 64, 0) - 1 : null;
}

/** Every <name …>…</name> or <name …/>. These elements never contain another of the same name. */
function blocks(xml: string, name: string): { attributes: string; content: string }[] {
  const pattern = new RegExp(`<${name}(\\s(?:"[^"]*"|[^>"])*?)?(?:/>|>([\\s\\S]*?)</${name}>)`, "g");
  return [...xml.matchAll(pattern)].map(([, attributes = "", content = ""]) => ({ attributes, content }));
}

const attribute = (attributes: string, name: string) => decodeEntities(new RegExp(`\\s${name}="([^"]*)"`).exec(attributes)?.[1] ?? "");

/** The text of a cell, whose parts may have their own style. <rPh> is a reading aid for Japanese. */
function textIn(xml: string): string {
  return blocks(xml.replace(/<rPh[\s\S]*?<\/rPh>/g, ""), "t").map(({ content }) => decodeEntities(content)).join("");
}

/** The files in a zip archive, each opened only when it is needed. */
function unzip(zip: Buffer): Map<string, () => string> {
  const files = new Map<string, () => string>();
  const end = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
  let entry = zip.readUInt32LE(end + 16);
  for (let left = zip.readUInt16LE(end + 10); left > 0; left--) {
    const method = zip.readUInt16LE(entry + 10);
    const size = zip.readUInt32LE(entry + 20);
    const nameLength = zip.readUInt16LE(entry + 28);
    const header = zip.readUInt32LE(entry + 42);
    const name = zip.toString("utf8", entry + 46, entry + 46 + nameLength);
    files.set(name, () => {
      const start = header + 30 + zip.readUInt16LE(header + 26) + zip.readUInt16LE(header + 28);
      const data = zip.subarray(start, start + size);
      return (method === 0 ? data : inflateRawSync(data, { maxOutputLength: MAX_SIZE })).toString("utf8");
    });
    entry += 46 + nameLength + zip.readUInt16LE(entry + 30) + zip.readUInt16LE(entry + 32);
  }
  return files;
}
