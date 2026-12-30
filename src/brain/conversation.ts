// One customer's chat: when to answer, what the AI may do, and when a person takes over.
// It knows nothing about Cloudflare or Meta, so it can be tested on its own (test/conversation.test.ts).

import type { Ai, ChatMessage, ContentBlock, ToolCall } from "../ai/types.ts";
import { AUTO_REPLY_WINDOW, HOUR, MAX_ROUNDS, MINUTE, PART_GAP, REPLY_DELAY, REPLY_WINDOW, RETRY_AFTER, TEAM_WAIT } from "../constants.ts";
import { findItem } from "../shop/catalog.ts";
import type { ShopConfig } from "../shop/config.ts";
import { allowedAmounts, findAmounts } from "../shop/money.ts";
import { confirmationText, makeOrder, makeQuote, OrderProblem, quoteText, type Order, type OrderInput, type QuoteInput } from "../shop/orders.ts";
import { systemPrompt } from "./prompt.ts";
import { quietHoursEnd } from "./quiet-hours.ts";
import { trimHistory, withoutPhotos, type ChatState, type PendingMessage, type StateStore } from "./state.ts";
import { toolsFor } from "./tools.ts";

export interface ConversationTools {
  config: ShopConfig;
  store: StateStore;
  ai(): Ai;
  now(): number;
  sleep(ms: number): Promise<void>;
  sendText(text: string): Promise<void>;
  sendPhoto(url: string, caption: string): Promise<void>;
  /** A photo from the customer, ready for the AI; null if it can't be loaded. */
  loadPhoto(ref: string): Promise<{ type: "image/jpeg" | "image/png" | "image/gif" | "image/webp"; base64: string } | null>;
  /** Saves the order and returns its number. */
  saveOrder(order: Order): Promise<string>;
  /** Tells the team that this chat needs a person. */
  callTeam(reason: string): Promise<void>;
  /** The number the customer writes from, on WhatsApp. */
  customerPhone: string | null;
}

/** What has happened so far in one reply. */
interface Reply {
  messages: ChatMessage[];
  /** Nothing more to say: an order was confirmed or the team was called. */
  finished: boolean;
  calledTeam: boolean;
}

interface ToolOutcome {
  text: string;
  failed?: boolean;
}

/** "**bold**" and headings look like mistakes in a chat. */
const plainText = (text: string) => text.replace(/\*\*(.+?)\*\*/g, "$1").replace(/^#+\s*/gm, "").trim();

/** Each paragraph is its own message; the last one takes whatever is left. */
export function splitReply(text: string, max = 3): string[] {
  const parts = plainText(text).split(/\n\s*\n/).map((part) => part.trim()).filter(Boolean);
  return parts.length <= max ? parts : [...parts.slice(0, max - 1), parts.slice(max - 1).join("\n\n")];
}

export class Conversation {
  private readonly tools: ConversationTools;
  private readonly allowed: Set<number>;

  constructor(tools: ConversationTools) {
    this.tools = tools;
    this.allowed = allowedAmounts(tools.config);
  }

  private get config() {
    return this.tools.config;
  }

  /** A message from the customer. The answer follows a few seconds later, in `wake`. */
  async receive(message: PendingMessage): Promise<void> {
    const now = this.tools.now();
    await this.tools.store.update((state) => {
      state.lastCustomerAt = now;
      state.followUpAt = null;
      if (now < state.pausedUntil && !state.waitingForTeam) {
        state.history.push({ role: "user", content: message.text || "[photo]" }); // a person has this chat
        return;
      }
      state.pending.push(message);
      state.replyAt = this.nextReply(state);
    });
  }

  /** A few seconds from now, or later if the team was called and still has time to answer. */
  private nextReply(state: ChatState): number {
    return Math.max(this.tools.now() + REPLY_DELAY, state.waitingForTeam ? state.pausedUntil : 0);
  }

  /** The shop's own account sent something outside this bot: a person, or an automatic reply set up at Meta. */
  shopWrote(text: string, at: number): Promise<"automatic" | "person"> {
    return this.tools.store.update((state) => {
      if (at - state.lastCustomerAt < AUTO_REPLY_WINDOW) {
        state.history.push({ role: "assistant", content: `[Automatic message]: ${text}` });
        return "automatic";
      }
      this.stepBack(state, text);
      return "person";
    });
  }

  /** Someone answered from the inbox. */
  async teamWrote(text: string): Promise<void> {
    await this.tools.store.update((state) => this.stepBack(state, text));
  }

  async setBot(on: boolean): Promise<void> {
    await this.tools.store.update((state) => {
      if (!on) return this.stepBack(state);
      state.pausedUntil = 0;
      state.waitingForTeam = false;
      if (state.pending.length) state.replyAt = this.nextReply(state);
    });
  }

  /** The customer commented on a post and got a private message. */
  async answeredComment(comment: string, reply: string): Promise<void> {
    await this.tools.store.update((state) => {
      state.history.push({ role: "user", content: `[Comment on our post]: ${comment}` }, { role: "assistant", content: reply });
    });
  }

  /** Runs when a timer set in the state is due. */
  async wake(): Promise<void> {
    const now = this.tools.now();
    const state = await this.tools.store.read();
    if (state.replyAt !== null && state.replyAt <= now) await this.reply();
    if (state.followUpAt !== null && state.followUpAt <= now) await this.followUp();
  }

  /** A person has the chat now, so the bot is silent for a while. */
  private stepBack(state: ChatState, text?: string): void {
    for (const message of state.pending) state.history.push({ role: "user", content: message.text || "[photo]" });
    if (text) state.history.push({ role: "assistant", content: `[A person from the shop wrote]: ${text}` });
    state.pending = [];
    state.replyAt = null;
    state.followUpAt = null;
    state.waitingForTeam = false;
    state.pausedUntil = this.tools.now() + this.config.bot.pauseHours * HOUR;
  }

  private async followUp(): Promise<void> {
    const { timezone } = this.config.shop;
    const { quietFrom, quietUntil } = this.config.followUp;
    const now = this.tools.now();
    const text = this.config.messages.followUp;

    const send = await this.tools.store.update((state) => {
      state.followUpAt = null;
      const inWindow = (time: number) => time - state.lastCustomerAt < REPLY_WINDOW;
      if (state.followUpSent || state.pending.length || now < state.pausedUntil || !inWindow(now)) return false;
      const morning = quietHoursEnd(now, timezone, quietFrom, quietUntil);
      if (morning !== null) {
        if (inWindow(morning)) state.followUpAt = morning;
        return false;
      }
      state.followUpSent = true;
      state.history.push({ role: "user", content: "[The customer has not written for a few hours]" }, { role: "assistant", content: text });
      return true;
    });
    if (send) await this.tools.sendText(text);
  }

  private async reply(): Promise<void> {
    const state = await this.tools.store.update((s) => {
      s.replyAt = this.tools.now() + RETRY_AFTER; // cleared below; only used if the Worker stops half-way
      return structuredClone(s);
    });
    if (!state.pending.length) {
      await this.tools.store.update((s) => void (s.replyAt = null));
      return;
    }

    const reply: Reply = { messages: [{ role: "user", content: await this.readPending(state) }], finished: false, calledTeam: false };
    try {
      await this.think(state, reply);
    } catch (error) {
      console.error("reply failed", error);
      await this.callTeam(reply, `The bot could not answer: ${String(error).slice(0, 160)}`, this.config.messages.error);
    }

    const answered = new Set(state.pending.map((message) => message.id));
    await this.tools.store.update((s) => {
      // If a person took over meanwhile, `stepBack` has already moved the customer's messages to the history.
      const moved = !s.pending.some((message) => answered.has(message.id));
      s.pending = s.pending.filter((message) => !answered.has(message.id));
      s.history = trimHistory([...s.history, ...reply.messages.slice(moved ? 1 : 0).map(withoutPhotos)]);
      if (!reply.calledTeam) s.waitingForTeam = false;
      s.replyAt = s.pending.length ? this.nextReply(s) : null; // more came in meanwhile
      const { enabled, afterHours } = this.config.followUp;
      if (enabled && !reply.calledTeam && !s.followUpSent && !s.orders.length && !s.pending.length) {
        s.followUpAt = this.tools.now() + afterHours * HOUR;
      }
    });
  }

  /** The waiting messages as the AI reads them, with notes about what it can't see. */
  private async readPending(state: ChatState): Promise<ContentBlock[]> {
    const blocks: ContentBlock[] = [];
    const note = (text: string) => blocks.push({ type: "text", text: `[${text}]` });
    if (!state.history.length && this.tools.customerPhone) note(`The customer writes from the number ${this.tools.customerPhone}. Ask if it is right for the delivery.`);
    if (state.waitingForTeam) note("The team has not answered yet. Don't say again that they will; answer this message yourself if you can.");

    for (const message of state.pending) {
      if (message.ad) note(`The customer came from this ad: "${message.ad}"`);
      for (const ref of message.photos.slice(0, 3)) {
        const photo = await this.tools.loadPhoto(ref).catch(() => null);
        if (photo) blocks.push({ type: "image", source: { type: "base64", media_type: photo.type, data: photo.base64 } });
        else note("The customer sent a photo that could not be opened");
      }
      if (message.text) blocks.push({ type: "text", text: message.text });
    }
    if (!blocks.length) note("Empty message");
    return blocks;
  }

  /** Asks the AI, sends what it writes and does what it asks for, until it has nothing more to do. */
  private async think(state: ChatState, reply: Reply): Promise<void> {
    const ai = this.tools.ai();
    const allowed = new Set(this.allowed);
    for (const message of state.history) for (const amount of this.toolAmounts(message)) allowed.add(amount);
    let correction: ChatMessage[] = [];
    let spoke = false;

    for (let round = 0; round < MAX_ROUNDS; round++) {
      const answer = await ai.answer({
        system: systemPrompt(this.config),
        tools: toolsFor(this.config),
        messages: [...trimHistory(state.history), ...reply.messages, ...correction],
      });
      if (answer.refused) return this.callTeam(reply, "The AI declined to answer this message");

      const text = answer.content.map((block) => (block.type === "text" ? block.text : "")).join("\n").trim();
      const calls = answer.content.filter((block) => block.type === "tool_use");

      // A price that isn't the shop's never reaches a customer: one more try, then a person.
      const wrong = findAmounts(this.config, text).filter((amount) => !allowed.has(amount));
      if (wrong.length) {
        if (correction.length) return this.callTeam(reply, "The bot was not sure about a price");
        correction = [
          { role: "assistant", content: text },
          { role: "user", content: `[Not sent: ${wrong.join(", ")} is not a price in the CATALOG. Write the reply again with exact prices, and use calculate_total for totals.]` },
        ];
        continue;
      }
      correction = [];

      if (await this.personTookOver(state)) return;
      if (text) {
        await this.sendParts(splitReply(text));
        spoke = true;
      }
      if (answer.content.length) reply.messages.push({ role: "assistant", content: answer.content });
      if (!calls.length) break;

      const results = [];
      for (const call of calls) {
        const done = reply.calledTeam || (reply.finished && call.name !== "handoff");
        const result: ToolOutcome = done ? { text: "Not needed any more." } : await this.run(state, call, reply);
        results.push({ type: "tool_result" as const, tool_use_id: call.id, content: result.text, is_error: result.failed });
        for (const amount of findAmounts(this.config, result.text)) allowed.add(amount);
      }
      // The results come before anything the tools wrote to the customer.
      const written = reply.messages.splice(reply.messages.findLastIndex((m) => m.content === answer.content) + 1);
      reply.messages.push({ role: "user", content: results }, ...written);
      if (reply.finished) return;
    }
    if (!spoke) await this.callTeam(reply, "The bot had no answer");
  }

  /** Amounts from earlier totals, which the AI may repeat. */
  private toolAmounts(message: ChatMessage): number[] {
    if (typeof message.content === "string") return [];
    return message.content.flatMap((block) =>
      block.type === "tool_result" && typeof block.content === "string" ? findAmounts(this.config, block.content) : [],
    );
  }

  /** While the AI was writing, someone from the team answered. */
  private async personTookOver(before: ChatState): Promise<boolean> {
    const { pausedUntil } = await this.tools.store.read();
    return pausedUntil > this.tools.now() && pausedUntil !== before.pausedUntil;
  }

  private async sendParts(parts: string[]): Promise<void> {
    for (const [index, part] of parts.entries()) {
      if (index) await this.tools.sleep(PART_GAP);
      await this.tools.sendText(part);
    }
  }

  /** Tells the customer that a person will answer, and calls the team. */
  private async callTeam(reply: Reply, reason: string, text = this.config.messages.handoff): Promise<void> {
    reply.finished = true;
    reply.calledTeam = true;
    reply.messages.push({ role: "assistant", content: text });
    await this.tools.store.update((state) => {
      state.waitingForTeam = true;
      state.pausedUntil = Math.max(state.pausedUntil, this.tools.now() + TEAM_WAIT);
      state.followUpAt = null;
    });
    await this.tools.callTeam(reason);
    await this.tools.sendText(text).catch((error) => console.error("could not tell the customer", error));
  }

  private async run(state: ChatState, call: ToolCall, reply: Reply): Promise<ToolOutcome> {
    try {
      switch (call.name) {
        case "send_photo":
          return { text: await this.sendPhoto(String((call.input as { id?: unknown }).id)) };
        case "calculate_total":
          return { text: quoteText(this.config, makeQuote(this.config, call.input as QuoteInput)) };
        case "place_order":
          return { text: await this.placeOrder(state, call.input as OrderInput, reply) };
        case "handoff":
          await this.callTeam(reply, String((call.input as { reason?: unknown }).reason ?? "The customer needs a person"));
          return { text: "The team was called and the customer was told." };
        default:
          return { text: `There is no tool called ${call.name}.`, failed: true };
      }
    } catch (error) {
      if (error instanceof OrderProblem) return { text: error.message, failed: true };
      console.error(`${call.name} failed`, error);
      await this.callTeam(reply, `${call.name} failed: ${String(error).slice(0, 160)}`, this.config.messages.error);
      return { text: "This failed. The team was called and the customer was told.", failed: true };
    }
  }

  private async sendPhoto(id: string): Promise<string> {
    const item = findItem(this.config, id);
    if (!item) return "There is no product with this id.";
    const caption = [item.title, item.product.url].filter(Boolean).join("\n");
    if (!item.image) return `There is no photo of this product. ${item.product.url ? `Its link: ${item.product.url}` : "Describe it in words."}`;
    try {
      await this.tools.sendPhoto(item.image, caption);
      return "The photo was sent with the name and link. Don't repeat them.";
    } catch (error) {
      console.error("photo not sent", error);
      return "The photo could not be sent. Describe the product in words.";
    }
  }

  private async placeOrder(state: ChatState, input: OrderInput, reply: Reply): Promise<string> {
    const order = makeOrder(this.config, input);
    const key = JSON.stringify([order.lines, order.phone, order.address]);
    const { lastOrder } = state;
    if (lastOrder?.key === key && this.tools.now() - lastOrder.at < 30 * MINUTE) {
      return `This order is already placed: ${lastOrder.number}. Tell the customer it is confirmed.`;
    }
    const number = await this.tools.saveOrder(order);
    state.lastOrder = { key, number, at: this.tools.now() };
    await this.tools.store.update((s) => {
      s.orders.push(number);
      s.lastOrder = state.lastOrder;
      s.followUpAt = null;
    });
    const text = confirmationText(this.config, order, number);
    await this.tools.sendText(text);
    reply.messages.push({ role: "assistant", content: text });
    reply.finished = true;
    return `Order ${number} is placed and the customer got the confirmation.`;
  }
}
