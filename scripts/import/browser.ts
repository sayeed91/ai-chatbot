// The part of the import that also runs inside the shop form, so that the form works when it is opened with a double click.
// A page opened that way can't load TypeScript, so `npm run build-form` turns this into setup/import.js.

export { readFile } from "./file.ts";
export { mergeProducts } from "./merge.ts";
