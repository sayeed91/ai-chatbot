// npm run form: opens the shop form in the browser. What you fill in is saved in shop.config.json.
// It runs only on this computer.

import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { json } from "node:stream/consumers";
import { ImportProblem, mergeProducts, readFile, readLink } from "./import/index.ts";
import { findProblems, type Product, type ShopConfig } from "../src/shop/config.ts";
import { CONFIG_FILE, ROOT } from "./project.ts";

const PORT = Number(process.env.PORT ?? 4321);
const ADDRESS = `http://localhost:${PORT}`;

const FILES: Record<string, [string, string]> = {
  "/": ["form.html", "text/html"],
  "/example-products.csv": ["../examples/products.csv", "text/csv"],
  "/form.css": ["form.css", "text/css"],
  "/form.js": ["form.js", "text/javascript"],
  "/defaults.js": ["defaults.js", "text/javascript"],
};

const server = createServer(async (request, response) => {
  const send = (status: number, type: string, body: string | Buffer) =>
    response.writeHead(status, { "content-type": `${type}; charset=utf-8`, "cache-control": "no-store" }).end(body);

  // Only the form itself may read or save, not another website that is open in the browser.
  const { host, origin } = request.headers;
  if (host !== `localhost:${PORT}` || (origin && origin !== ADDRESS)) return send(403, "text/plain", "Not allowed");

  if (request.method === "GET" && request.url === "/config") return send(200, "application/json", readFileSync(CONFIG_FILE));

  if (request.method === "POST" && request.url === "/config") {
    const config = await json(request).catch(() => null);
    const problems = findProblems(config);
    if (!problems.length) writeFileSync(CONFIG_FILE, `${JSON.stringify(config, null, 2)}\n`);
    return send(200, "application/json", JSON.stringify({ problems }));
  }

  if (request.method === "POST" && request.url === "/import") {
    return send(200, "application/json", JSON.stringify(await importProducts((await json(request)) as ImportRequest)));
  }

  const [file, type] = FILES[request.url ?? ""] ?? [];
  if (request.method !== "GET" || !file) return send(404, "text/plain", "Not found");
  send(200, type, readFileSync(join(ROOT, "setup", file)));
});

interface ImportRequest {
  file?: { name: string; base64: string };
  link?: string;
  shop: ShopConfig["shop"];
  products: Product[];
  replace: boolean;
}

/** The new product list. Nothing is saved yet: the person looks through it in the form first. */
async function importProducts({ file, link, shop, products, replace }: ImportRequest) {
  try {
    const found = file ? readFile(file.name, Buffer.from(file.base64, "base64")) : await readLink(link ?? "");
    return mergeProducts(shop, products, found, replace);
  } catch (error) {
    if (error instanceof ImportProblem) return { problem: error.message };
    console.error(error);
    return { problem: `The products can't be read: ${(error as Error).message}` };
  }
}

server.listen(PORT, "localhost", () => {
  console.log(`The shop form is open at ${ADDRESS}\nPress Ctrl+C here when you are done.`);
  if (process.env.NO_BROWSER) return;
  const [command, ...args] = { darwin: ["open"], win32: ["cmd", "/c", "start", ""] }[process.platform as string] ?? ["xdg-open"];
  spawn(command, [...args, ADDRESS], { stdio: "ignore" }).on("error", () => {}); // then they open the address themselves
});
