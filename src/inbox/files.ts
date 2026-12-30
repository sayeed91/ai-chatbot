// Files between the inbox page and the customer.

import type { OutgoingFile } from "../channels/types.ts";
import type { StoredFile } from "../channels/files.ts";

const MB = 1024 * 1024;

/** What WhatsApp accepts; Messenger and Instagram take these too. */
const KINDS = [
  { kind: "image", types: /^image\/(jpeg|png)$/, max: 5 * MB },
  { kind: "video", types: /^video\/(mp4|3gpp)$/, max: 16 * MB },
  { kind: "audio", types: /^audio\/(ogg|mpeg|mp4|aac|amr)$/, max: 16 * MB },
  { kind: "document", types: /^(?!image\/|video\/|audio\/)/, max: 25 * MB },
] as const;

/** Reads an uploaded file, or says in plain words why it can't be sent. */
export async function readUpload(request: Request, params: URLSearchParams): Promise<OutgoingFile | { error: string }> {
  const mimeType = (request.headers.get("content-type") || "application/octet-stream").split(";")[0].trim().toLowerCase();
  const rule = KINDS.find(({ types }) => types.test(mimeType));
  if (!rule) return { error: "This file type can't be sent. Use JPG or PNG photos, MP4 videos, MP3 audio or a PDF." };
  const bytes = await request.arrayBuffer();
  if (!bytes.byteLength) return { error: "The file is empty." };
  if (bytes.byteLength > rule.max) return { error: `The file is too big. The limit is ${rule.max / MB} MB.` };
  const name = (params.get("name") ?? "").replace(/[^\p{L}\p{N}\p{M}. _-]/gu, "").slice(-100) || "file";
  return { bytes, mimeType, kind: rule.kind, name, caption: (params.get("caption") ?? "").trim().slice(0, 1000) };
}

/** Types a browser may show. Anything else is only offered as a download, so a file can't run code in the inbox. */
const SAFE_TO_SHOW = /^(image\/(jpeg|png|gif|webp)|video\/[\w.+-]+|audio\/[\w.+-]+)$/;

/** Sends a file to the browser, in parts if it asks for them: iPhones play audio and video only that way. */
export function fileResponse({ bytes, mimeType }: StoredFile, range: string | null): Response {
  const headers: Record<string, string> = {
    "content-type": mimeType,
    "cache-control": "private, max-age=86400",
    "accept-ranges": "bytes",
    "x-content-type-options": "nosniff",
    ...(SAFE_TO_SHOW.test(mimeType) ? {} : { "content-disposition": "attachment" }),
  };
  const size = bytes.byteLength;
  const [, from, to] = /^bytes=(\d*)-(\d*)$/.exec(range ?? "") ?? [];
  if (!from && !to) return new Response(bytes, { headers });
  const start = from ? Number(from) : Math.max(0, size - Number(to));
  const end = from && to ? Math.min(Number(to), size - 1) : size - 1;
  if (start > end) return new Response(null, { status: 416, headers: { ...headers, "content-range": `bytes */${size}` } });
  return new Response(bytes.slice(start, end + 1), { status: 206, headers: { ...headers, "content-range": `bytes ${start}-${end}/${size}` } });
}
