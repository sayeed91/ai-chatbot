// WhatsApp, through Meta's official Cloud API. A customer's id is their phone number in digits.

import { callGraph, locationNote, NOTES, splitText, type Fetcher } from "./meta.ts";
import { WHATSAPP_FILE, type Channel, type ChannelEvent, type FileRef } from "./types.ts";

const MAX_TEXT = 4096;

interface Media {
  id?: string;
  caption?: string;
  filename?: string;
}

interface Message {
  from?: string;
  to?: string;
  id?: string;
  type?: string;
  text?: { body?: string };
  image?: Media;
  audio?: Media;
  video?: Media;
  document?: Media;
  sticker?: Media;
  location?: { latitude?: number; longitude?: number; name?: string; address?: string };
  button?: { text?: string };
  interactive?: { button_reply?: { title?: string }; list_reply?: { title?: string } };
  referral?: { headline?: string; body?: string };
}

export interface WhatsAppWebhook {
  entry?: {
    changes?: {
      field?: string;
      value?: {
        metadata?: { phone_number_id?: string };
        contacts?: { wa_id?: string; profile?: { name?: string } }[];
        messages?: Message[];
        message_echoes?: Message[];
      };
    }[];
  }[];
}

export function createWhatsApp(token: string, phoneNumberId: string, customerId: string, fetcher: Fetcher = fetch): Channel {
  const post = (body: object) => callGraph(token, `${phoneNumberId}/messages`, { messaging_product: "whatsapp", ...body }, fetcher);
  const send = (type: string, content: object) => post({ recipient_type: "individual", to: customerId, type, [type]: content });

  return {
    async sendText(text) {
      for (const body of splitText(text, MAX_TEXT)) await send("text", { body, preview_url: false });
    },
    async sendPhoto(url, caption) {
      await send("image", { link: url, caption });
    },
    async sendFile(file) {
      const form = new FormData();
      form.append("messaging_product", "whatsapp");
      form.append("type", file.mimeType);
      form.append("file", new Blob([file.bytes], { type: file.mimeType }), file.name);
      const { id } = await callGraph(token, `${phoneNumberId}/media`, form, fetcher);
      await send(file.kind, {
        id,
        ...(file.caption && file.kind !== "audio" ? { caption: file.caption } : {}),
        ...(file.kind === "document" ? { filename: file.name } : {}),
      });
      return `${WHATSAPP_FILE}${id}`;
    },
    async showTyping(messageId) {
      await post({ status: "read", message_id: messageId, typing_indicator: { type: "text" } });
    },
    async findName() {
      return ""; // comes with every message instead
    },
  };
}

export function readWhatsApp(body: WhatsAppWebhook, phoneNumberId: string): ChannelEvent[] {
  const events: ChannelEvent[] = [];
  for (const { field, value } of (body.entry ?? []).flatMap((entry) => entry.changes ?? [])) {
    if (!value || value.metadata?.phone_number_id !== phoneNumberId) continue; // another number of the same account
    if (field === "messages") {
      for (const message of value.messages ?? []) {
        const name = value.contacts?.find((contact) => contact.wa_id === message.from)?.profile?.name;
        const event = readMessage(message, name);
        if (event) events.push(event);
      }
    }
    // The number is also used in the WhatsApp Business app, and someone answered there.
    if (field === "smb_message_echoes") {
      for (const { to, id = "", text, type = "message" } of value.message_echoes ?? []) {
        if (to) events.push({ type: "echo", customerId: to, messageId: id, text: text?.body ?? `[${type}]` });
      }
    }
  }
  return events;
}

function readMessage(message: Message, name?: string): ChannelEvent | null {
  const { from, id = "", type } = message;
  if (!from) return null;
  const event = (text = "", files: FileRef[] = []): ChannelEvent => ({
    type: "message",
    customerId: from,
    messageId: id,
    text,
    files,
    name,
    ad: message.referral?.headline || message.referral?.body,
  });

  switch (type) {
    case "text":
      return event(message.text?.body);
    case "image":
      return message.image?.id ? event(message.image.caption, [{ ref: WHATSAPP_FILE + message.image.id, kind: "image" }]) : event(NOTES.other);
    case "audio":
    case "video":
    case "document": {
      const media = message[type];
      const text = [NOTES[type], media?.caption].filter(Boolean).join(" ");
      return event(text, media?.id ? [{ ref: WHATSAPP_FILE + media.id, kind: type, name: media.filename }] : []);
    }
    case "sticker":
      return event(NOTES.sticker);
    case "location": {
      const { latitude, longitude, name: place, address } = message.location ?? {};
      return event(locationNote(latitude, longitude, [place, address].filter(Boolean).join(", ")));
    }
    case "button":
      return event(message.button?.text);
    case "interactive":
      return event(message.interactive?.button_reply?.title ?? message.interactive?.list_reply?.title);
    case "reaction":
    case "system":
      return null; // nothing to answer
    default:
      return event(NOTES.other);
  }
}
