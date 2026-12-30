// npm run connect: checks each token in .dev.vars and asks Meta to send this app the messages of your number,
// Page and Instagram account.
//
// A new WhatsApp number must also be registered once, with a 6-digit PIN you choose and keep:
//   npm run connect -- 123456

import { readFileSync, writeFileSync } from "node:fs";
import { callGraph } from "../src/channels/meta.ts";
import { readSecrets, readShop, SECRETS_FILE } from "./project.ts";

const { whatsapp, messenger, instagram } = readShop().channels;
const secrets = readSecrets();
const [pin] = process.argv.slice(2);
let failed = false;

if (!secrets.WHATSAPP_TOKEN && !secrets.MESSENGER_TOKEN && !secrets.INSTAGRAM_TOKEN) {
  console.log("There is no Meta token in .dev.vars yet. docs/3-connect-meta.md shows where to get them.");
  process.exit(1);
}

async function step(name: string, work: () => Promise<void>): Promise<void> {
  try {
    await work();
    console.log(`✔ ${name}`);
  } catch (error) {
    failed = true;
    console.log(`✘ ${name}\n  ${(error as Error).message}`);
  }
}

/** Comments need the Page's own token. A system user's token can ask for it; then it takes its place in .dev.vars. */
async function pageToken(pageId: string, token: string): Promise<string> {
  const { access_token } = await callGraph(token, `${pageId}?fields=access_token`);
  if (!access_token || access_token === token) return token;
  const text = readFileSync(SECRETS_FILE, "utf8");
  writeFileSync(SECRETS_FILE, text.replace(/^FACEBOOK_COMMENT_TOKEN=.*$/m, () => `FACEBOOK_COMMENT_TOKEN=${access_token}`));
  return access_token;
}

if (whatsapp.phoneNumberId && secrets.WHATSAPP_TOKEN) {
  const token = secrets.WHATSAPP_TOKEN;
  await step("WhatsApp: the token can use the number", async () => {
    await callGraph(token, `${whatsapp.phoneNumberId}?fields=display_phone_number`);
  });
  if (pin) {
    await step("WhatsApp: the number is registered", async () => {
      await callGraph(token, `${whatsapp.phoneNumberId}/register`, { messaging_product: "whatsapp", pin });
    });
  }
  await step("WhatsApp: messages come to this app", async () => {
    await callGraph(token, `${whatsapp.accountId}/subscribed_apps`, {});
  });
}

if (messenger.pageId && secrets.MESSENGER_TOKEN) {
  const fields = "messages,messaging_postbacks,messaging_referrals,message_echoes";
  await step("Messenger: messages come to this app", async () => {
    await callGraph(secrets.MESSENGER_TOKEN, `${messenger.pageId}/subscribed_apps?subscribed_fields=${fields}`, {});
  });
  if (secrets.FACEBOOK_COMMENT_TOKEN) {
    await step("Facebook: comments come to this app", async () => {
      const token = await pageToken(messenger.pageId, secrets.FACEBOOK_COMMENT_TOKEN);
      await callGraph(token, `${messenger.pageId}/subscribed_apps?subscribed_fields=${fields},feed`, {});
    });
  }
}

if (instagram.accountId && secrets.INSTAGRAM_TOKEN) {
  await step("Instagram: messages and comments come to this app", async () => {
    const fields = "messages,messaging_postbacks,messaging_referral,comments";
    await callGraph(secrets.INSTAGRAM_TOKEN, `${instagram.accountId}/subscribed_apps?subscribed_fields=${fields}`, {});
  });
}

if (failed) {
  console.log("\ndocs/problems.md explains the usual reasons.");
  process.exit(1);
}
console.log("\nNow send the tokens to Cloudflare: npm run secrets");
