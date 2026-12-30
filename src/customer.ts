// One Durable Object per customer. It connects the conversation (brain/) to the channel, the inbox and the
// team, and keeps the timers. Cloudflare runs one object's work in order, so answers never overlap.

import { DurableObject } from "cloudflare:workers";
import { createAi } from "./ai/index.ts";
import { transcribe } from "./ai/gemini.ts";
import { Conversation } from "./brain/conversation.ts";
import { newState, type ChatState } from "./brain/state.ts";
import { openFile, toBase64 } from "./channels/files.ts";
import { channelOf, createChannel, metaAccount } from "./channels/index.ts";
import { splitForChannel } from "./channels/messenger.ts";
import { MetaError, NOTES } from "./channels/meta.ts";
import type { Channel, IncomingMessage, OutgoingFile, ShopMessage } from "./channels/types.ts";
import { commentApi, commentKind, privateText, type Comment } from "./comments.ts";
import { DAY, MAX_HISTORY, SECOND } from "./constants.ts";
import type { Env } from "./env.ts";
import { InboxDatabase, type NewMessage } from "./inbox/database.ts";
import { shop } from "./shop/index.ts";
import { normalizePhone, orderSummary } from "./shop/orders.ts";
import { notifyTeam } from "./team/notify.ts";

export type SendResult = { ok: true } | { ok: false; error: string };

/** The object for one customer. */
export function getCustomer(env: Env, id: string): DurableObjectStub<Customer> {
  return env.CUSTOMERS.get(env.CUSTOMERS.idFromName(id));
}

export class Customer extends DurableObject<Env> {
  private readonly inbox = new InboxDatabase(this.env.DB);

  // ---- From the customer and from Meta ----

  async receive(message: IncomingMessage): Promise<void> {
    if (!this.isNew(message.messageId)) return;
    const id = this.remember(message.customerId);
    const text = (await this.withVoiceAsText(message)).slice(0, 4000);
    await this.save({ author: "customer", text, files: message.files, name: message.name || (await this.name()) });

    if (!this.botAnswers()) {
      await this.inbox.needsPerson(id, "The bot is not answering this customer (bot.mode in shop.config.json)");
      await this.notify(text, true);
      return;
    }
    const paused = this.isPaused();
    if (paused) await this.inbox.needsPerson(id, "The customer wrote while the bot is paused");
    await this.notify(text, paused);

    const answersSoon = this.state().pausedUntil <= Date.now();
    if (answersSoon) await this.channel().showTyping(message.messageId).catch(() => {}); // only for show
    const photos = message.files.filter((file) => file.kind === "image").map((file) => file.ref);
    await this.conversation().receive({ id: message.messageId, text, photos, ad: message.ad });
    await this.setTimer();
  }

  async receiveEcho(message: ShopMessage): Promise<void> {
    const arrived = Date.now();
    this.remember(message.customerId);
    if (await this.isOurs(message.messageId)) return;
    if (!this.isNew(message.messageId)) return;
    await this.save({ author: "phone", text: message.text });
    await this.conversation().shopWrote(message.text, arrived);
    await this.setTimer();
  }

  // ---- From the inbox ----

  async sendFromTeam(id: string, text: string): Promise<SendResult> {
    this.remember(id);
    return this.trySending(async () => {
      await this.channel().sendText(text);
      await this.save({ author: "team", text });
      await this.conversation().teamWrote(text);
    });
  }

  async sendFileFromTeam(id: string, file: OutgoingFile, origin: string): Promise<SendResult> {
    this.remember(id);
    return this.trySending(async () => {
      const ref = await this.channel().sendFile(file, origin);
      await this.save({ author: "team", text: file.caption, files: [{ ref, kind: file.kind, name: file.name }] });
      await this.conversation().teamWrote(`[a file: ${file.name}] ${file.caption}`.trim());
    });
  }

  async setBot(id: string, on: boolean): Promise<void> {
    this.remember(id);
    await this.conversation().setBot(on);
    await this.setTimer();
  }

  /** Until when the bot is silent in this chat; 0 when it answers. */
  async pausedUntil(): Promise<number> {
    return this.isPaused() ? this.state().pausedUntil : 0;
  }

  // ---- Comments ----

  /** Runs on an object of its own for each person who comments, so everyone gets at most one answer per post. */
  async receiveComment(comment: Comment): Promise<void> {
    const key = `post-${comment.postId}`;
    if (this.ctx.storage.kv.get(key)) return;
    const kind = commentKind(shop, comment.text);
    if (kind === "other") return;
    this.ctx.storage.kv.put(key, Date.now());

    const tellTeam = (why: string) =>
      notifyTeam(this.env, { title: why, body: `${comment.authorName || "Someone"}: ${comment.text}`, urgent: true });
    if (kind === "complaint") return tellTeam("Comment needs a person");

    const account = metaAccount(this.env, comment.channel);
    if (comment.channel === "messenger" && this.env.FACEBOOK_COMMENT_TOKEN) account.token = this.env.FACEBOOK_COMMENT_TOKEN;
    const api = commentApi(account);
    const post = await api.postText(comment.postId).catch(() => "");
    const text = splitForChannel(comment.channel, privateText(shop, comment.text, post))[0];
    try {
      const { customerId, messageId } = await api.sendPrivate(comment.commentId, text);
      await getCustomer(this.env, customerId).answeredComment(customerId, messageId, comment, text);
    } catch (error) {
      console.error("private answer to a comment failed", error);
      return tellTeam("A comment could not be answered");
    }
    const choices = shop.messages.commentPublic;
    await api.answerPublicly(comment.commentId, choices[Math.floor(Math.random() * choices.length)]);
  }

  /** This customer commented on a post and got a private message. */
  async answeredComment(id: string, messageId: string, comment: Comment, reply: string): Promise<void> {
    this.remember(id);
    this.noteSent(messageId);
    await this.save({ author: "event", text: `Commented on a post: ${comment.text}`, name: comment.authorName });
    await this.save({ author: "bot", text: reply });
    await this.conversation().answeredComment(comment.text, reply);
  }

  // ---- Timers ----

  async alarm(): Promise<void> {
    await this.conversation().wake();
    await this.setTimer();
  }

  private async setTimer(): Promise<void> {
    const { replyAt, followUpAt } = this.state();
    const times = [replyAt, followUpAt].filter((time) => time !== null);
    if (times.length) await this.ctx.storage.setAlarm(Math.max(Math.min(...times), Date.now()));
    else await this.ctx.storage.deleteAlarm();
  }

  // ---- What the conversation needs ----

  private conversation(): Conversation {
    const id = this.id();
    return new Conversation({
      config: shop,
      store: {
        read: async () => this.state(),
        update: async (change) => {
          const state = this.state();
          const result = change(state);
          state.history = state.history.slice(-2 * MAX_HISTORY);
          this.ctx.storage.kv.put("state", state);
          return result;
        },
      },
      ai: () => createAi(this.env),
      now: Date.now,
      sleep,
      sendText: async (text) => {
        await this.channel().sendText(text);
        await this.save({ author: "bot", text });
      },
      sendPhoto: async (url, caption) => {
        await this.channel().sendPhoto(url, caption);
        await this.save({ author: "bot", text: caption, photoUrl: url });
      },
      loadPhoto: async (ref) => {
        const file = await openFile(this.env, ref);
        const type = file && PHOTO_TYPES.find((t) => t === file.mimeType);
        return type && file.bytes.byteLength < MAX_PHOTO ? { type, base64: toBase64(file.bytes) } : null;
      },
      saveOrder: async (order) => {
        const number = await this.inbox.addOrder(id, order, shop.orders.numberPrefix);
        const summary = orderSummary(shop, order);
        await this.save({ author: "event", text: `Order ${number}\n${summary}` });
        await notifyTeam(this.env, { title: `New order ${number}`, body: summary, customerId: id, urgent: true });
        return number;
      },
      callTeam: async (reason) => {
        await this.inbox.needsPerson(id, reason);
        await notifyTeam(this.env, { title: `${this.displayName()} needs a person`, body: reason, customerId: id, urgent: true });
      },
      customerPhone: channelOf(id) === "whatsapp" ? (normalizePhone(shop, id) ?? `+${id}`) : null,
    });
  }

  private channel(): Channel {
    return createChannel(this.env, this.id(), (messageId) => this.noteSent(messageId));
  }

  private save(message: Omit<NewMessage, "customerId">): Promise<void> {
    return this.inbox.addMessage({ customerId: this.id(), ...message });
  }

  private notify(text: string, urgent: boolean): Promise<void> {
    if (channelOf(this.id()) === "web") return Promise.resolve();
    return notifyTeam(this.env, { title: this.displayName(), body: text || "[photo]", customerId: this.id(), urgent });
  }

  private async trySending(send: () => Promise<void>): Promise<SendResult> {
    try {
      await send();
      await this.setTimer();
      return { ok: true };
    } catch (error) {
      console.error("message from the team not sent", error);
      const tooLate = error instanceof MetaError && WINDOW_CLOSED.has(error.code);
      const why = tooLate ? "Meta allows free messages only within 24 hours of the customer's last message." : String((error as Error).message);
      return { ok: false, error: why };
    }
  }

  /** The words of a voice note, when there is a Gemini key to understand it with. */
  private async withVoiceAsText({ text, files }: IncomingMessage): Promise<string> {
    const voice = files.find((file) => file.kind === "audio");
    if (!voice || !this.env.GEMINI_API_KEY) return text;
    try {
      const audio = await openFile(this.env, voice.ref);
      const words = audio && (await transcribe(this.env.GEMINI_API_KEY, this.env.GEMINI_MODEL, toBase64(audio.bytes), audio.mimeType));
      return words ? text.replace(NOTES.audio, `[Voice message]: ${words}`) : text;
    } catch (error) {
      console.error("voice message not understood", error);
      return text;
    }
  }

  // ---- What this object remembers ----

  private state(): ChatState {
    return this.ctx.storage.kv.get<ChatState>("state") ?? newState();
  }

  private isPaused(): boolean {
    const { pausedUntil, waitingForTeam } = this.state();
    return !waitingForTeam && pausedUntil > Date.now();
  }

  /** An object doesn't know the name it was opened with, so the customer's id is stored. */
  private remember(id: string): string {
    this.ctx.storage.kv.put("id", id);
    return id;
  }

  private id(): string {
    return this.ctx.storage.kv.get<string>("id")!;
  }

  private botAnswers(): boolean {
    const { mode, testers } = shop.bot;
    return mode === "live" || channelOf(this.id()) === "web" || (mode === "test" && testers.includes(this.id()));
  }

  private displayName(): string {
    return this.ctx.storage.kv.get<{ name: string }>("name")?.name || this.id();
  }

  /** The customer's name, asked from Meta at most once a day. */
  private async name(): Promise<string> {
    const known = this.ctx.storage.kv.get<{ name: string; at: number }>("name");
    if (known && (known.name || Date.now() - known.at < DAY)) return known.name;
    const name = await this.channel().findName().catch(() => "");
    this.ctx.storage.kv.put("name", { name, at: Date.now() });
    return name;
  }

  /** Meta sometimes sends the same event twice. */
  private isNew(messageId: string): boolean {
    return this.addToList("seen", messageId);
  }

  private noteSent(messageId: string): void {
    if (messageId) this.addToList("sent", messageId);
  }

  /** The report of our own message can arrive before Meta has told us its id, so wait for that a moment. */
  private async isOurs(messageId: string): Promise<boolean> {
    if (channelOf(this.id()) === "whatsapp") return false; // WhatsApp doesn't report our own messages
    for (let tries = 0; tries < 6; tries++) {
      if (this.ctx.storage.kv.get<string[]>("sent")?.includes(messageId)) return true;
      await sleep(SECOND);
    }
    return false;
  }

  /** Keeps the newest ids; false if this one was there already. */
  private addToList(name: "seen" | "sent", id: string): boolean {
    const list = this.ctx.storage.kv.get<string[]>(name) ?? [];
    if (list.includes(id)) return false;
    this.ctx.storage.kv.put(name, [...list.slice(-99), id]);
    return true;
  }
}

const PHOTO_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp"] as const;
const MAX_PHOTO = 3.5 * 1024 * 1024;

/** Meta's error codes for "more than 24 hours ago". */
const WINDOW_CLOSED = new Set([131047, 10]);

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
