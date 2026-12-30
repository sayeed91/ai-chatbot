// Writing amounts, and finding amounts in text so the AI can't quote a wrong price.

import type { ShopConfig } from "./config.ts";

/** Code points of "0" in number systems customers and the AI may use. */
const ZEROS = [0x0660, 0x06f0, 0x0966, 0x09e6, 0x0a66, 0x0ae6, 0x0be6, 0x0c66, 0x0ce6, 0x0d66];

/** Digits of any script as 0–9. */
export function plainDigits(text: string): string {
  return text.replace(/\p{Nd}/gu, (digit) => {
    const code = digit.codePointAt(0)!;
    const zero = ZEROS.find((z) => code >= z && code <= z + 9);
    return zero === undefined ? digit : String(code - zero);
  });
}

export const roundMoney = (amount: number) => Math.round(amount * 100) / 100;

export function formatMoney(config: ShopConfig, amount: number): string {
  const { symbol } = config.shop.currency;
  const rounded = roundMoney(amount);
  return `${symbol}${/\p{L}$/u.test(symbol) ? " " : ""}${Number.isInteger(rounded) ? rounded : rounded.toFixed(2)}`;
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The number in "1,200", "19.99", "1.234,50" or "1 200", or null. One point or comma before exactly three digits is a thousands mark. */
export function parseAmount(text: string): number | null {
  let number = plainDigits(text).replace(/[\s'\u2019]/g, "");
  const decimal = Math.max(number.lastIndexOf("."), number.lastIndexOf(","));
  const mark = number[decimal];
  const isThousands = /^[1-9]\d{0,2}([.,]\d{3})+$/.test(number) && new Set(number.match(/[.,]/g)).size === 1;
  if (isThousands || number.split(mark).length > 2) number = number.replace(/[.,]/g, "");
  else if (decimal >= 0) number = `${number.slice(0, decimal).replace(/[.,]/g, "")}.${number.slice(decimal + 1)}`;
  return /^\d*\.?\d+$/.test(number) ? Number(number) : null;
}

/** Every amount of money in a text: "$350", "USD 350", "350 dollars". */
export function findAmounts(config: ShopConfig, text: string): number[] {
  const { symbol, words } = config.shop.currency;
  const number = "(\\d(?:[\\d.,]*\\d)?)";
  const names = [symbol, ...words].filter(Boolean);
  // A name made of letters must stand alone: "rs" is not in "pairs 5".
  const before = names.map((name) => `${/^\p{L}/u.test(name) ? "(?<![\\p{L}\\p{M}])" : ""}${escapeRegExp(name)}`).join("|");
  const after = names.map(escapeRegExp).join("|");
  const pattern = new RegExp(`(?:${before})\\.?\\s*${number}|${number}\\s*(?:${after})(?![\\p{L}\\p{M}])`, "giu");
  return [...plainDigits(text).matchAll(pattern)].flatMap((match) => {
    const amount = parseAmount(match[1] ?? match[2]);
    return amount === null ? [] : [roundMoney(amount)];
  });
}

/** Every amount the bot may say by itself: prices, delivery charges and amounts in the shop's own texts. Totals come from calculate_total. */
export function allowedAmounts(config: ShopConfig): Set<number> {
  const fees = config.delivery.areas.map((area) => area.fee);
  const prices = config.products.flatMap((product) => [product.price, ...(product.options ?? []).map((option) => option.price)]);
  const allowed = new Set<number>([...fees, ...prices].map(roundMoney));
  if (config.delivery.freeFrom !== null) allowed.add(roundMoney(config.delivery.freeFrom));
  const ownTexts = JSON.stringify([config.shop.description, config.assistant, config.products, config.delivery.time, config.payment, config.faq]);
  for (const amount of findAmounts(config, ownTexts)) allowed.add(amount);
  return allowed;
}
