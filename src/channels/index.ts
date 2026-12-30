// The way to a customer, from their id alone: "8801…" WhatsApp, "fb…" Messenger, "ig…" Instagram, "web…" the test chat.

import type { Env } from "../env.ts";
import { saveSharedFile } from "../shared-file.ts";
import { shop } from "../shop/index.ts";
import { createMessenger, readMessenger, type Account, type MessengerWebhook } from "./messenger.ts";
import type { Channel, ChannelEvent, ChannelName } from "./types.ts";
import { createWhatsApp, readWhatsApp, type WhatsAppWebhook } from "./whatsapp.ts";

export const isCustomerId = (id: string) => /^(?:\d{6,18}|(?:fb|ig)\d{5,25}|web[a-z0-9]{6,40})$/.test(id);

export function channelOf(customerId: string): ChannelName {
  if (customerId.startsWith("fb")) return "messenger";
  if (customerId.startsWith("ig")) return "instagram";
  if (customerId.startsWith("web")) return "web";
  return "whatsapp";
}

export function metaAccount(env: Env, channel: "messenger" | "instagram"): Account {
  const token = channel === "messenger" ? env.MESSENGER_TOKEN : env.INSTAGRAM_TOKEN;
  if (!token) throw new Error(`${channel === "messenger" ? "MESSENGER_TOKEN" : "INSTAGRAM_TOKEN"} is not set`);
  return { channel, token, accountId: channel === "messenger" ? "me" : shop.channels.instagram.accountId };
}

export function createChannel(env: Env, customerId: string, noteSent: (messageId: string) => void): Channel {
  const channel = channelOf(customerId);
  switch (channel) {
    case "whatsapp":
      if (!env.WHATSAPP_TOKEN) throw new Error("WHATSAPP_TOKEN is not set");
      return createWhatsApp(env.WHATSAPP_TOKEN, shop.channels.whatsapp.phoneNumberId, customerId);
    case "messenger":
    case "instagram":
      return createMessenger(metaAccount(env, channel), customerId, {
        noteSent,
        shareFile: (file) => saveSharedFile(env.FILES, file),
      });
    case "web":
      return testChat;
  }
}

/** The test chat page reads the saved messages itself, so there is nothing to send. */
const testChat: Channel = {
  sendText: async () => {},
  sendPhoto: async () => {},
  sendFile: async () => {
    throw new Error("The test chat takes no files");
  },
  showTyping: async () => {},
  findName: async () => "Test chat",
};

/** The messages in one webhook call. */
export function readWebhook(body: { object?: string }): ChannelEvent[] {
  const { whatsapp, messenger, instagram } = shop.channels;
  switch (body.object) {
    case "whatsapp_business_account":
      return readWhatsApp(body as WhatsAppWebhook, whatsapp.phoneNumberId);
    case "page":
      return readMessenger(body as MessengerWebhook, messenger.pageId);
    case "instagram":
      return readMessenger(body as MessengerWebhook, instagram.accountId);
    default:
      return [];
  }
}
