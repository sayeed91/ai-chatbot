// Files the team sends on Messenger and Instagram. Meta downloads them from /file/<id>, so they need a public
// address; the id is random and can't be guessed. Each file is deleted after 30 days.

import { DurableObject } from "cloudflare:workers";
import type { StoredFile } from "./channels/files.ts";
import { DAY } from "./constants.ts";
import type { Env } from "./env.ts";

const PIECE = 1024 * 1024; // one stored value can be at most 2 MB

export class SharedFile extends DurableObject<Env> {
  async save({ bytes, mimeType }: StoredFile): Promise<void> {
    const pieces = Math.ceil(bytes.byteLength / PIECE);
    for (let i = 0; i < pieces; i++) await this.ctx.storage.put(`piece-${i}`, bytes.slice(i * PIECE, (i + 1) * PIECE));
    await this.ctx.storage.put("file", { mimeType, pieces });
    await this.ctx.storage.setAlarm(Date.now() + 30 * DAY);
  }

  async read(): Promise<StoredFile | null> {
    const file = await this.ctx.storage.get<{ mimeType: string; pieces: number }>("file");
    if (!file) return null;
    const pieces: ArrayBuffer[] = [];
    for (let i = 0; i < file.pieces; i++) pieces.push((await this.ctx.storage.get<ArrayBuffer>(`piece-${i}`))!);
    return { mimeType: file.mimeType, bytes: await new Blob(pieces).arrayBuffer() };
  }

  async alarm(): Promise<void> {
    await this.ctx.storage.deleteAll();
  }
}

export async function saveSharedFile(files: Env["FILES"], { bytes, mimeType }: StoredFile): Promise<string> {
  const id = crypto.randomUUID();
  await files.get(files.idFromName(id)).save({ bytes, mimeType });
  return id;
}

export async function readSharedFile(files: Env["FILES"], id: string): Promise<StoredFile | null> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  return files.get(files.idFromName(id)).read();
}
