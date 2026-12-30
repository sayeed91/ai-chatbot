// A conversation with a fake AI, clock and channel, so tests are quick and need no keys.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Ai, AiAnswer, AiRequest } from "../src/ai/types.ts";
import { Conversation } from "../src/brain/conversation.ts";
import { newState, type ChatState } from "../src/brain/state.ts";
import type { ShopConfig } from "../src/shop/config.ts";
import type { Order } from "../src/shop/orders.ts";

/** A fresh copy of the demo shop. Tests don't use shop.config.json, so they pass whatever your shop is. */
export function demoShop(): ShopConfig {
  return JSON.parse(readFileSync(join(import.meta.dirname, "../examples/demo-shop.json"), "utf8"));
}

export const says = (text: string): AiAnswer => ({ content: [{ type: "text", text, citations: null }], refused: false });

let calls = 0;
export const uses = (name: string, input: unknown): AiAnswer =>
  ({ content: [{ type: "tool_use", id: `call-${++calls}`, name, input }], refused: false }) as unknown as AiAnswer;

type Step = AiAnswer | Error | ((request: AiRequest) => AiAnswer | Promise<AiAnswer>);

/** Noon in the demo shop. */
export const NOON = Date.UTC(2026, 0, 15, 17);

console.error = () => {}; // some tests let things fail on purpose

export function startChat(steps: Step[], config = demoShop()) {
  const chat = {
    now: NOON,
    state: newState() as ChatState,
    sent: [] as string[],
    photos: [] as string[],
    orders: [] as Order[],
    teamCalls: [] as string[],
    requests: [] as AiRequest[],
    saveFails: false,
  };
  const ai: Ai = {
    async answer(request) {
      chat.requests.push(structuredClone(request));
      const step = steps.shift();
      if (!step) throw new Error("The test has no more AI answers");
      if (step instanceof Error) throw step;
      return typeof step === "function" ? step(request) : step;
    },
  };
  const conversation = new Conversation({
    config,
    store: { read: async () => chat.state, update: async (change) => change(chat.state) },
    ai: () => ai,
    now: () => chat.now,
    sleep: async () => {},
    sendText: async (text) => void chat.sent.push(text),
    sendPhoto: async (url) => void chat.photos.push(url),
    loadPhoto: async (ref) => (ref === "good" ? { type: "image/jpeg", base64: "AAAA" } : null),
    saveOrder: async (order) => {
      if (chat.saveFails) throw new Error("database is down");
      chat.orders.push(order);
      return `DS-${1000 + chat.orders.length}`;
    },
    callTeam: async (reason) => void chat.teamCalls.push(reason),
    customerPhone: "2025550123",
  });

  let ids = 0;
  return Object.assign(chat, {
    conversation,
    write: (text: string, photos: string[] = []) => conversation.receive({ id: `m${++ids}`, text, photos }),
    /** Lets time pass and runs the timer, as Cloudflare would. */
    async wait(ms: number) {
      chat.now += ms;
      await conversation.wake();
    },
    async ask(text: string) {
      await this.write(text);
      await this.wait(4000);
    },
  });
}
