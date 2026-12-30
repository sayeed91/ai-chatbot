// Reads the sheets of an Excel file (.xlsx). Such a file is a zip archive with XML files inside.

import type { Row } from "./table.ts";
import { decodeEntities } from "./text.ts";
import { ImportProblem } from "./types.ts";

/** The rows of every sheet, in the order of the tabs. */
export async function readXlsx(file: Uint8Array): Promise<Row[][]> {
  try {
    const parts = unzip(file);
    const xml = async (name: string) => ((await parts.get(name)?.()) ?? "").replace(/<(\/?)\w+:/g, "<$1"); // some programs write <x:row>
    const texts = blocks(await xml("xl/sharedStrings.xml"), "si").map(({ content }) => textIn(content));
    const targets = new Map(blocks(await xml("xl/_rels/workbook.xml.rels"), "Relationship").map(({ attributes }) => [attribute(attributes, "Id"), attribute(attributes, "Target")]));
    const sheets = blocks(await xml("xl/workbook.xml"), "sheet").map(({ attributes }) => targets.get(attribute(attributes, "r:id")) ?? "");
    if (!sheets.length) throw new Error("no sheets");
    return await Promise.all(sheets.map(async (target) => readSheet(await xml(target.startsWith("/") ? target.slice(1) : `xl/${target}`), texts)));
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
function unzip(zip: Uint8Array): Map<string, () => Promise<string>> {
  const files = new Map<string, () => Promise<string>>();
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  let end = zip.length - 22;
  while (view.getUint32(end, true) !== 0x06054b50) end--; // runs out of the file when it isn't a zip archive
  let entry = view.getUint32(end + 16, true);
  for (let left = view.getUint16(end + 10, true); left > 0; left--) {
    const method = view.getUint16(entry + 10, true);
    const size = view.getUint32(entry + 20, true);
    const nameLength = view.getUint16(entry + 28, true);
    const header = view.getUint32(entry + 42, true);
    const name = new TextDecoder().decode(zip.subarray(entry + 46, entry + 46 + nameLength));
    files.set(name, () => {
      const start = header + 30 + view.getUint16(header + 26, true) + view.getUint16(header + 28, true);
      const data = new Blob([zip.slice(start, start + size) as Uint8Array<ArrayBuffer>]);
      return new Response(method === 0 ? data : data.stream().pipeThrough(new DecompressionStream("deflate-raw"))).text();
    });
    entry += 46 + nameLength + view.getUint16(entry + 30, true) + view.getUint16(entry + 32, true);
  }
  return files;
}
