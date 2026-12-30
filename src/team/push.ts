// Notifications on the team's phones and computers (Web Push).

import type { Env } from "../env.ts";
import { InboxDatabase, type Device } from "../inbox/database.ts";
import { shop } from "../shop/index.ts";
import { authorization, encrypt } from "./push-encryption.ts";

export interface Notification {
  title: string;
  body: string;
  customerId?: string;
  /** Goes to every device, also those that only want important messages. */
  urgent: boolean;
}

const encoder = new TextEncoder();
const CONTACT = shop.shop.website || "https://example.com";

export function readKey(env: Env): JsonWebKey | null {
  return env.VAPID_PRIVATE_JWK ? (JSON.parse(env.VAPID_PRIVATE_JWK) as JsonWebKey) : null;
}

/** false when the device no longer wants notifications. */
async function sendTo(device: Device, { title, body, customerId, urgent }: Notification, key: JsonWebKey): Promise<boolean> {
  const message = { title: title.slice(0, 80), body: body.slice(0, 300), customerId };
  const response = await fetch(device.endpoint, {
    method: "POST",
    headers: {
      authorization: await authorization(device.endpoint, key, CONTACT),
      "content-encoding": "aes128gcm",
      "content-type": "application/octet-stream",
      ttl: "86400",
      urgency: urgent ? "high" : "normal",
    },
    body: await encrypt(encoder.encode(JSON.stringify(message)), device),
  });
  if (!response.ok) console.error(`notification not sent: ${response.status}`);
  return response.status !== 404 && response.status !== 410;
}

export async function pushToDevices(env: Env, notification: Notification): Promise<void> {
  const key = readKey(env);
  if (!key) return;
  const database = new InboxDatabase(env.DB);
  const devices = await database.listDevices(notification.urgent);
  await Promise.all(
    devices.map(async (device) => {
      if (!(await sendTo(device, notification, key))) await database.removeDevice(device.endpoint);
    }),
  );
}
