// Everything an import needs, for the npm commands.

import { readFile } from "./file.ts";
import type { Found } from "./types.ts";
import { downloadTable, type Fetcher, productsFromWebsite } from "./website.ts";

export { readFile } from "./file.ts";
export { mergeProducts } from "./merge.ts";
export { ImportProblem } from "./types.ts";

export async function readLink(address: string, fetcher?: Fetcher): Promise<Found> {
  const table = await downloadTable(address, fetcher);
  return table ? readFile(table.name, table.bytes) : productsFromWebsite(address, fetcher);
}
