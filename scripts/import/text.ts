// Cleaning texts and links from other systems.

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", times: "×", deg: "°" };
const MAX_DESCRIPTION = 500;

export function decodeEntities(text: string): string {
  return text.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (whole, decimal?: string, hex?: string, name?: string) => {
    if (name) return ENTITIES[name.toLowerCase()] ?? whole;
    const code = decimal ? Number(decimal) : parseInt(hex!, 16);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
  });
}

/** One line of plain text from HTML. */
export function plainText(html: unknown): string {
  const text = String(html ?? "")
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<\/?[a-z][^>]*>/gi, " ");
  return decodeEntities(text).replace(/\s+/g, " ").trim();
}

/** A description short enough for the AI to read with every answer. */
export function shortText(html: unknown): string {
  const text = plainText(html);
  if (text.length <= MAX_DESCRIPTION) return text;
  return `${text.slice(0, MAX_DESCRIPTION).replace(/\s+\S*$/, "")}…`;
}

/** A full https:// link, or "" when it isn't one. `base` completes links like "/mug.jpg". */
export function link(value: unknown, base?: string): string {
  const text = decodeEntities(String(value ?? "")).trim();
  if (!text || (!base && !/^(https?:)?\/\//i.test(text)) || !URL.canParse(text, base ?? "https://x.invalid")) return "";
  const url = new URL(text, base ?? "https://x.invalid");
  if (url.protocol === "http:") url.protocol = "https:";
  return url.protocol === "https:" ? url.href : "";
}
