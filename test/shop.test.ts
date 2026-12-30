import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { systemPrompt } from "../src/brain/prompt.ts";
import { quietHoursEnd } from "../src/brain/quiet-hours.ts";
import { HOUR } from "../src/constants.ts";
import { productInText } from "../src/shop/catalog.ts";
import { findProblems } from "../src/shop/config.ts";
import { allowedAmounts, findAmounts, formatMoney, parseAmount } from "../src/shop/money.ts";
import { confirmationText, makeOrder, makeQuote, normalizePhone, OrderProblem } from "../src/shop/orders.ts";
import { demoShop, NOON } from "./helpers.ts";

const shop = demoShop();

test("the demo shop and shop.config.json have no problems", () => {
  assert.deepEqual(findProblems(shop), []);
  assert.deepEqual(findProblems(JSON.parse(readFileSync(join(import.meta.dirname, "../shop.config.json"), "utf8"))), []);
});

test("mistakes in the settings are found and explained", () => {
  const broken = demoShop();
  broken.products[1].id = "mug";
  broken.products[2].price = "24" as unknown as number;
  broken.shop.timezone = "London";
  broken.messages.orderConfirmed = "Thank you";
  const problems = findProblems(broken).join("\n");
  for (const part of ["used twice", "price must be a number", "timezone", "{number}"]) assert.ok(problems.includes(part), part);
  assert.ok(findProblems({}).length > 5);
  assert.ok(findProblems(null).length > 5);
});

test("phone numbers are accepted in every usual form", () => {
  for (const phone of ["2025550123", "(202) 555-0123", "+1 202-555-0123", "12025550123", "\u0662\u0660\u0662\u0665\u0665\u0665\u0660\u0661\u0662\u0663"]) assert.equal(normalizePhone(shop, phone), "2025550123");
  for (const phone of ["", "12345", "202555012", "1025550123"]) assert.equal(normalizePhone(shop, phone), null);
});

test("amounts are found in text, in any digits, and dates and sizes are not", () => {
  assert.deepEqual(findAmounts(shop, "$350, USD 1,200, 380 dollars, $1.234,50 and $\u0664\u0665"), [350, 1200, 380, 1234.5, 45]);
  assert.deepEqual(findAmounts(shop, "350 ml, 2-4 days, 2025550123"), []);
});

test("cents work", () => {
  const dollars = demoShop();
  dollars.products[1].price = 19.99;
  assert.equal(makeQuote(dollars, { items: [{ id: "notebook", quantity: 3 }], area: "city" }).subtotal, 59.97);
  assert.ok(allowedAmounts(dollars).has(19.99));
  assert.ok(!allowedAmounts(dollars).has(59.97), "totals come from calculate_total");
  assert.deepEqual([19.9, 20].map((amount) => formatMoney(dollars, amount)), ["$19.90", "$20"]);
  assert.deepEqual(findAmounts(dollars, "It is $19.99."), [19.99]);
});

test("numbers are read the way people write them", () => {
  const written: [string, number | null][] = [["1,200", 1200], ["19.99", 19.99], ["19,99", 19.99], ["1.234,50", 1234.5], ["1,234,567.80", 1234567.8], ["1 200", 1200], ["0.500", 0.5], ["12.", null], ["", null], ["ask", null]];
  for (const [text, amount] of written) assert.equal(parseAmount(text), amount, text);
});

test("free delivery starts at the right amount", () => {
  const config = demoShop();
  config.delivery.freeFrom = 16;
  const quote = (quantity: number) => makeQuote(config, { items: [{ id: "notebook", quantity }], area: "city" });
  assert.equal(quote(1).delivery, 4);
  assert.equal(quote(2).delivery, 0);
  assert.equal(quote(2).total, 16);
});

test("orders that can't be right are refused with a reason", () => {
  const order = { items: [{ id: "notebook", quantity: 1 }], area: "city", name: "Sam Lee", phone: "202-555-0123", address: "12 Main Street", note: "" };
  assert.equal(makeOrder(shop, order).total, 12);
  const refused: [object, RegExp][] = [
    [{ items: [] }, /no items/],
    [{ items: [{ id: "chair", quantity: 1 }] }, /Unknown product/],
    [{ items: [{ id: "mug", quantity: 1 }] }, /has options/],
    [{ items: [{ id: "mug-black", quantity: 1 }] }, /out of stock/],
    [{ items: [{ id: "notebook", quantity: 0 }] }, /quantity/],
    [{ area: "moon" }, /Unknown area/],
    [{ name: "unknown" }, /name/],
    [{ phone: "123" }, /phone/],
    [{ address: "London" }, /address/],
  ];
  for (const [change, reason] of refused) {
    assert.throws(() => makeOrder(shop, { ...order, ...change }), (error) => error instanceof OrderProblem && reason.test(error.message));
  }
});

test("a customer can't put a {place} of the template into the confirmation", () => {
  const order = makeOrder(shop, { items: [{ id: "notebook", quantity: 1 }], area: "city", name: "{phone}", phone: "202-555-0123", address: "12 Main Street", note: "" });
  assert.match(confirmationText(shop, order, "DS-1"), /Name: \{phone\}/);
});

test("a product is recognised from the words people use", () => {
  assert.equal(productInText(shop, "I need a cup")?.id, "mug");
  assert.equal(productInText(shop, "hello"), null);
  assert.equal(productInText(shop, "mug and notebook"), null);
});

test("quiet hours follow the shop's own clock", () => {
  assert.equal(quietHoursEnd(NOON, "America/New_York", 22, 8), null);
  assert.equal(quietHoursEnd(NOON + 11.5 * HOUR, "America/New_York", 22, 8), NOON + 20 * HOUR);
  assert.equal(quietHoursEnd(NOON, "America/New_York", 11, 15), NOON + 3 * HOUR);
});

test("the AI's instructions have every product, price and answer", () => {
  const prompt = systemPrompt(shop).join("\n");
  for (const part of ["Demo Shop", "[mug-blue] Blue: $14", "OUT OF STOCK", "In the city [city]: $4", shop.faq[0].answer]) {
    assert.ok(prompt.includes(part), part);
  }
  assert.doesNotMatch(prompt, /undefined|\[object/);
});
