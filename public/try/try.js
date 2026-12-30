// The test chat: talk to the bot as a customer, without WhatsApp or Facebook.

import { drawMessages } from "/bubbles.js";
import { api, attempt, find, whenLoggedIn } from "/shared.js";

const newId = () => `web${crypto.randomUUID().replaceAll("-", "")}`;
let id = sessionStorage.getItem("test-chat") ?? newId();
let timezone = "UTC";

async function refresh() {
  const { messages } = await api(`chat?id=${id}`);
  drawMessages(find("#messages"), messages, timezone);
}

find("#composer").addEventListener("submit", async (event) => {
  event.preventDefault();
  const input = find("#composer input");
  const text = input.value.trim();
  if (!text) return;
  input.value = "";
  await attempt(async () => {
    await api(`try?id=${id}`, { text });
    await refresh();
  });
});

find("#restart").addEventListener("click", () => {
  id = newId();
  sessionStorage.setItem("test-chat", id);
  attempt(refresh);
});

await whenLoggedIn(async (shop) => {
  sessionStorage.setItem("test-chat", id);
  timezone = shop.timezone;
  find("#shop-name").textContent = shop.name;
  await refresh();
  setInterval(() => refresh().catch(() => {}), 1500);
});
