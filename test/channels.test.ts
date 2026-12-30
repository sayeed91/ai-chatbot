import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { test } from "node:test";
import { isFromMeta, splitText } from "../src/channels/meta.ts";
import { createMessenger, isMetaFile, readMessenger, splitForChannel } from "../src/channels/messenger.ts";
import type { IncomingMessage } from "../src/channels/types.ts";
import { createWhatsApp, readWhatsApp } from "../src/channels/whatsapp.ts";

/** Stands in for Meta: remembers the requests and gives the next answer. */
function fakeMeta(...answers: { status?: number; body?: object }[]) {
  const requests: { url: string; body: any }[] = [];
  const fetcher = (async (url: string, init: RequestInit) => {
    requests.push({ url, body: typeof init.body === "string" ? JSON.parse(init.body) : init.body });
    const { status = 200, body = { message_id: "sent-1" } } = answers.shift() ?? {};
    return Response.json(body, { status });
  }) as unknown as typeof fetch;
  return { requests, fetcher };
}

const whatsappEvent = (message: object, field = "messages", key = "messages") => ({
  entry: [{ changes: [{ field, value: { metadata: { phone_number_id: "111" }, contacts: [{ wa_id: "8801700000000", profile: { name: "Rahim" } }], [key]: [message] } }] }],
});

test("only webhooks signed with the app secret are accepted", async () => {
  const signature = `sha256=${createHmac("sha256", "secret").update("{}").digest("hex")}`;
  assert.equal(await isFromMeta("{}", signature, "secret"), true);
  assert.equal(await isFromMeta("{ }", signature, "secret"), false);
  assert.equal(await isFromMeta("{}", signature, "other"), false);
  assert.equal(await isFromMeta("{}", null, "secret"), false);
  assert.equal(await isFromMeta("{}", "sha256=zz", "secret"), false);
});

test("WhatsApp: text, photo and voice are read", () => {
  const read = (message: object) => readWhatsApp(whatsappEvent({ from: "8801700000000", id: "w1", ...message }), "111")[0] as IncomingMessage;
  assert.deepEqual(read({ type: "text", text: { body: "hi" }, referral: { headline: "Mug ad" } }), {
    type: "message", customerId: "8801700000000", messageId: "w1", text: "hi", files: [], name: "Rahim", ad: "Mug ad",
  });
  assert.deepEqual(read({ type: "image", image: { id: "5", caption: "this" } }).files, [{ ref: "whatsapp:5", kind: "image" }]);
  assert.match(read({ type: "audio", audio: { id: "6" } }).text, /voice message/);
  assert.equal(read({ type: "reaction" }), undefined);
});

test("WhatsApp: another number and delivery reports are ignored, the Business app is noticed", () => {
  const message = { from: "8801700000000", id: "w1", type: "text", text: { body: "hi" } };
  assert.deepEqual(readWhatsApp(whatsappEvent(message), "222"), []);
  assert.deepEqual(readWhatsApp(whatsappEvent({}, "messages", "statuses"), "111"), []);
  const echo = whatsappEvent({ to: "8801700000000", id: "e1", text: { body: "from the app" } }, "smb_message_echoes", "message_echoes");
  assert.equal(readWhatsApp(echo, "111")[0].type, "echo");
});

test("WhatsApp: sends text, and says clearly what went wrong", async () => {
  const meta = fakeMeta({}, { status: 400, body: { error: { code: 131047, message: "Re-engagement message" } } });
  const channel = createWhatsApp("token", "111", "8801700000000", meta.fetcher);
  await channel.sendText("hello");
  assert.match(meta.requests[0].url, /\/111\/messages$/);
  assert.deepEqual(meta.requests[0].body.text, { body: "hello", preview_url: false });
  await assert.rejects(channel.sendText("late"), /131047/);
});

const page = (messaging: object, object = "page") => ({ object, entry: [{ id: "900", messaging: [messaging] }] });

test("Messenger and Instagram: messages, attachments and buttons are read", () => {
  const read = (message: object, object?: string) => readMessenger(page({ sender: { id: "77777" }, message: { mid: "m1", ...message } }, object), "900")[0] as IncomingMessage;
  assert.equal(read({ text: "hi" }).customerId, "fb77777");
  assert.equal(read({ text: "hi" }, "instagram").customerId, "ig77777");
  const photo = read({ attachments: [{ type: "image", payload: { url: "https://scontent.fbcdn.net/a.jpg" } }] });
  assert.deepEqual([photo.text, photo.files.length], ["", 1]);
  assert.match(read({ attachments: [{ type: "image", payload: { url: "https://x.fbcdn.net/s.png", sticker_id: 1 } }] }).text, /sticker/);
  const button = readMessenger(page({ sender: { id: "77777" }, postback: { mid: "p1", title: "Get started" } }), "900")[0];
  assert.equal(button.text, "Get started");
  assert.deepEqual(readMessenger(page({ sender: { id: "77777" }, message: { text: "hi" } }), "other-page"), []);
});

test("Messenger: our own messages are noted, and come back as an echo", async () => {
  const meta = fakeMeta();
  const sent: string[] = [];
  const channel = createMessenger({ channel: "messenger", token: "t", accountId: "me" }, "fb77777", { noteSent: (id) => void sent.push(id), shareFile: async () => "file-1" }, meta.fetcher);
  await channel.sendText("hello");
  assert.deepEqual(sent, ["sent-1"]);
  assert.deepEqual(meta.requests[0].body.recipient, { id: "77777" });

  const file = { bytes: new ArrayBuffer(1), mimeType: "audio/ogg", kind: "audio", name: "a.ogg", caption: "" } as const;
  assert.equal(await channel.sendFile(file, "https://bot.example.com"), "shared:file-1");
  assert.deepEqual(meta.requests[1].body.message.attachment, { type: "file", payload: { url: "https://bot.example.com/file/file-1" } });

  const [echo] = readMessenger(page({ sender: { id: "900" }, recipient: { id: "77777" }, message: { mid: "sent-1", is_echo: true, text: "hello" } }), "900");
  assert.deepEqual(echo, { type: "echo", customerId: "fb77777", messageId: "sent-1", text: "hello" });
});

test("long messages are cut to each channel's limit without losing words", () => {
  const words = "\u4f60\u597d hello ".repeat(300).trim();
  const parts = splitForChannel("instagram", words);
  assert.ok(parts.every((part) => new TextEncoder().encode(part).length <= 1000));
  assert.equal(parts.join(" "), words);
  assert.ok(splitForChannel("messenger", "x".repeat(4100)).every((part) => part.length <= 2000));
  assert.deepEqual(splitText("  short  ", 10), ["short"]);
});

test("files are only downloaded from Meta's own servers", () => {
  assert.equal(isMetaFile("https://scontent.xx.fbcdn.net/a.jpg"), true);
  for (const url of ["http://scontent.fbcdn.net/a", "https://evilfbcdn.net/a", "https://fbcdn.net.evil.com/a", "file:///etc", "x"]) assert.equal(isMetaFile(url), false);
});
