// The front door. Every request to the Worker that isn't a file in public/ comes in here.
//
//   /webhook    Meta delivers messages and comments here
//   /api/…      the inbox and test chat pages
//   /file/<id>  files the team sent, for Meta to download

import { readWebhook } from "./channels/index.ts";
import { isFromMeta } from "./channels/meta.ts";
import { readComments } from "./comments.ts";
import { getCustomer } from "./customer.ts";
import type { Env } from "./env.ts";
import { handleApi } from "./inbox/api.ts";
import { fileResponse } from "./inbox/files.ts";
import { readSharedFile } from "./shared-file.ts";
import { shop } from "./shop/index.ts";

export { Customer } from "./customer.ts";
export { SharedFile } from "./shared-file.ts";

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === "/webhook") return request.method === "POST" ? receiveWebhook(request, env, ctx) : confirmWebhook(url, env);
    if (url.pathname.startsWith("/api/")) return handleApi(request, env, url);
    if (url.pathname.startsWith("/file/")) {
      const file = await readSharedFile(env.FILES, url.pathname.slice("/file/".length));
      if (file) return fileResponse(file, request.headers.get("range"));
    }
    return new Response("Not found", { status: 404 });
  },
} satisfies ExportedHandler<Env>;

/** Meta checks the address once, when you save it in the app dashboard. */
function confirmWebhook({ searchParams }: URL, env: Env): Response {
  const isRight = Boolean(env.META_VERIFY_TOKEN) && searchParams.get("hub.verify_token") === env.META_VERIFY_TOKEN;
  if (searchParams.get("hub.mode") !== "subscribe" || !isRight) return new Response("Wrong verify token", { status: 403 });
  return new Response(searchParams.get("hub.challenge"), { headers: { "content-type": "text/plain" } });
}

async function receiveWebhook(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const text = await request.text();
  if (!env.META_APP_SECRET || !(await isFromMeta(text, request.headers.get("x-hub-signature-256"), env.META_APP_SECRET))) {
    return new Response("Wrong signature", { status: 401 });
  }
  // Meta wants an answer at once and repeats the call otherwise, so the work goes on in the background.
  ctx.waitUntil(deliver(JSON.parse(text), env));
  return new Response("OK");
}

async function deliver(body: { object?: string }, env: Env): Promise<void> {
  const messages = readWebhook(body).map((event) => {
    const customer = getCustomer(env, event.customerId);
    return event.type === "message" ? customer.receive(event) : customer.receiveEcho(event);
  });
  const comments = shop.comments.enabled && shop.bot.mode === "live" ? readComments(body) : [];
  const answers = comments.map((comment) => getCustomer(env, `comments-${comment.channel}-${comment.authorId}`).receiveComment(comment));
  for (const result of await Promise.allSettled([...messages, ...answers])) {
    if (result.status === "rejected") console.error("event not handled", result.reason);
  }
}
