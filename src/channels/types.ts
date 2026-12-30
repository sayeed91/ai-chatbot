// What WhatsApp, Messenger, Instagram and the test chat have in common. The rest of the code only knows these types.

export type ChannelName = "whatsapp" | "messenger" | "instagram" | "web";

export type FileKind = "image" | "video" | "audio" | "document";

/** How a `ref` starts: where the file is. files.ts opens it. */
export const WHATSAPP_FILE = "whatsapp:"; // + WhatsApp's media id
export const META_FILE = "meta:"; // + a link to Meta's file server
export const SHARED_FILE = "shared:"; // + the id of a SharedFile (shared-file.ts)

/** A photo, voice note, video or document. */
export interface FileRef {
  ref: string;
  kind: FileKind;
  name?: string;
}

/** Something the customer sent. */
export interface IncomingMessage {
  type: "message";
  customerId: string;
  messageId: string;
  text: string;
  files: FileRef[];
  name?: string;
  /** Title of the ad the customer came from. */
  ad?: string;
}

/** Something sent from the shop's own account: by this bot, by a person in Meta's inbox, or by another tool. */
export interface ShopMessage {
  type: "echo";
  customerId: string;
  messageId: string;
  text: string;
}

export type ChannelEvent = IncomingMessage | ShopMessage;

export interface OutgoingFile {
  bytes: ArrayBuffer;
  mimeType: string;
  kind: FileKind;
  name: string;
  caption: string;
}

/** Sending to one customer. */
export interface Channel {
  sendText(text: string): Promise<void>;
  sendPhoto(url: string, caption: string): Promise<void>;
  /** Sends a file from the team; the answer is its `ref`. `origin` is this Worker's address. */
  sendFile(file: OutgoingFile, origin: string): Promise<string>;
  /** Shows that the message was read and an answer is being written. */
  showTyping(messageId: string): Promise<void>;
  /** The customer's name, or "" if it isn't available. */
  findName(): Promise<string>;
}
