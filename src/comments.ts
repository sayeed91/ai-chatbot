// Comments on Facebook and Instagram posts. Someone who asks about a product gets one private message and one
// short public answer, both from shop.config.json: the AI never writes in public. Complaints go to the team.

import { callGraph, type Fetcher } from "./channels/meta.ts";
import type { Account } from "./channels/messenger.ts";
import { DAY } from "./constants.ts";
import { priceLine, productInText } from "./shop/catalog.ts";
import type { ShopConfig } from "./shop/config.ts";
import { fillTemplate } from "./shop/orders.ts";

export interface Comment {
  channel: Account["channel"];
  commentId: string;
  postId: string;
  authorId: string;
  authorName: string;
  text: string;
}

interface CommentWebhook {
  object?: string;
  entry?: {
    id?: string;
    changes?: {
      field?: string;
      value?: {
        from?: { id?: string; name?: string; username?: string };
        // Facebook
        item?: string;
        verb?: string;
        comment_id?: string;
        post_id?: string;
        message?: string;
        created_time?: number;
        // Instagram
        id?: string;
        text?: string;
        media?: { id?: string };
      };
    }[];
  }[];
}

/** New comments by other people. Our own answers arrive here too and must never be answered. */
export function readComments(body: CommentWebhook, now = Date.now()): Comment[] {
  const comments: Comment[] = [];
  for (const entry of body.entry ?? []) {
    for (const { field, value } of entry.changes ?? []) {
      const author = value?.from;
      if (!value || !author?.id || author.id === entry.id) continue;
      const base = { authorId: author.id, authorName: author.name ?? author.username ?? "" };
      if (body.object === "instagram" && field === "comments" && value.id && value.media?.id) {
        comments.push({ ...base, channel: "instagram", commentId: value.id, postId: value.media.id, text: value.text ?? "" });
      }
      const isNew = value.item === "comment" && value.verb === "add" && now - (value.created_time ?? now / 1000) * 1000 < DAY;
      if (body.object === "page" && field === "feed" && isNew && value.comment_id && value.post_id) {
        comments.push({ ...base, channel: "messenger", commentId: value.comment_id, postId: value.post_id, text: value.message ?? "" });
      }
    }
  }
  return comments;
}

export type CommentKind = "interest" | "complaint" | "other";

export function commentKind(config: ShopConfig, text: string): CommentKind {
  if (hasWord(text, config.comments.complaintWords)) return "complaint";
  return hasWord(text, config.comments.interestWords) ? "interest" : "other";
}

/** Latin words must stand alone ("bad" is not in "badge"). Other scripts add endings to words, so there a part is enough. */
function hasWord(text: string, words: string[]): boolean {
  const lower = text.normalize("NFC").toLowerCase();
  return words.some((word) => {
    const wanted = word.normalize("NFC").toLowerCase();
    return /^[a-z]+$/.test(wanted) ? new RegExp(`(?<!\\p{L})${wanted}(?!\\p{L})`, "u").test(lower) : lower.includes(wanted);
  });
}

/** The private message: about the product the comment or the post names, or else the price list. */
export function privateText(config: ShopConfig, comment: string, post: string): string {
  const product = productInText(config, comment) ?? productInText(config, post);
  const about = product
    ? [priceLine(config, product), product.description, product.url].filter(Boolean).join("\n")
    : config.products.filter((p) => p.inStock).slice(0, 8).map((p) => priceLine(config, p)).join("\n");
  return fillTemplate(config.messages.commentPrivate, { product: about });
}

export function commentApi({ channel, token, accountId }: Account, fetcher: Fetcher = fetch) {
  const isInstagram = channel === "instagram";
  return {
    async postText(postId: string): Promise<string> {
      const field = isInstagram ? "caption" : "message";
      return String((await callGraph(token, `${postId}?fields=${field}`, undefined, fetcher))[field] ?? "");
    },
    /** Meta allows one private message per comment. Returns the customer's id and the message id. */
    async sendPrivate(commentId: string, text: string): Promise<{ customerId: string; messageId: string }> {
      const answer = await callGraph(token, `${accountId}/messages`, { recipient: { comment_id: commentId }, message: { text } }, fetcher);
      return { customerId: `${isInstagram ? "ig" : "fb"}${answer.recipient_id ?? ""}`, messageId: String(answer.message_id ?? "") };
    },
    async answerPublicly(commentId: string, text: string): Promise<void> {
      await callGraph(token, `${commentId}/${isInstagram ? "replies" : "comments"}`, { message: text }, fetcher);
    },
  };
}
