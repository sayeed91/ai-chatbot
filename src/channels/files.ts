// Opens a photo or file from its `ref`: "whatsapp:<id>", "meta:<link>" or "shared:<id>".

import type { Env } from "../env.ts";
import { readSharedFile } from "../shared-file.ts";
import { callGraph } from "./meta.ts";
import { isMetaFile } from "./messenger.ts";
import { META_FILE, SHARED_FILE, WHATSAPP_FILE } from "./types.ts";

export interface StoredFile {
  bytes: ArrayBuffer;
  mimeType: string;
}

/** null when the file is gone: Meta keeps files only for a limited time. */
export async function openFile(env: Env, ref: string): Promise<StoredFile | null> {
  if (ref.startsWith(SHARED_FILE)) return readSharedFile(env.FILES, ref.slice(SHARED_FILE.length));

  if (ref.startsWith(WHATSAPP_FILE)) {
    const id = ref.slice(WHATSAPP_FILE.length);
    if (!env.WHATSAPP_TOKEN || !/^\d+$/.test(id)) return null;
    const { url, mime_type } = await callGraph(env.WHATSAPP_TOKEN, id);
    return download(String(url), { authorization: `Bearer ${env.WHATSAPP_TOKEN}` }, mime_type);
  }

  if (ref.startsWith(META_FILE)) {
    const url = ref.slice(META_FILE.length);
    return isMetaFile(url) ? download(url) : null;
  }
  return null;
}

async function download(url: string, headers: Record<string, string> = {}, mimeType?: string): Promise<StoredFile | null> {
  const response = await fetch(url, { headers: { "user-agent": "ai-chatbot", ...headers }, signal: AbortSignal.timeout(30_000) });
  if (!response.ok) return null;
  const type = mimeType ?? response.headers.get("content-type") ?? "application/octet-stream";
  return { mimeType: type.split(";")[0].trim(), bytes: await response.arrayBuffer() };
}

export function toBase64(bytes: ArrayBuffer): string {
  return Buffer.from(bytes).toString("base64");
}
