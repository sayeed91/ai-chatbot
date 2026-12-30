// Claude, through Anthropic's API.

import Anthropic from "@anthropic-ai/sdk";
import type { Ai, ChatMessage } from "./types.ts";

export function createClaude(apiKey: string, model: string): Ai {
  const client = new Anthropic({ apiKey, maxRetries: 2, timeout: 60_000 });
  return {
    async answer({ system, tools, messages }) {
      const message = await client.messages.create({
        model,
        max_tokens: 4096,
        output_config: { effort: "low" }, // short chat answers: speed matters more than long thinking
        // The instructions and products are the same for every customer, so they are cached.
        system: system.map((text) => ({ type: "text", text, cache_control: { type: "ephemeral" } })),
        tools,
        messages: messages.map(cleanToolCalls),
      });
      return { content: message.content, refused: message.stop_reason === "refusal" };
    },
  };
}

/** After a change of AI, older tool calls can carry Gemini's extra field, which Claude refuses. */
export function cleanToolCalls(message: ChatMessage): ChatMessage {
  if (typeof message.content === "string") return message;
  const content = message.content.map((block) =>
    block.type === "tool_use" ? { type: block.type, id: block.id, name: block.name, input: block.input } : block,
  );
  return { ...message, content };
}
