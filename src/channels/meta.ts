// Shared by the three Meta channels: calling the Graph API, checking webhooks and cutting long messages.

import { GRAPH_URL } from "../constants.ts";

export type Fetcher = typeof fetch;

export class MetaError extends Error {
  readonly code: number;
  constructor(status: number, error: { code?: number; error_subcode?: number; message?: string } = {}) {
    super(`Meta ${status}, code ${error.code ?? "?"}/${error.error_subcode ?? "-"}: ${(error.message ?? "no details").slice(0, 200)}`);
    this.code = error.code ?? 0;
  }
}

/** GET without a body, POST with one. */
export async function callGraph(token: string, path: string, body?: object | FormData, fetcher: Fetcher = fetch): Promise<Record<string, any>> {
  const isForm = body instanceof FormData;
  const response = await fetcher(`${GRAPH_URL}/${path}`, {
    method: body ? "POST" : "GET",
    headers: { authorization: `Bearer ${token}`, ...(body && !isForm ? { "content-type": "application/json" } : {}) },
    body: isForm ? body : body && JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  const data = (await response.json().catch(() => ({}))) as Record<string, any>;
  if (!response.ok) throw new MetaError(response.status, data.error);
  return data;
}

/** Checks that a webhook really comes from Meta: X-Hub-Signature-256 is an HMAC of the body with the app secret. */
export async function isFromMeta(body: string, signature: string | null, appSecret: string): Promise<boolean> {
  const hex = /^sha256=([0-9a-f]{64})$/i.exec(signature ?? "")?.[1];
  if (!hex) return false;
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", encoder.encode(appSecret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  const given = Uint8Array.from(hex.match(/../g)!, (pair) => parseInt(pair, 16));
  return crypto.subtle.verify("HMAC", key, given, encoder.encode(body));
}

/** Cuts a text into pieces of at most `max`, at a line break or a space where possible. */
export function splitText(text: string, max: number, sizeOf = (part: string) => part.length): string[] {
  const parts: string[] = [];
  let rest = text.trim();
  while (sizeOf(rest) > max) {
    let end = 0;
    let size = 0;
    for (const character of rest) {
      size += sizeOf(character);
      if (size > max) break;
      end += character.length;
    }
    const piece = rest.slice(0, end);
    const cut = [piece.lastIndexOf("\n"), piece.lastIndexOf(" ")].find((at) => at > end / 2) ?? end;
    parts.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) parts.push(rest);
  return parts;
}

/** What the AI and the inbox read for things that aren't text. */
export const NOTES = {
  audio: "[The customer sent a voice message]",
  video: "[The customer sent a video]",
  document: "[The customer sent a file]",
  sticker: "[The customer sent a sticker]",
  other: "[The customer sent something the bot can't read]",
} as const;

export function locationNote(latitude?: number, longitude?: number, place = ""): string {
  const map = latitude !== undefined && longitude !== undefined ? `https://maps.google.com/?q=${latitude},${longitude}` : "";
  return `[The customer shared a location: ${[place, map].filter(Boolean).join(" ") || "no details"}]`;
}
