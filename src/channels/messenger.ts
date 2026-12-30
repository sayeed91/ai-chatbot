// Facebook Messenger, and Instagram messages, which use the same format.
// A customer's id is "fb" or "ig" + the id Meta gives them for this Page or account.

import { callGraph, locationNote, NOTES, splitText, type Fetcher } from "./meta.ts";
import { META_FILE, SHARED_FILE, type Channel, type ChannelEvent, type FileRef, type OutgoingFile } from "./types.ts";

interface Attachment {
  type?: string;
  payload?: { url?: string; title?: string; sticker_id?: number; coordinates?: { lat?: number; long?: number } };
}

interface Referral {
  ads_context_data?: { ad_title?: string };
}

interface Messaging {
  sender?: { id?: string };
  recipient?: { id?: string };
  timestamp?: number;
  message?: { mid?: string; text?: string; is_echo?: boolean; is_deleted?: boolean; attachments?: Attachment[]; referral?: Referral };
  postback?: { mid?: string; title?: string; referral?: Referral };
}

export interface MessengerWebhook {
  object?: string;
  entry?: { id?: string; messaging?: Messaging[] }[];
}

export interface Account {
  channel: "messenger" | "instagram";
  token: string;
  /** The Instagram account id. A Messenger token belongs to one Page, so there it is "me". */
  accountId: string;
}

export interface MessengerTools {
  /**
   * Hears the id of every message we send. Meta reports those messages back like a person's,
   * and the id is how we recognise our own.
   */
  noteSent(messageId: string): void;
  /** Keeps a file at /file/<id> for a while and returns the id. */
  shareFile(file: OutgoingFile): Promise<string>;
}

export function createMessenger(account: Account, customerId: string, tools: MessengerTools, fetcher: Fetcher = fetch): Channel {
  const { channel, token, accountId } = account;
  const isInstagram = channel === "instagram";
  const person = customerId.slice(2);
  const path = `${accountId}/messages`;

  async function send(message: object): Promise<void> {
    const body = { recipient: { id: person }, message, ...(isInstagram ? {} : { messaging_type: "RESPONSE" }) };
    const { message_id } = await callGraph(token, path, body, fetcher);
    tools.noteSent(String(message_id ?? ""));
  }
  const sendAttachment = (type: string, url: string) => send({ attachment: { type, payload: { url } } });

  async function sendText(text: string): Promise<void> {
    for (const part of splitForChannel(channel, text)) await send({ text: part });
  }

  return {
    sendText,
    async sendPhoto(url, caption) {
      await sendAttachment("image", url);
      if (caption) await sendText(caption);
    },
    async sendFile(file, origin) {
      const id = await tools.shareFile(file); // Meta downloads the file from a link
      await sendAttachment(attachmentType(file), `${origin}/file/${id}`);
      if (file.caption) await sendText(file.caption);
      return `${SHARED_FILE}${id}`;
    },
    async showTyping() {
      await callGraph(token, path, { recipient: { id: person }, sender_action: "typing_on" }, fetcher);
    },
    async findName() {
      if (isInstagram) {
        const profile = await callGraph(token, `${person}?fields=name,username`, undefined, fetcher);
        return String(profile.name || profile.username || "").trim();
      }
      const chats = await callGraph(token, `me/conversations?platform=messenger&user_id=${person}&fields=participants`, undefined, fetcher);
      const people: { id?: string; name?: string }[] = chats.data?.[0]?.participants?.data ?? [];
      return people.find((p) => String(p.id) === person)?.name?.trim() ?? "";
    },
  };
}

/** Messenger allows 2000 characters a message, Instagram 1000 bytes (one letter can be 4 bytes). */
export function splitForChannel(channel: Account["channel"], text: string): string[] {
  if (channel === "messenger") return splitText(text, 2000);
  return splitText(text, 1000, (part) => new TextEncoder().encode(part).length);
}

/** Meta plays these sound formats; anything else goes as a file to download. */
function attachmentType({ kind, mimeType }: OutgoingFile): string {
  if (kind === "document") return "file";
  if (kind === "audio" && !/^audio\/(mpeg|mp4|aac|m4a|x-m4a|wav|x-wav)$/.test(mimeType)) return "file";
  return kind;
}

/** Only Meta's own file servers: a link in a message must never make the bot fetch anything else. */
export function isMetaFile(url: string): boolean {
  if (!URL.canParse(url)) return false;
  const { protocol, hostname } = new URL(url);
  return protocol === "https:" && /(^|\.)(fbcdn\.net|fbsbx\.com|cdninstagram\.com)$/.test(hostname);
}

export function readMessenger(body: MessengerWebhook, accountId: string): ChannelEvent[] {
  const prefix = body.object === "instagram" ? "ig" : "fb";
  return (body.entry ?? [])
    .filter((entry) => entry.id === accountId)
    .flatMap((entry) => entry.messaging ?? [])
    .map((messaging) => readMessaging(messaging, prefix))
    .filter((event) => event !== null);
}

function readMessaging({ sender, recipient, timestamp, message, postback }: Messaging, prefix: string): ChannelEvent | null {
  if (message?.is_echo) {
    if (!recipient?.id) return null;
    return { type: "echo", customerId: prefix + recipient.id, messageId: message.mid ?? "", text: message.text ?? "[attachment]" };
  }
  if (!sender?.id || message?.is_deleted) return null;
  const customerId = prefix + sender.id;
  const ad = (message?.referral ?? postback?.referral)?.ads_context_data?.ad_title;

  if (postback) {
    // A button, such as "Get started".
    return { type: "message", customerId, messageId: postback.mid ?? `button-${timestamp}`, text: postback.title ?? "", files: [], ad };
  }
  if (!message) return null; // read receipts and the like

  const files: FileRef[] = [];
  const notes: string[] = [];
  for (const { type = "", payload } of message.attachments ?? []) {
    const url = payload?.url;
    if (payload?.sticker_id || type === "sticker") notes.push(NOTES.sticker);
    else if (type === "image" && url) files.push({ ref: META_FILE + url, kind: "image" });
    else if ((type === "audio" || type === "video") && url) {
      files.push({ ref: META_FILE + url, kind: type });
      notes.push(NOTES[type]);
    } else if (type === "file" && url) {
      files.push({ ref: META_FILE + url, kind: "document" });
      notes.push(NOTES.document);
    } else if (type === "location") notes.push(locationNote(payload?.coordinates?.lat, payload?.coordinates?.long));
    else if (url && !message.text?.includes(url)) notes.push([payload?.title, url].filter(Boolean).join(" ")); // a shared post or link
  }
  const text = [...notes, message.text].filter(Boolean).join(" ");
  return { type: "message", customerId, messageId: message.mid ?? "", text: text || (files.length ? "" : NOTES.other), files, ad };
}
