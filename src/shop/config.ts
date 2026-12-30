// The shape of shop.config.json, and a check that finds mistakes in it before they reach customers.

export interface ProductOption {
  id: string;
  label: string;
  price: number;
  inStock: boolean;
  image?: string;
}

export interface Product {
  id: string;
  name: string;
  description: string;
  price: number;
  inStock: boolean;
  image?: string;
  url?: string;
  /** Words people use for it: finds the product a post or an ad is about. */
  keywords?: string[];
  options?: ProductOption[];
}

export interface DeliveryArea {
  id: string;
  name: string;
  fee: number;
}

export interface ShopConfig {
  shop: {
    name: string;
    description: string;
    website: string;
    phone: string;
    timezone: string;
    currency: { symbol: string; words: string[] };
    customerPhone: { callingCode: string; pattern: string; example: string };
  };
  assistant: { language: string; tone: string; rules: string[] };
  products: Product[];
  /** Files and links that Claude still has to read products from, during setup. The bot doesn't use them. */
  productSources?: string[];
  delivery: { areas: DeliveryArea[]; freeFrom: number | null; time: string };
  payment: string;
  faq: { question: string; answer: string }[];
  orders: { numberPrefix: string };
  messages: {
    orderConfirmed: string;
    handoff: string;
    error: string;
    followUp: string;
    commentPrivate: string;
    commentPublic: string[];
  };
  quickReplies: string[];
  comments: { enabled: boolean; interestWords: string[]; complaintWords: string[] };
  followUp: { enabled: boolean; afterHours: number; quietFrom: number; quietUntil: number };
  /** "test" answers only the customer ids in `testers`; "off" answers nobody. */
  bot: { mode: "live" | "test" | "off"; testers: string[]; pauseHours: number };
  /** The names are for people (and for Claude during setup); the bot itself uses the ids. */
  channels: {
    whatsapp: { number: string; phoneNumberId: string; accountId: string };
    messenger: { pageName: string; pageId: string };
    instagram: { username: string; accountId: string };
  };
}

const isText = (value: unknown): value is string => typeof value === "string" && value.trim() !== "";
const isPrice = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;
const isHour = (value: unknown) => Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 23;
const isLink = (value: unknown) => typeof value === "string" && /^https:\/\/\S+$/.test(value);
const isList = (value: unknown): value is unknown[] => Array.isArray(value);

export const NO_PRODUCTS = "products is empty. Add at least one product.";

/** Every problem in the file, in plain words. An empty list means it is ready to use. */
export function findProblems(input: unknown): string[] {
  const problems: string[] = [];
  const check = (ok: unknown, problem: string) => {
    if (!ok) problems.push(problem);
  };
  const config = (input ?? {}) as ShopConfig;

  const sections = [
    "shop", "assistant", "products", "delivery", "payment", "faq", "orders", "messages",
    "quickReplies", "comments", "followUp", "bot", "channels",
  ] as const;
  for (const name of sections) check(config[name] !== undefined && config[name] !== null, `"${name}" is missing.`);
  if (problems.length) return problems;

  const { shop, assistant, products, delivery, messages, comments, followUp, bot, channels } = config;

  check(isText(shop.name), "shop.name is empty.");
  check(isText(shop.description), "shop.description is empty. Say in one sentence what you sell.");
  check(isTimezone(shop.timezone), `shop.timezone "${shop.timezone}" is not a timezone. Example: "Europe/London".`);
  check(isText(shop.currency?.symbol), "shop.currency.symbol is empty.");
  check(isList(shop.currency?.words), "shop.currency.words must be a list.");
  check(/^\d{1,4}$/.test(shop.customerPhone?.callingCode ?? ""), 'shop.customerPhone.callingCode must be digits only, like "44".');
  check(isPattern(shop.customerPhone?.pattern), "shop.customerPhone.pattern is not a valid pattern.");
  check(isText(shop.customerPhone?.example), "shop.customerPhone.example is empty.");
  check(isText(assistant.language), "assistant.language is empty.");
  check(isText(assistant.tone), "assistant.tone is empty.");
  check(isList(assistant.rules) && assistant.rules.every(isText), "assistant.rules must be a list of sentences.");

  check(config.productSources === undefined || (isList(config.productSources) && config.productSources.every(isText)), "productSources must be a list of files and links.");
  if (!isList(products) || !products.length) {
    problems.push(NO_PRODUCTS);
  } else {
    const ids = new Set<string>();
    const checkItem = (item: ProductOption | Product, where: string) => {
      check(/^[\w-]+$/.test(item.id ?? ""), `${where}: the id "${item.id}" may only have letters, digits, - and _.`);
      check(!ids.has(item.id), `${where}: the id "${item.id}" is used twice.`);
      ids.add(item.id);
      check(isPrice(item.price), `${where}: the price must be a number.`);
      check(typeof item.inStock === "boolean", `${where}: inStock must be true or false.`);
      check(!item.image || isLink(item.image), `${where}: the image must be a link that starts with https://.`);
    };
    products.forEach((product, index) => {
      const where = `Product ${index + 1} (${product.name || "no name"})`;
      check(isText(product.name), `${where}: the name is empty.`);
      check(typeof product.description === "string", `${where}: the description is missing.`);
      check(!product.url || isLink(product.url), `${where}: the link must start with https://.`);
      checkItem(product, where);
      for (const option of product.options ?? []) {
        check(isText(option.label), `${where}: an option has no label.`);
        checkItem(option, `${where}, option ${option.label || "?"}`);
      }
    });
  }

  if (!isList(delivery.areas) || !delivery.areas.length) {
    problems.push("delivery.areas is empty. Add at least one area, with fee 0 if delivery is free.");
  } else {
    for (const area of delivery.areas) {
      check(isText(area.id) && isText(area.name), "Every delivery area needs an id and a name.");
      check(isPrice(area.fee), `Delivery area ${area.name}: the fee must be a number.`);
    }
    check(new Set(delivery.areas.map((area) => area.id)).size === delivery.areas.length, "Two delivery areas have the same id.");
  }
  check(delivery.freeFrom === null || isPrice(delivery.freeFrom), "delivery.freeFrom must be a number or null.");
  check(isText(config.payment), "payment is empty.");
  check(isList(config.faq) && config.faq.every((f) => isText(f.question) && isText(f.answer)), "Every faq needs a question and an answer.");
  check(isList(config.quickReplies), "quickReplies must be a list.");

  for (const key of ["orderConfirmed", "handoff", "error", "followUp", "commentPrivate"] as const) {
    check(isText(messages[key]), `messages.${key} is empty.`);
  }
  for (const part of ["{number}", "{items}", "{total}"]) {
    check(messages.orderConfirmed?.includes(part), `messages.orderConfirmed must contain ${part}.`);
  }
  check(isList(messages.commentPublic) && messages.commentPublic.length, "messages.commentPublic needs at least one text.");
  check(typeof comments.enabled === "boolean", "comments.enabled must be true or false.");
  check(isList(comments.interestWords) && isList(comments.complaintWords), "comments needs interestWords and complaintWords.");

  check(followUp.afterHours > 0 && followUp.afterHours < 23, "followUp.afterHours must be between 1 and 22.");
  check(isHour(followUp.quietFrom) && isHour(followUp.quietUntil), "followUp.quietFrom and quietUntil must be hours from 0 to 23.");
  check(["live", "test", "off"].includes(bot.mode), 'bot.mode must be "live", "test" or "off".');
  check(isList(bot.testers), "bot.testers must be a list.");
  check(bot.pauseHours > 0, "bot.pauseHours must be more than 0.");

  const ids: [string, string | undefined][] = [
    ["whatsapp.phoneNumberId", channels.whatsapp?.phoneNumberId],
    ["whatsapp.accountId", channels.whatsapp?.accountId],
    ["messenger.pageId", channels.messenger?.pageId],
    ["instagram.accountId", channels.instagram?.accountId],
  ];
  for (const [name, id] of ids) check(/^\d*$/.test(id ?? "missing"), `channels.${name} must be digits only, or "" if you don't use it.`);
  return problems;
}

function isTimezone(value: unknown): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: value as string });
    return isText(value);
  } catch {
    return false;
  }
}

function isPattern(value: unknown): boolean {
  try {
    new RegExp(value as string);
    return isText(value);
  } catch {
    return false;
  }
}
