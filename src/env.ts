// Everything Cloudflare gives the Worker: storage, settings (wrangler.jsonc) and secrets (.dev.vars).

import type { Customer } from "./customer.ts";
import type { SharedFile } from "./shared-file.ts";

export interface Env {
  CUSTOMERS: DurableObjectNamespace<Customer>;
  FILES: DurableObjectNamespace<SharedFile>;
  DB: D1Database;

  AI_PROVIDER: string; // "claude", "gemini" or "demo"
  CLAUDE_MODEL: string;
  GEMINI_MODEL: string;

  INBOX_PASSWORD?: string;
  META_VERIFY_TOKEN?: string;
  META_APP_SECRET?: string;
  VAPID_PRIVATE_JWK?: string;
  ANTHROPIC_API_KEY?: string;
  GEMINI_API_KEY?: string;
  WHATSAPP_TOKEN?: string;
  MESSENGER_TOKEN?: string;
  FACEBOOK_COMMENT_TOKEN?: string;
  INSTAGRAM_TOKEN?: string;
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_CHAT_ID?: string;
}
