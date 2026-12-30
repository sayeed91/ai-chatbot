// Tells the team that something happened: on their phones, and in Telegram when it is urgent.

import type { Env } from "../env.ts";
import { pushToDevices, type Notification } from "./push.ts";

/** Never fails: a notification that can't be sent must not stop the bot. */
export async function notifyTeam(env: Env, notification: Notification): Promise<void> {
  const jobs = [pushToDevices(env, notification)];
  if (notification.urgent) jobs.push(sendTelegram(env, `${notification.title}\n${notification.body}`));
  for (const result of await Promise.allSettled(jobs)) {
    if (result.status === "rejected") console.error("notification failed", result.reason);
  }
}

async function sendTelegram(env: Env, text: string): Promise<void> {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) return;
  const response = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text: text.slice(0, 4000) }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`Telegram ${response.status}`);
}
