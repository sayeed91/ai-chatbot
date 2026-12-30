// The team's inbox: the list of chats, one open chat, orders and settings.

import { drawMessages } from "/bubbles.js";
import { api, attempt, el, find, showLogin, showMessage, whenLoggedIn } from "/shared.js";

const REFRESH = 4000;
const CHANNEL_NAMES = { fb: "Messenger", ig: "Instagram", we: "Test chat" };

let shop = null;
let openId = "";
let openChat = null;

const chatPath = (action, more = "") => `${action}?id=${encodeURIComponent(openId)}${more}`;
const channelName = (id) => CHANNEL_NAMES[id.slice(0, 2)] ?? "WhatsApp";

// ---- The list ----

function customerRow(customer) {
  const time = new Intl.DateTimeFormat("en-GB", { timeZone: shop.timezone, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const row = el(
    "button",
    { className: "customer-row" },
    el("b", {}, customer.name || customer.id),
    el("span", { className: "muted" }, time.format(customer.last_at)),
    el("span", { className: "muted" }, `${channelName(customer.id)} · ${customer.last_text}`),
    customer.unread ? el("span", { className: "count" }, String(customer.unread)) : el("span"),
    customer.status === "need" && el("span", { className: "need" }, customer.reason || "Needs a person"),
  );
  row.setAttribute("aria-current", String(customer.id === openId));
  row.addEventListener("click", () => open(customer.id));
  return row;
}

async function refreshList() {
  const { customers, counts } = await api(`customers?${new URLSearchParams(new FormData(find("#filters")))}`);
  find("#customers").replaceChildren(
    ...(customers.length ? customers.map(customerRow) : [el("p", { className: "empty" }, "No chats here yet. New messages appear by themselves.")]),
  );
  document.title = counts.need ? `(${counts.need}) Inbox` : "Inbox";
}

// ---- One chat ----

async function open(id) {
  openId = id;
  history.replaceState(null, "", id ? `#${id}` : location.pathname);
  find("#app").classList.toggle("open", Boolean(id));
  find("#chat").hidden = !id;
  find("#no-chat").hidden = Boolean(id);
  delete find("#messages").dataset.version;
  find("#messages").replaceChildren();
  await attempt(refresh);
  find("#messages").scrollTop = find("#messages").scrollHeight;
}

async function refreshChat() {
  const id = openId;
  if (!id) return;
  const chat = await api(chatPath("chat"));
  if (id !== openId || !chat.customer) return; // another chat was opened meanwhile
  openChat = chat;
  const { customer, messages, pausedUntil } = chat;
  const until = new Intl.DateTimeFormat("en-GB", { timeZone: shop.timezone, hour: "2-digit", minute: "2-digit" }).format(pausedUntil);
  find("#chat-name").textContent = customer.name || customer.id;
  find("#chat-state").textContent = `${pausedUntil ? `Bot off until ${until}` : "Bot on"} · ${channelName(id)}`;
  find("#toggle-bot").textContent = pausedUntil ? "Turn bot on" : "Turn bot off";
  showReplyBox(customer, messages);
  drawMessages(find("#messages"), messages, shop.timezone);
}

/** Until the customer has written, Meta allows no message, except the one private answer to a comment, which the bot has sent. */
function showReplyBox(customer, messages) {
  const isLocked = !customer.last_customer_at;
  const hasCommented = messages.some(({ author, text }) => author === "event" && text.startsWith("Commented on a post:"));
  const reason = hasCommented ? "This customer only commented on a post." : "This customer has not messaged you yet.";
  find("#hint").textContent = `${reason} You can reply here once they message you.`;
  find("#hint").hidden = !isLocked;
  find("#quick").hidden = isLocked || !shop.quickReplies.length;
  find("#composer").inert = isLocked;
}

async function refresh() {
  await Promise.all([refreshList(), refreshChat()]);
}

async function send(text) {
  await api(chatPath("send"), { text });
  await refresh();
}

function setUpChat() {
  const input = find("#composer textarea");
  const button = find("#composer .main");

  find("#composer").addEventListener("submit", async (event) => {
    event.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    button.disabled = true;
    await attempt(async () => {
      await send(text);
      input.value = "";
    });
    button.disabled = false;
  });
  input.addEventListener("keydown", (event) => {
    const hasKeyboard = matchMedia("(pointer: fine)").matches;
    if (event.key !== "Enter" || event.shiftKey || event.isComposing || !hasKeyboard) return;
    event.preventDefault();
    find("#composer").requestSubmit();
  });

  find("#attach").addEventListener("click", () => find("#file").click());
  find("#file").addEventListener("change", async ({ target }) => {
    const [file] = target.files;
    if (!file) return;
    showMessage("Sending the file…");
    const details = `&name=${encodeURIComponent(file.name)}&caption=${encodeURIComponent(input.value.trim())}`;
    await attempt(async () => {
      await api(chatPath("upload", details), file, file.type || "application/octet-stream");
      input.value = "";
      showMessage("The file was sent.");
      await refresh();
    });
    target.value = "";
  });

  find("#quick").replaceChildren(
    ...shop.quickReplies.map((text) => {
      const choice = el("button", { className: "button", type: "button" }, text);
      choice.addEventListener("click", () => {
        input.value = text;
        input.focus();
      });
      return choice;
    }),
  );

  find("#back").addEventListener("click", () => open(""));
  find("#toggle-bot").addEventListener("click", () =>
    attempt(async () => {
      await api(chatPath("bot"), { on: Boolean(openChat?.pausedUntil) });
      await refresh();
    }),
  );

  find("#open-details").addEventListener("click", () => {
    find("#customer-id").textContent = openId;
    find("#note").value = openChat?.customer.note ?? "";
    find("#details").showModal();
  });
  find("#save-note").addEventListener("click", () =>
    attempt(async () => {
      await api(chatPath("note"), { note: find("#note").value });
      find("#details").close();
      await refresh();
    }),
  );
  find("#mark-done").addEventListener("click", () =>
    attempt(async () => {
      await api(chatPath("status"), { status: "done" });
      find("#details").close();
      await open("");
    }),
  );
}

// ---- Orders ----

async function showOrders() {
  const { orders } = await api("orders");
  const date = new Intl.DateTimeFormat("en-GB", { timeZone: shop.timezone, dateStyle: "medium", timeStyle: "short" });
  find("#order-list").replaceChildren(
    ...orders.map((order) => {
      const items = JSON.parse(order.items).map((item) => `${item.title} × ${item.quantity}`);
      const chat = el("button", { className: "button" }, "Open chat");
      chat.addEventListener("click", () => {
        find("#orders").close();
        open(order.customer_id);
      });
      const lines = [
        `${order.number} · ${date.format(order.at)}`,
        ...items,
        `Total ${shop.currency}${order.total} (delivery ${shop.currency}${order.delivery}, ${order.area})`,
        `${order.name}, ${order.phone}`,
        order.address,
        order.note,
      ];
      return el("article", { className: "order" }, lines.filter(Boolean).join("\n"), el("p", {}, chat));
    }),
  );
  if (!orders.length) find("#order-list").append(el("p", { className: "empty" }, "No orders yet."));
  find("#orders").showModal();
}

// ---- Notifications ----

async function setNotifications(mode) {
  if (!("PushManager" in window)) throw new Error("This browser has no notifications. On an iPhone, add this page to the Home Screen first.");
  if (!shop.pushKey) throw new Error("Notifications are not set up: VAPID_PRIVATE_JWK is missing.");
  const worker = await navigator.serviceWorker.ready;
  const current = await worker.pushManager.getSubscription();
  if (mode === "off") {
    if (current) await api("device/remove", { endpoint: current.endpoint });
    await current?.unsubscribe();
  } else {
    if ((await Notification.requestPermission()) !== "granted") throw new Error("Notifications are blocked in the browser settings.");
    const device = current ?? (await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: shop.pushKey }));
    const { endpoint, keys } = device.toJSON();
    await api("device", { endpoint, ...keys, mode });
  }
  localStorage.setItem("notifications", mode);
  showMessage(mode === "off" ? "Notifications are off." : "Notifications are on.");
}

function setUpSettings() {
  const choice = find("#notifications");
  const saved = () => localStorage.getItem("notifications") ?? "off";
  choice.value = saved();
  choice.addEventListener("change", async () => {
    await attempt(() => setNotifications(choice.value));
    choice.value = saved();
  });
  find("#open-settings").addEventListener("click", () => find("#settings").showModal());
  find("#open-orders").addEventListener("click", () => attempt(showOrders));
  find("#logout").addEventListener("click", () =>
    attempt(async () => {
      await api("logout", {});
      find("#settings").close();
      showLogin();
    }),
  );
  for (const button of document.querySelectorAll("[data-close]")) {
    button.addEventListener("click", () => button.closest("dialog").close());
  }
}

// ---- Start ----

let isSetUp = false;

await whenLoggedIn(async (settings) => {
  shop = settings;
  find("#shop-name").textContent = shop.name;
  const notes = { test: "Test mode: the bot answers only testers.", off: "The bot is off: it answers nobody." };
  find("#mode").textContent = shop.ai === "demo" ? "Demo answers: choose a real AI in wrangler.jsonc." : (notes[shop.botMode] ?? "");
  find("#mode").hidden = !find("#mode").textContent;

  if (!isSetUp) {
    isSetUp = true;
    setUpChat();
    setUpSettings();
    find("#filters").addEventListener("input", () => attempt(refreshList));
    find("#filters").addEventListener("submit", (event) => event.preventDefault());
    navigator.serviceWorker?.register("service-worker.js").catch(() => {});
    navigator.serviceWorker?.addEventListener("message", ({ data }) => open(data.customerId));
    setInterval(() => {
      if (!document.hidden && !find("#app").hidden) refresh().catch(() => {}); // the next try is seconds away
    }, REFRESH);
  }
  await open(location.hash.slice(1));
});
