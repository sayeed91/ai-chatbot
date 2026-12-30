// What the bot remembers about one chat.

import type { ChatMessage } from "../ai/types.ts";
import { MAX_HISTORY } from "../constants.ts";

export interface PendingMessage {
  id: string;
  text: string;
  photos: string[];
  /** Title of the ad that opened the chat. */
  ad?: string;
}

export interface ChatState {
  history: ChatMessage[];
  /** Customer messages that have no answer yet. */
  pending: PendingMessage[];
  /** When to answer them. */
  replyAt: number | null;
  followUpAt: number | null;
  followUpSent: boolean;
  /** Until then a person has the chat and the bot is silent. */
  pausedUntil: number;
  /** The bot called the team and nobody has answered yet. */
  waitingForTeam: boolean;
  lastCustomerAt: number;
  orders: string[];
  /** The last order, so that the same one isn't placed twice. */
  lastOrder: { key: string; number: string; at: number } | null;
}

export function newState(): ChatState {
  return {
    history: [],
    pending: [],
    replyAt: null,
    followUpAt: null,
    followUpSent: false,
    pausedUntil: 0,
    waitingForTeam: false,
    lastCustomerAt: 0,
    orders: [],
    lastOrder: null,
  };
}

export interface StateStore {
  read(): Promise<ChatState>;
  /** Reads, changes and saves the state in one step. `change` must not wait for anything. */
  update<T>(change: (state: ChatState) => T): Promise<T>;
}

/** The newest messages, starting at one from the customer and never between a tool call and its result. */
export function trimHistory(history: ChatMessage[], max = MAX_HISTORY): ChatMessage[] {
  const isToolResult = (message: ChatMessage) =>
    Array.isArray(message.content) && message.content.some((block) => block.type === "tool_result");
  const canStart = (message: ChatMessage) => message.role === "user" && !isToolResult(message);

  const recent = history.slice(-max);
  const start = recent.findIndex(canStart);
  if (start >= 0) return recent.slice(start);
  const earlier = history.findLastIndex(canStart);
  return earlier >= 0 ? history.slice(earlier) : [];
}

/** Photos are only needed for the answer they came with; keeping them would fill the storage. */
export function withoutPhotos(message: ChatMessage): ChatMessage {
  if (typeof message.content === "string") return message;
  return {
    ...message,
    content: message.content.map((block) => (block.type === "image" ? { type: "text", text: "[photo from the customer]" } : block)),
  };
}
