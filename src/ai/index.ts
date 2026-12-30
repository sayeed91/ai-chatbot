// Picks the AI named by AI_PROVIDER in wrangler.jsonc.

import type { Env } from "../env.ts";
import { shop } from "../shop/index.ts";
import { createClaude } from "./claude.ts";
import { createDemo } from "./demo.ts";
import { createGemini } from "./gemini.ts";
import type { Ai } from "./types.ts";

export function createAi(env: Env): Ai {
  switch (env.AI_PROVIDER) {
    case "claude":
      return createClaude(required(env.ANTHROPIC_API_KEY, "ANTHROPIC_API_KEY"), env.CLAUDE_MODEL);
    case "gemini":
      return createGemini(required(env.GEMINI_API_KEY, "GEMINI_API_KEY"), env.GEMINI_MODEL);
    case "demo":
      return createDemo(shop);
    default:
      throw new Error(`Unknown AI_PROVIDER "${env.AI_PROVIDER}" in wrangler.jsonc`);
  }
}

function required(value: string | undefined, name: string): string {
  if (!value) throw new Error(`${name} is not set`);
  return value;
}
