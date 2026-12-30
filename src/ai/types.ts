// What the rest of the bot needs from an AI. Requests and answers use the Claude message format for every provider.

import type Anthropic from "@anthropic-ai/sdk";

export type ContentBlock = Anthropic.ContentBlockParam;
export interface ChatMessage {
  role: "user" | "assistant";
  content: string | ContentBlock[];
}
export type ToolCall = Anthropic.ToolUseBlock;
export type Tool = Anthropic.Tool;

export interface AiRequest {
  /** Instructions, then the product list. */
  system: string[];
  tools: Tool[];
  messages: ChatMessage[];
}

export interface AiAnswer {
  content: Anthropic.ContentBlock[];
  /** The AI declined to answer. */
  refused: boolean;
}

export interface Ai {
  answer(request: AiRequest): Promise<AiAnswer>;
}
