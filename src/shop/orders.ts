// Checking an order and working out its total. Prices always come from shop.config.json, never from the AI.

import { findItem } from "./catalog.ts";
import type { DeliveryArea, ShopConfig } from "./config.ts";
import { formatMoney, plainDigits, roundMoney } from "./money.ts";

export interface OrderLine {
  title: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface Quote {
  lines: OrderLine[];
  area: DeliveryArea;
  subtotal: number;
  delivery: number;
  total: number;
}

export interface Order extends Quote {
  name: string;
  phone: string;
  address: string;
  note: string;
}

export interface QuoteInput {
  items: { id: string; quantity: number }[];
  area: string;
}

export interface OrderInput extends QuoteInput {
  name: string;
  phone: string;
  address: string;
  note: string;
}

/** The order can't be taken as it is. The message tells the AI what to ask the customer. */
export class OrderProblem extends Error {}

const MAX_QUANTITY = 20;
/** Names an AI may make up when the customer gave none. */
const NOT_A_NAME = /^(?:customer|guest|user|name|unknown|test|dummy|n\/?a|none|null|not (?:given|provided).*|-+)$/i;

/** A phone number the way the shop writes it, or null: "+44 7700 900123" → "07700900123". */
export function normalizePhone(config: ShopConfig, raw: string): string | null {
  const { callingCode, pattern } = config.shop.customerPhone;
  const digits = plainDigits(raw).replace(/\D/g, "");
  const withoutCode = digits.replace(/^00/, "").startsWith(callingCode) ? digits.replace(/^00/, "").slice(callingCode.length) : null;
  const candidates = [digits, ...(withoutCode ? [`0${withoutCode}`, withoutCode] : [])];
  return candidates.find((number) => new RegExp(pattern).test(number)) ?? null;
}

export function makeQuote(config: ShopConfig, input: QuoteInput): Quote {
  if (!input.items?.length) throw new OrderProblem("There are no items. Ask what they want to order.");
  const area = config.delivery.areas.find((a) => a.id === input.area);
  if (!area) throw new OrderProblem(`Unknown area. Use one of: ${config.delivery.areas.map((a) => a.id).join(", ")}.`);

  const lines = input.items.map(({ id, quantity }): OrderLine => {
    const item = findItem(config, id);
    if (!item) throw new OrderProblem(`Unknown product id "${id}". Use an id from the CATALOG.`);
    if (!item.option && item.product.options?.length) {
      throw new OrderProblem(`${item.title} has options. Ask which one: ${item.product.options.map((o) => o.label).join(", ")}.`);
    }
    if (!item.inStock) throw new OrderProblem(`${item.title} is out of stock.`);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) {
      throw new OrderProblem(`The quantity must be 1 to ${MAX_QUANTITY}. For more, call handoff.`);
    }
    return { title: item.title, quantity, unitPrice: item.price, lineTotal: roundMoney(item.price * quantity) };
  });

  const subtotal = roundMoney(lines.reduce((sum, line) => sum + line.lineTotal, 0));
  const { freeFrom } = config.delivery;
  const delivery = freeFrom !== null && subtotal >= freeFrom ? 0 : area.fee;
  return { lines, area, subtotal, delivery, total: roundMoney(subtotal + delivery) };
}

export function makeOrder(config: ShopConfig, input: OrderInput): Order {
  const quote = makeQuote(config, input);
  const name = (input.name ?? "").trim();
  const address = (input.address ?? "").trim();
  const phone = normalizePhone(config, input.phone ?? "");
  if (!name || NOT_A_NAME.test(name)) throw new OrderProblem("The name is missing. Ask for it; never make one up.");
  if (!phone) throw new OrderProblem(`The phone number is missing or wrong. Ask for a number like ${config.shop.customerPhone.example}.`);
  if (address.length < 8) throw new OrderProblem("The address is missing or too short. Ask for the full address.");
  return { ...quote, name, phone, address, note: (input.note ?? "").trim() };
}

const lineText = (config: ShopConfig, line: OrderLine) => `${line.title} × ${line.quantity} = ${formatMoney(config, line.lineTotal)}`;

export function quoteText(config: ShopConfig, quote: Quote): string {
  return [
    ...quote.lines.map((line) => lineText(config, line)),
    `Delivery (${quote.area.name}): ${formatMoney(config, quote.delivery)}`,
    `Total: ${formatMoney(config, quote.total)}`,
  ].join("\n");
}

/** For the team: everything they need to pack and send it. */
export function orderSummary(config: ShopConfig, order: Order): string {
  return [quoteText(config, order), order.name, order.phone, order.address, order.note && `Note: ${order.note}`].filter((line) => line !== "").join("\n");
}

/** The confirmation the customer gets, from messages.orderConfirmed in shop.config.json. */
export function confirmationText(config: ShopConfig, order: Order, number: string): string {
  return fillTemplate(config.messages.orderConfirmed, {
    number,
    items: order.lines.map((line) => lineText(config, line)).join("\n"),
    delivery: formatMoney(config, order.delivery),
    total: formatMoney(config, order.total),
    name: order.name,
    phone: order.phone,
    address: order.address,
  });
}

/** Puts values in the {places} of a text. */
export function fillTemplate(template: string, values: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (place, key: string) => values[key] ?? place);
}
