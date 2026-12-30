// Draws the messages of a chat. Used by the inbox and the test chat.

import { el } from "/shared.js";

const AUTHORS = { bot: "Bot", team: "Team", phone: "Answered outside the inbox" };

function fileElement({ ref, kind, name }) {
  const url = `/api/file?ref=${encodeURIComponent(ref)}`;
  if (kind === "image") return el("a", { href: url, target: "_blank" }, el("img", { src: url, alt: "Photo", loading: "lazy" }));
  if (kind === "video") return el("video", { src: url, controls: true, preload: "metadata" });
  if (kind === "audio") return el("audio", { src: url, controls: true, preload: "none" });
  return el("div", {}, el("a", { href: url, download: name || "file" }, name || "Open the file"));
}

function bubble(message, time) {
  const { files = [], photoUrl } = JSON.parse(message.extra);
  const side = message.author === "customer" || message.author === "event" ? message.author : "shop";
  return el(
    "div",
    { className: `bubble ${side}` },
    photoUrl && el("img", { src: photoUrl, alt: "Product photo", loading: "lazy" }),
    ...files.map(fileElement),
    message.text,
    el("small", {}, [AUTHORS[message.author], time.format(message.at)].filter(Boolean).join(" · ")),
  );
}

/** Redraws only when there is something new, and stays at the bottom if the reader was there. */
export function drawMessages(box, messages, timezone) {
  const version = messages.map((message) => message.id).join();
  if (box.dataset.version === version) return;
  const time = new Intl.DateTimeFormat("en-GB", { timeZone: timezone, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const wasAtEnd = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
  box.dataset.version = version;
  box.replaceChildren(...messages.map((message) => bubble(message, time)));
  if (wasAtEnd) box.scrollTop = box.scrollHeight;
}
