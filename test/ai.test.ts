import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanToolCalls } from "../src/ai/claude.ts";
import { createDemo } from "../src/ai/demo.ts";
import { createGemini, fromGeminiResponse, toGeminiRequest } from "../src/ai/gemini.ts";
import type { ChatMessage } from "../src/ai/types.ts";
import { trimHistory } from "../src/brain/state.ts";
import { toolsFor } from "../src/brain/tools.ts";
import { demoShop } from "./helpers.ts";

const tools = toolsFor(demoShop());

test("a tool call survives the way to Gemini and back, with its signature", () => {
  const { content } = fromGeminiResponse({
    candidates: [{ content: { parts: [{ text: "thinking", thought: true }, { functionCall: { name: "handoff", args: { reason: "x" } }, thoughtSignature: "sig" }] } }],
  });
  assert.equal(content.length, 1);
  const call = content[0] as { id: string };
  const messages: ChatMessage[] = [
    { role: "user", content: "hi" },
    { role: "assistant", content },
    { role: "user", content: [{ type: "tool_result", tool_use_id: call.id, content: "done" }] },
  ];
  const request = toGeminiRequest({ system: ["rules"], tools, messages }, "gemini-3.5-flash-lite");
  assert.deepEqual(request.contents[1].parts[0], { functionCall: { name: "handoff", args: { reason: "x" } }, thoughtSignature: "sig" });
  assert.deepEqual(request.contents[2].parts[0], { functionResponse: { name: "handoff", response: { result: "done" } } });
  assert.doesNotMatch(JSON.stringify(request.tools), /additionalProperties/);
  assert.deepEqual(cleanToolCalls(messages[1]).content, [{ type: "tool_use", id: call.id, name: "handoff", input: { reason: "x" } }]);
});

test("Gemini is asked again when it is busy, and a blocked answer is a refusal", async () => {
  const statuses = [503, 200];
  const fetcher = (async () => Response.json({ candidates: [{ content: { parts: [{ text: "Hel" }, { text: "lo" }] } }] }, { status: statuses.shift() })) as unknown as typeof fetch;
  const answer = await createGemini("key", "gemini-3.5-flash-lite", fetcher, async () => {}).answer({ system: [], tools, messages: [] });
  assert.equal((answer.content[0] as { text: string }).text, "Hello");
  assert.equal(fromGeminiResponse({ candidates: [{ finishReason: "SAFETY" }] }).refused, true);
});

test("a shortened history never starts in the middle of a tool call", () => {
  const history: ChatMessage[] = [
    { role: "user", content: "one" },
    { role: "assistant", content: [{ type: "tool_use", id: "a", name: "handoff", input: {} }] },
    { role: "user", content: [{ type: "tool_result", tool_use_id: "a", content: "ok" }] },
    { role: "assistant", content: "two" },
    { role: "user", content: "three" },
  ];
  assert.deepEqual(trimHistory(history, 3), history.slice(4));
  assert.deepEqual(trimHistory(history.slice(0, 4), 2), history.slice(0, 4));
});

test("the demo AI shows a price and takes an order", async () => {
  const demo = createDemo(demoShop());
  const ask = (...texts: string[]) => demo.answer({ system: [], tools, messages: texts.map((content) => ({ role: "user", content })) });
  assert.match(JSON.stringify((await ask("notebook?")).content), /\$8/);
  const [order] = (await ask("notebook?", "Sam Lee, 202-555-0123, 12 Main Street, Springfield")).content;
  assert.deepEqual((order as { input: { items: unknown } }).input.items, [{ id: "notebook", quantity: 1 }]);
});
