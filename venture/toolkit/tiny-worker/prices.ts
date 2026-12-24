// Published prices in US dollars per million tokens.
// Read on 2026-12-13 from https://platform.claude.com/docs/en/about-claude/pricing
// Haiku 5.5's lower price is for prompts up to 100,000 tokens, which every call here is.
export const PRICES = {
  "claude-sonnet-5-5": { input: 2, output: 10 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5 },
} as const;

export type ModelId = keyof typeof PRICES;

export function costUsd(model: ModelId, inputTokens: number, outputTokens: number): number {
  const price = PRICES[model];
  return (inputTokens * price.input + outputTokens * price.output) / 1_000_000;
}
