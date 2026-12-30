// Gemini, through Google's REST API. Requests are translated from the Claude format and answers back to it.

import type Anthropic from "@anthropic-ai/sdk";
import type { Ai, AiAnswer, AiRequest } from "./types.ts";

const API = "https://generativelanguage.googleapis.com/v1beta/models";

type Part =
  | { text: string; thought?: boolean }
  | { inlineData: { mimeType: string; data: string } }
  | { functionCall: { name: string; args?: Record<string, unknown> }; thoughtSignature?: string }
  | { functionResponse: { name: string; response: Record<string, unknown> } };

interface Content {
  role: "user" | "model";
  parts: Part[];
}

interface GeminiResponse {
  candidates?: { content?: { parts?: Part[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
}

/** Gemini wants the signature of each tool call back on the next request, so it is kept on the stored call. */
const SIGNATURE = "gemini_signature";

const BLOCKED = new Set(["SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "SPII", "RECITATION", "IMAGE_SAFETY"]);

/** Waits between tries. "Busy" (5xx) often lasts longer than a few seconds. */
const BUSY_WAITS = [2_000, 4_000, 8_000, 14_000];
const LIMIT_WAITS = [1_500, 3_000];

const thinkingConfig = (model: string) => (model.startsWith("gemini-2.5") ? { thinkingBudget: 0 } : { thinkingLevel: "low" });

/** Gemini's schemas have no additionalProperties. */
function toSchema(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(toSchema);
  if (!schema || typeof schema !== "object") return schema;
  return Object.fromEntries(
    Object.entries(schema)
      .filter(([key]) => key !== "additionalProperties")
      .map(([key, value]) => [key, toSchema(value)]),
  );
}

export function toGeminiRequest(request: AiRequest, model: string) {
  const toolNames = new Map<string, string>();
  const contents: Content[] = [];

  for (const message of request.messages) {
    const role = message.role === "assistant" ? "model" : "user";
    const blocks: Anthropic.ContentBlockParam[] =
      typeof message.content === "string" ? [{ type: "text", text: message.content }] : message.content;
    const parts = blocks.flatMap((block): Part[] => {
      switch (block.type) {
        case "text":
          return block.text ? [{ text: block.text }] : [];
        case "image":
          return block.source.type === "base64" ? [{ inlineData: { mimeType: block.source.media_type, data: block.source.data } }] : [];
        case "tool_use": {
          toolNames.set(block.id, block.name);
          const signature = (block as unknown as Record<string, unknown>)[SIGNATURE];
          return [
            {
              functionCall: { name: block.name, args: (block.input ?? {}) as Record<string, unknown> },
              ...(typeof signature === "string" ? { thoughtSignature: signature } : {}),
            },
          ];
        }
        case "tool_result": {
          const text = typeof block.content === "string" ? block.content : "";
          const name = toolNames.get(block.tool_use_id) ?? "unknown";
          return [{ functionResponse: { name, response: block.is_error ? { error: text } : { result: text } } }];
        }
        default:
          return [];
      }
    });
    if (!parts.length) continue;
    // Gemini wants the roles to alternate.
    const last = contents.at(-1);
    if (last?.role === role) last.parts.push(...parts);
    else contents.push({ role, parts });
  }

  return {
    systemInstruction: { parts: [{ text: request.system.join("\n\n") }] },
    contents,
    tools: [
      {
        functionDeclarations: request.tools.map((tool) => ({
          name: tool.name,
          description: tool.description,
          parameters: toSchema(tool.input_schema),
        })),
      },
    ],
    generationConfig: { maxOutputTokens: 4096, thinkingConfig: thinkingConfig(model) },
  };
}

export function fromGeminiResponse(response: GeminiResponse): AiAnswer {
  const candidate = response.candidates?.[0];
  const content: Record<string, unknown>[] = [];
  for (const part of candidate?.content?.parts ?? []) {
    if ("text" in part) {
      if (part.thought || !part.text) continue;
      // One answer may come in several pieces, even cut inside a word: join them.
      const last = content.at(-1);
      if (last?.type === "text") last.text = `${last.text}${part.text}`;
      else content.push({ type: "text", text: part.text, citations: null });
    } else if ("functionCall" in part) {
      content.push({
        type: "tool_use",
        id: `gemini_${crypto.randomUUID()}`,
        name: part.functionCall.name,
        input: part.functionCall.args ?? {},
        ...(part.thoughtSignature ? { [SIGNATURE]: part.thoughtSignature } : {}),
      });
    }
  }
  const refused = Boolean(response.promptFeedback?.blockReason) || BLOCKED.has(candidate?.finishReason ?? "");
  return { content: content as unknown as Anthropic.ContentBlock[], refused };
}

async function generate(apiKey: string, model: string, body: unknown, fetcher: typeof fetch, sleep: (ms: number) => Promise<void>): Promise<GeminiResponse> {
  for (let attempt = 0; ; attempt++) {
    const response = await fetcher(`${API}/${model}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(60_000),
    });
    if (response.ok) return response.json();
    const waits = response.status === 429 ? LIMIT_WAITS : response.status >= 500 ? BUSY_WAITS : [];
    if (attempt >= waits.length) throw new Error(`Gemini ${response.status}: ${(await response.text()).slice(0, 300)}`);
    await sleep(waits[attempt]);
  }
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function createGemini(apiKey: string, model: string, fetcher: typeof fetch = fetch, sleep = wait): Ai {
  return {
    async answer(request) {
      return fromGeminiResponse(await generate(apiKey, model, toGeminiRequest(request, model), fetcher, sleep));
    },
  };
}

const TRANSCRIBE =
  "This is a voice message from a customer to a shop. Write down exactly what they say, in the language and script they speak. " +
  "Answer with only their words. If there is no clear speech, answer with nothing.";

/** What a customer said in a voice note, or "" if it can't be made out. */
export async function transcribe(apiKey: string, model: string, audioBase64: string, mimeType: string, fetcher: typeof fetch = fetch): Promise<string> {
  const body = {
    contents: [{ role: "user", parts: [{ inlineData: { mimeType, data: audioBase64 } }, { text: TRANSCRIBE }] }],
    generationConfig: { maxOutputTokens: 1024, thinkingConfig: thinkingConfig(model) },
  };
  const answer = fromGeminiResponse(await generate(apiKey, model, body, fetcher, wait));
  return answer.content.map((block) => (block.type === "text" ? block.text : "")).join("").trim();
}
