// Login for the inbox: one team password, then a signed cookie that expires. Nothing is stored on the server.

import { DAY } from "../constants.ts";

const COOKIE = "inbox_session";
const SESSION = 30 * DAY;
const encoder = new TextEncoder();

async function sign(password: string, text: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return Buffer.from(await crypto.subtle.sign("HMAC", key, encoder.encode(text))).toString("hex");
}

/** Compares without stopping at the first difference, so the time taken says nothing. */
function isSame(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return difference === 0;
}

export async function isPassword(password: string, given: unknown): Promise<boolean> {
  return typeof given === "string" && isSame(await sign(password, given), await sign(password, password));
}

export async function loginCookie(password: string, now = Date.now()): Promise<string> {
  const expires = String(now + SESSION);
  const value = `${expires}.${await sign(password, `session ${expires}`)}`;
  return `${COOKIE}=${value}; Path=/; Max-Age=${SESSION / 1000}; HttpOnly; Secure; SameSite=Strict`;
}

export const LOGOUT_COOKIE = `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict`;

export async function isLoggedIn(password: string, cookies: string | null, now = Date.now()): Promise<boolean> {
  const [, expires, signature] = new RegExp(`(?:^|;\\s*)${COOKIE}=(\\d+)\\.([0-9a-f]+)`).exec(cookies ?? "") ?? [];
  if (!expires || Number(expires) < now) return false;
  return isSame(signature, await sign(password, `session ${expires}`));
}
