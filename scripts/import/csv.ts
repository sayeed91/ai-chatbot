// Reads a .csv or .tsv table into rows, whatever program saved it.

import type { Row } from "./table.ts";

export function readCsv(file: Uint8Array): Row[] {
  return parse(decode(file));
}

/** Excel saves CSV files in different encodings. */
function decode(file: Uint8Array): string {
  if (file[0] === 0xff && file[1] === 0xfe) return new TextDecoder("utf-16le").decode(file);
  if (file[0] === 0xfe && file[1] === 0xff) return new TextDecoder("utf-16be").decode(file);
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(file);
  } catch {
    return new TextDecoder("windows-1252").decode(file);
  }
}

function parse(text: string): Row[] {
  const separator = findSeparator(text);
  const rows: Row[] = [];
  let row: Row = [];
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

/** The separator used most in the first lines, outside quotes. */
function findSeparator(text: string): string {
  const start = text.slice(0, 5000).replace(/"[^"]*"/g, "").split("\n").slice(0, 5).join("\n");
  const count = (separator: string) => start.split(separator).length;
  return [",", ";", "\t"].reduce((best, separator) => (count(separator) > count(best) ? separator : best));
}
