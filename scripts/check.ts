// npm run check: looks for mistakes in shop.config.json (these stop a deploy) and says what is not set up yet.

import { readFileSync } from "node:fs";
import { catalogText } from "../src/shop/catalog.ts";
import { readSecrets, readShop, WRANGLER_FILE } from "./project.ts";

const shop = readShop();
const secrets = readSecrets();
const wrangler = readFileSync(WRANGLER_FILE, "utf8");
const provider = /"AI_PROVIDER":\s*"(\w+)"/.exec(wrangler)?.[1];
const { whatsapp, messenger, instagram } = shop.channels;

/** About 50,000 tokens. The AI reads the product list for every answer. */
const LONG_CATALOG = 200_000;

const sources = shop.productSources ?? [];

const open: [boolean, string][] = [
  [wrangler.includes("PASTE-YOUR-DATABASE-ID"), "The database id is missing in wrangler.jsonc (docs/2-put-online.md)."],
  [sources.length > 0, `Products still have to be read from: ${sources.join(", ")}. In Claude Code, write: Set up my shop`],
  [provider === "demo", 'The bot gives demo answers. Choose "claude" or "gemini" as AI_PROVIDER in wrangler.jsonc.'],
  [provider === "claude" && !secrets.ANTHROPIC_API_KEY, "ANTHROPIC_API_KEY is missing in .dev.vars."],
  [provider === "gemini" && !secrets.GEMINI_API_KEY, "GEMINI_API_KEY is missing in .dev.vars."],
  [!secrets.INBOX_PASSWORD, "There is no inbox password yet. Run: npm run keys"],
  [!whatsapp.phoneNumberId && !messenger.pageId && !instagram.accountId, "No channel is connected yet (docs/3-connect-meta.md)."],
  [Boolean(whatsapp.phoneNumberId) && !secrets.WHATSAPP_TOKEN, "WHATSAPP_TOKEN is missing in .dev.vars."],
  [Boolean(messenger.pageId) && !secrets.MESSENGER_TOKEN, "MESSENGER_TOKEN is missing in .dev.vars."],
  [Boolean(instagram.accountId) && !secrets.INSTAGRAM_TOKEN, "INSTAGRAM_TOKEN is missing in .dev.vars."],
  [catalogText(shop).length > LONG_CATALOG, "The product list is very long, which makes every answer slower and more expensive. Shorten descriptions or leave out products."],
  [shop.bot.mode !== "live", `The bot is in "${shop.bot.mode}" mode. Set bot.mode to "live" when you are ready for customers.`],
];

console.log(`✔ shop.config.json is fine: ${shop.shop.name}, ${shop.products.length} products.`);
const missing = open.filter(([isOpen]) => isOpen).map(([, text]) => `  - ${text}`);
if (missing.length) console.log(`\nStill to do:\n${missing.join("\n")}`);
