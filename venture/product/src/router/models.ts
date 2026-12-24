// Which model does which work. Chosen in code from the kind of work and the class of data, never by a model.
// Prices: anthropic.com, read 2026-12-13, US dollars for a million tokens.
// Which model may see which class of data: the founder's docs/platform-policy.md.
export type DataClass = "customer-financial" | "personal" | "public" | "synthetic";
export interface ModelEntry { id: string; provider: string; input: number; output: number; context: number; may: readonly DataClass[] }
export const MODELS = {
  main: { id: "anthropic/claude-sonnet-5.5", provider: "anthropic", input: 2, output: 10, context: 200_000, may: ["customer-financial", "personal", "public", "synthetic"] },
  small: { id: "anthropic/claude-haiku-5.5", provider: "anthropic", input: 0.1, output: 0.5, context: 200_000, may: ["customer-financial", "personal", "public", "synthetic"] },
} as const satisfies Record<string, ModelEntry>;
export type ModelName = keyof typeof MODELS;
export type Activity = "conversation" | "read_receipt" | "draft_lesson" | "judge" | "triage";
export type Registry = Record<string, ModelEntry>;
export type Routes = Record<Activity, { model: string; fallback: string | null }>;

// The founder's choice, 2026-12-14: the small model first, and the larger one when it can't be reached, or where tests show
// it does better (evals/connector/reports). Reading photos was measured with the larger one only, on 10 photos, so it stays there.
// The judge must differ from the model that drafts a lesson (src/learning/gate.ts checks it).
export const ROUTES = {
  conversation: { model: "small", fallback: "main" }, read_receipt: { model: "main", fallback: null },
  draft_lesson: { model: "small", fallback: null }, judge: { model: "main", fallback: null },
  triage: { model: "small", fallback: null },
} as const satisfies Record<Activity, { model: ModelName; fallback: ModelName | null }>;

/** What the tokens cost by our own price list, for when a provider reports no cost. An unknown model is priced as our dearest. */
export function priceOf(modelId: string, tokensIn: number, tokensOut: number, registry: Registry = MODELS): number {
  const known = Object.values(registry), m = known.find((x) => modelId.endsWith(x.id));
  return (tokensIn * (m?.input ?? Math.max(...known.map((x) => x.input))) + tokensOut * (m?.output ?? Math.max(...known.map((x) => x.output)))) / 1e6;
}
export interface Choice { model: ModelEntry; fallback: ModelEntry | null }
/** A model that may not see this class of data is never chosen, and never a fallback either. */
export function choose(activity: Activity, data: DataClass, registry: Registry = MODELS, routes: Routes = ROUTES): Choice {
  const route = routes[activity], allowed = (name: string | null) => { const m = name ? registry[name] : undefined; return m?.may.includes(data) ? m : null; };
  const model = allowed(route.model);
  if (!model) throw new Error(`No model is allowed to see ${data} data for ${activity}.`);
  return { model, fallback: allowed(route.fallback) };
}
