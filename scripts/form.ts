// npm run form: opens the shop form in the browser. What you fill in is saved in shop.config.json.
// It runs only on this computer.

import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { buffer, json } from "node:stream/consumers";
import { ImportProblem, readLink } from "./import/index.ts";
import { findProblems, NO_PRODUCTS, type ShopConfig } from "../src/shop/config.ts";
import { CONFIG_FILE, ROOT } from "./project.ts";

const PORT = Number(process.env.PORT ?? 4321);
const ADDRESS = `http://localhost:${PORT}`;

const PRODUCT_FILES = "product-files";

const FILES: Record<string, [string, string]> = {
  "/": ["form.html", "text/html"],
  "/example-products.csv": ["../examples/products.csv", "text/csv"],
  "/form.css": ["form.css", "text/css"],
  "/import.js": ["import.js", "text/javascript"],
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
    const config = (await json(request).catch(() => null)) as ShopConfig | null;
    const isWaiting = Boolean(config?.productSources?.length); // Claude adds the products during setup
    const problems = findProblems(config).filter((problem) => !(isWaiting && problem === NO_PRODUCTS));
    if (!problems.length) writeFileSync(CONFIG_FILE, `${JSON.stringify(config, null, 2)}\n`);
    return send(200, "application/json", JSON.stringify({ problems }));
  }

  if (request.method === "POST" && request.url === "/import") {
    const { link } = (await json(request)) as { link: string };
    return send(200, "application/json", JSON.stringify(await readProducts(link)));
  }

  if (request.method === "POST" && request.url?.startsWith("/file?")) {
    const name = new URL(request.url, ADDRESS).searchParams.get("name") ?? "";
    return send(200, "application/json", JSON.stringify({ path: keepFile(name, await buffer(request)) }));
  }

  const [file, type] = FILES[request.url ?? ""] ?? [];
  if (request.method !== "GET" || !file) return send(404, "text/plain", "Not found");
  send(200, type, readFileSync(join(ROOT, "setup", file)));
});

/** The products of a website or an online table. The form shows them before anything is saved. */
async function readProducts(link: string) {
  try {
    return { found: await readLink(link) };
  } catch (error) {
    if (!(error instanceof ImportProblem)) console.error(error);
    return { problem: (error as Error).message };
  }
}

/** Keeps a PDF, photo or Word file for Claude to read. Returns its path in the project. */
function keepFile(name: string, bytes: Uint8Array): string {
  const safe = basename(name).replace(/[^\p{L}\p{M}\p{N}._ -]/gu, "_").replace(/^\.+/, "");
  mkdirSync(join(ROOT, PRODUCT_FILES), { recursive: true });
  writeFileSync(join(ROOT, PRODUCT_FILES, safe || "file"), bytes);
  return `${PRODUCT_FILES}/${safe || "file"}`;
}

server.listen(PORT, "localhost", () => {
  console.log(`The shop form is open at ${ADDRESS}\nPress Ctrl+C here when you are done.`);
  if (process.env.NO_BROWSER) return;
  const [command, ...args] = { darwin: ["open"], win32: ["cmd", "/c", "start", ""] }[process.platform as string] ?? ["xdg-open"];
  spawn(command, [...args, ADDRESS], { stdio: "ignore" }).on("error", () => {}); // then they open the address themselves
});
