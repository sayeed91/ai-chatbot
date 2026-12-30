// A stand-in for a real AI: a few fixed answers, so the whole project can be tried without any API key.
// It understands product names, and an order written as "Name, phone, address". Not for real customers.

import type Anthropic from "@anthropic-ai/sdk";
import { priceLine, productInText } from "../shop/catalog.ts";
import type { ShopConfig } from "../shop/config.ts";
import { normalizePhone } from "../shop/orders.ts";
import type { Ai, AiAnswer, ChatMessage } from "./types.ts";

const say = (text: string): AiAnswer => ({ content: [{ type: "text", text, citations: null }], refused: false });

const call = (name: string, input: unknown): AiAnswer => ({
  content: [{ type: "tool_use", id: `demo_${crypto.randomUUID()}`, name, input } as Anthropic.ToolUseBlock],
  refused: false,
});

function textOf(message: ChatMessage): string {
  if (typeof message.content === "string") return message.content;
  return message.content
    .map((block) => (block.type === "text" ? block.text : ""))
    .filter((text) => !text.startsWith("[")) // our own notes to the AI
    .join("\n");
}

export function createDemo(config: ShopConfig): Ai {
  return {
    async answer({ messages }) {
      const customer = messages.filter((message) => message.role === "user").map(textOf).filter(Boolean);
      const text = customer.at(-1) ?? "";
      const product = productInText(config, text);
      if (/human|person|agent|complain/i.test(text)) return call("handoff", { reason: "The customer asks for a person" });

      const [name = "", phone = "", ...address] = text.split(/[,\n]/).map((part) => part.trim());
      if (normalizePhone(config, phone) && address.length) {
        const wanted = customer.map((line) => productInText(config, line)).filter((p) => p !== null).at(-1) ?? config.products[0];
        const id = wanted.options?.find((option) => option.inStock)?.id ?? wanted.id;
        const area = config.delivery.areas[0].id;
        return call("place_order", { items: [{ id, quantity: 1 }], name, phone, address: address.join(", "), area, note: "" });
      }
      if (product) {
        return say(`${priceLine(config, product)}\n\n${product.description}\n\nTo order, send: Name, phone, address`);
      }
      return say(`[Demo answers] Hello from ${config.shop.name}!\n\n${config.products.slice(0, 8).map((p) => priceLine(config, p)).join("\n")}\n\nWhich one would you like?`);
    },
  };
}
