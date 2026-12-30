// Reads the products of an Excel or CSV file.

import { readCsv } from "./csv.ts";
import { productsFromTable } from "./table.ts";
import { type Found, ImportProblem } from "./types.ts";
import { readXlsx } from "./xlsx.ts";

export async function readFile(name: string, bytes: Uint8Array): Promise<Found> {
  if (/\.(csv|tsv|txt)$/i.test(name)) return productsFromTable(readCsv(bytes));
  if (!/\.xlsx$/i.test(name)) {
    throw new ImportProblem(
      "Choose an Excel (.xlsx) or CSV file. From other table programs, save it as one of these. " +
        "For a PDF, Word file or photo, put it in this folder, open the folder in Claude Code and write: Add the products from this file",
    );
  }
  // The first sheet with a product table counts. If there is none, the first sheet's problem is the most helpful one.
  let problem: unknown;
  for (const rows of await readXlsx(bytes)) {
    try {
      return productsFromTable(rows);
    } catch (error) {
      problem ??= error;
    }
  }
  throw problem;
}
