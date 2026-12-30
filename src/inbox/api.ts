// /api/…: what the inbox and test chat pages ask for. Everything except logging in needs the team password.

import { openFile } from "../channels/files.ts";
import { isCustomerId } from "../channels/index.ts";
import type { ChannelName } from "../channels/types.ts";
import { SECOND } from "../constants.ts";
import { getCustomer } from "../customer.ts";
import type { Env } from "../env.ts";
import { shop } from "../shop/index.ts";
import { readKey } from "../team/push.ts";
import { fromBase64Url, publicKey } from "../team/push-encryption.ts";
import { InboxDatabase, STATUSES, type Status } from "./database.ts";
import { fileResponse, readUpload } from "./files.ts";
import { isLoggedIn, isPassword, loginCookie, LOGOUT_COOKIE } from "./login.ts";

const CHANNELS: ChannelName[] = ["whatsapp", "messenger", "instagram", "web"];

const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(data, { status, headers: { "cache-control": "no-store", ...headers } });
const problem = (error: string, status = 400) => json({ error }, status);

export async function handleApi(request: Request, env: Env, url: URL): Promise<Response> {
  const password = env.INBOX_PASSWORD;
  if (!password) return problem("INBOX_PASSWORD is not set. Run: npm run keys", 503);
  // Browsers don't let other websites add this header, so only our own pages can change anything.
  if (request.method === "POST" && request.headers.get("x-inbox") !== "1") return problem("Not allowed", 403);

  const route = `${request.method} ${url.pathname.slice("/api/".length)}`;
  if (route === "POST login") {
    const { password: given } = await readJson(request);
    if (await isPassword(password, given)) return json({ ok: true }, 200, { "set-cookie": await loginCookie(password) });
    await new Promise((resolve) => setTimeout(resolve, SECOND)); // makes guessing slow
    return problem("Wrong password", 401);
  }
  if (!(await isLoggedIn(password, request.headers.get("cookie")))) return problem("Please log in", 401);

  const database = new InboxDatabase(env.DB);
  const params = url.searchParams;

  switch (route) {
    case "POST logout":
      return json({ ok: true }, 200, { "set-cookie": LOGOUT_COOKIE });

    case "GET shop": {
      const key = readKey(env);
      return json({
        name: shop.shop.name,
        currency: shop.shop.currency.symbol,
        timezone: shop.shop.timezone,
        quickReplies: shop.quickReplies,
        botMode: shop.bot.mode,
        ai: env.AI_PROVIDER,
        pushKey: key ? publicKey(key) : null,
      });
    }

    case "GET customers": {
      const [customers, counts] = await Promise.all([
        database.listCustomers({
          status: STATUSES.find((status) => status === params.get("status")),
          channel: CHANNELS.find((channel) => channel === params.get("channel")),
          search: params.get("search")?.trim().slice(0, 60),
        }),
        database.countByStatus(),
      ]);
      return json({ customers, counts });
    }

    case "GET orders":
      return json({ orders: await database.listOrders(shop.orders.numberPrefix) });

    case "GET file": {
      const file = await openFile(env, params.get("ref") ?? "").catch(() => null);
      return file ? fileResponse(file, request.headers.get("range")) : problem("This file is no longer available", 404);
    }

    case "POST device": {
      const { endpoint, p256dh, auth, mode } = await readJson(request);
      const isValid =
        URL.canParse(String(endpoint)) && String(endpoint).startsWith("https://") &&
        fromBase64Url(String(p256dh)).length === 65 && fromBase64Url(String(auth)).length === 16;
      if (!isValid) return problem("This browser gave no valid subscription");
      await database.saveDevice({ endpoint: String(endpoint), p256dh: String(p256dh), auth: String(auth), mode: mode === "need" ? "need" : "all" });
      return json({ ok: true });
    }

    case "POST device/remove":
      await database.removeDevice(String((await readJson(request)).endpoint));
      return json({ ok: true });
  }

  // Everything below is about one customer.
  const id = params.get("id") ?? "";
  if (!isCustomerId(id)) return problem("Not found", 404);
  const customer = getCustomer(env, id);

  switch (route) {
    case "GET chat": {
      const [info, messages, pausedUntil] = await Promise.all([database.getCustomer(id), database.listMessages(id), customer.pausedUntil()]);
      if (!info) return json({ customer: null, messages: [], pausedUntil: 0 });
      if (info.unread) await database.markRead(id);
      return json({ customer: info, messages, pausedUntil });
    }

    case "POST send": {
      const text = String((await readJson(request)).text ?? "").trim();
      if (!text) return problem("Write a message first");
      const result = await customer.sendFromTeam(id, text.slice(0, 4000));
      return result.ok ? json(result) : problem(result.error, 502);
    }

    case "POST upload": {
      const file = await readUpload(request, params);
      if ("error" in file) return problem(file.error);
      const result = await customer.sendFileFromTeam(id, file, url.origin);
      return result.ok ? json(result) : problem(result.error, 502);
    }

    case "POST bot":
      await customer.setBot(id, (await readJson(request)).on === true);
      return json({ ok: true });

    case "POST status": {
      const { status } = await readJson(request);
      if (!STATUSES.includes(status as Status)) return problem("Unknown status");
      await database.setStatus(id, status as Status);
      return json({ ok: true });
    }

    case "POST note":
      await database.setNote(id, String((await readJson(request)).note ?? ""));
      return json({ ok: true });

    case "POST try": {
      // The test chat page: talk to the bot as a customer.
      const text = String((await readJson(request)).text ?? "").trim().slice(0, 2000);
      if (!id.startsWith("web") || !text) return problem("Write a message first");
      await customer.receive({ type: "message", customerId: id, messageId: crypto.randomUUID(), text, files: [] });
      return json({ ok: true });
    }
  }
  return problem("Not found", 404);
}

async function readJson(request: Request): Promise<Record<string, unknown>> {
  const body: unknown = await request.json().catch(() => null);
  return body && typeof body === "object" ? (body as Record<string, unknown>) : {};
}
