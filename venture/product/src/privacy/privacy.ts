// The one place customer text passes through before it goes somewhere else. Each flow has one action. When the
// filter can't answer, the text doesn't go: it fails closed.
import { safeError } from "../core/log.ts";
import type { Core } from "../core/app.ts";
import { AppError } from "../core/errors.ts";
import { seal, unseal } from "../core/seal.ts";
import { formats, type Detect, type Span } from "./detect.ts";

export type Action = "pass" | "mask" | "mask_formats" | "mask_and_restore" | "refuse";
export type Flow = "conversation" | "search-index" | "memory" | "dream" | "log" | "eval";
/** The founder's choices, 2026-12-14 (docs/personal-data-flows.md). In a chat, names stay, because the work needs them: "who was this paid to?".
 *  Emails, phone numbers, cards, accounts and keys don't, and finding those needs no model, so a chat never waits for the filter. */
export const ACTIONS: Record<Flow, Action> = { conversation: "mask_formats", "search-index": "mask", memory: "mask", dream: "mask", log: "mask", eval: "refuse" };
const KEEP_HOURS = 24; // how long a placeholder can be turned back, the founder's choice

export interface Privacy { detect: Detect; actions: Record<Flow, Action> }
const cut = (text: string, spans: Span[], put: (s: Span, value: string) => string) => {
  let out = "", at = 0;
  for (const s of spans) { out += text.slice(at, s.start) + put(s, text.slice(s.start, s.end)); at = s.end; }
  return out + text.slice(at);
};
export const mask = async (detect: Detect, text: string) => cut(text, await detect(text), (s) => `[${s.label}]`);

/** Applies the flow's action. `map` is set only when the values can be put back. */
export async function protect(core: Pick<Core, "db" | "keys" | "privacy">, companyId: string, flow: Flow, text: string): Promise<{ text: string; map: string | null }> {
  const action = core.privacy.actions[flow];
  if (action === "pass") return { text, map: null };
  if (action === "mask_formats") return { text: cut(text, formats(text), (s) => `[${s.label}]`), map: null };
  let spans: Span[];
  try { spans = await core.privacy.detect(text); } catch (error) {
    console.error(JSON.stringify({ event: "privacy.filter_failed", flow, message: safeError(error) }));
    throw new AppError("UNAVAILABLE", "We can't check this text for personal data right now, so it wasn't sent on. Try again later.");
  }
  if (action === "mask") return { text: cut(text, spans, (s) => `[${s.label}]`), map: null };
  if (action === "refuse") { if (spans.length) throw new AppError("INVALID_INPUT", "This text has personal data in it, so it can't be used here."); return { text, map: null }; }
  if (!spans.length) return { text, map: null };
  const values = new Map<string, string>(), count = new Map<string, number>();
  const masked = cut(text, spans, (s, value) => {
    const known = [...values].find(([, v]) => v === value)?.[0];
    if (known) return known;
    count.set(s.label, (count.get(s.label) ?? 0) + 1);
    const name = `[${s.label}_${count.get(s.label)}]`;
    values.set(name, value);
    return name;
  });
  const sealed = await seal(core.keys, companyId, `privacy:${flow}`, JSON.stringify([...values]));
  const [row] = await core.db.tx(companyId, (q) => q("INSERT INTO privacy_maps (company_id, flow, sealed, expires_at) VALUES ($1,$2,$3, now() + make_interval(hours => $4)) RETURNING id", [companyId, flow, sealed, KEEP_HOURS]));
  return { text: masked, map: row!.id };
}
/** Puts the real values back, for code that needs them. An expired or unknown map gives the masked text. */
export async function restore(core: Pick<Core, "db" | "keys">, companyId: string, map: string, text: string): Promise<string> {
  const [row] = await core.db.tx(companyId, (q) => q("SELECT flow, sealed FROM privacy_maps WHERE company_id = $1 AND id = $2 AND expires_at > now()", [companyId, map]));
  if (!row) return text;
  const values = new Map(JSON.parse(await unseal(core.keys, companyId, `privacy:${row.flow}`, row.sealed)) as [string, string][]);
  return text.replace(/\[[A-Z_]+_\d+\]/g, (name) => values.get(name) ?? name);
}
