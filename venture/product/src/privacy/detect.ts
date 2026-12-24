// Finds personal data in text. Two layers: fixed formats by rule, checked here, and names and addresses by the
// Privacy Filter model in its own container. Neither is a guarantee, and the text is never called anonymous.
export const LABELS = ["PRIVATE_PERSON", "PRIVATE_EMAIL", "PRIVATE_PHONE", "PRIVATE_ADDRESS", "PRIVATE_URL", "PRIVATE_DATE", "ACCOUNT_NUMBER", "SECRET"] as const;
export type Label = (typeof LABELS)[number];
export interface Span { start: number; end: number; label: Label; score: number }
export type Detect = (text: string) => Promise<Span[]>;

const digits = (s: string) => s.replace(/\D/g, "");
const luhn = (s: string) => [...digits(s)].reverse().reduce((n, d, i) => { const x = Number(d) * (i % 2 ? 2 : 1); return n + (x > 9 ? x - 9 : x); }, 0) % 10 === 0;
function iban(s: string): boolean {
  const x = s.replace(/\s/g, "").toUpperCase();
  return x.length >= 15 && x.length <= 34 && [...(x.slice(4) + x.slice(0, 4))].reduce((n, c) => Number(`${n}${/\d/.test(c) ? c : c.charCodeAt(0) - 55}`) % 97, 0) === 1;
}
const RULES: { label: Label; find: RegExp; ok?(s: string): boolean }[] = [
  { label: "PRIVATE_EMAIL", find: /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu },
  { label: "SECRET", find: /\b(?:ldk_|sk_(?:live|test)_|whsec_|ghp_|AKIA)[\w/+=-]{12,}/g },
  { label: "ACCOUNT_NUMBER", find: /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{2,4}){3,8}\b/g, ok: iban },
  { label: "ACCOUNT_NUMBER", find: /\b\d(?:[ -]?\d){12,18}\b/g, ok: luhn },
  { label: "ACCOUNT_NUMBER", find: /(?<=\b(?:account|acct|a\/c)(?: (?:number|no\.?|ending(?: in)?))?[ :#]{1,3})\d[\d -]{3,20}\d/gi }, // our own ledger codes have four digits, so they pass
  { label: "ACCOUNT_NUMBER", find: /(?<=\bcard(?: (?:number|no\.?|ending(?: in)?))[ :#]{1,3})\d[\d -]{2,20}\d/gi },
  { label: "PRIVATE_PHONE", find: /(?<![\w.,-])(?:\+\d{1,3}[ .-]?)(?:\(?\d{1,5}\)?[ .-]?){2,5}\d{2,4}(?![\w-])/g, ok: (s) => digits(s).length >= 8 && digits(s).length <= 15 },
  { label: "PRIVATE_PHONE", find: /(?<![\w.,-])(?:\(\d{2,5}\)|0\d{1,4})[ .-]\d{3,4}[ .-]?\d{3,4}(?![\w-])/g, ok: (s) => digits(s).length >= 8 },
];
export const formats = (text: string): Span[] => settle(RULES.flatMap((r) => [...text.matchAll(r.find)].filter((m) => !r.ok || r.ok(m[0])).map((m) => ({ start: m.index, end: m.index + m[0].length, label: r.label, score: 1 }))));
export const detectFormats: Detect = async (text) => formats(text);

/** Sorts spans and joins those that overlap, so no piece of a value is left showing. */
export function settle(spans: Span[]): Span[] {
  const out: Span[] = [];
  for (const s of [...spans].sort((a, b) => a.start - b.start || b.end - a.end)) {
    const last = out.at(-1);
    if (last && s.start < last.end) { if (s.end > last.end) last.end = s.end; } else out.push({ ...s });
  }
  return out;
}
/** How careful the model is: 0 is its own setting, and higher finds more and marks more by mistake. To measure again on real words, with permission (docs/privacy-filter-eval.md). */
export const CAUTION = 0;
/** The model in its container. Anything but a clear answer is an error, so the caller fails closed. */
export const filterService = (service: { fetch(request: Request): Promise<Response> }, caution = CAUTION): Detect => async (text) => {
  const r = await service.fetch(new Request("http://privacy-filter/detect", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text, caution }), signal: AbortSignal.timeout(20_000) }));
  if (!r.ok) throw new Error(`The privacy filter answered ${r.status}.`);
  const { spans } = (await r.json()) as { spans?: Span[] };
  if (!Array.isArray(spans) || spans.some((s) => !Number.isInteger(s.start) || !Number.isInteger(s.end) || s.start < 0 || s.end > text.length || s.start >= s.end || !LABELS.includes(s.label))) throw new Error("The privacy filter gave an unexpected answer.");
  return settle(spans);
};
export const both = (...detectors: Detect[]): Detect => async (text) => settle((await Promise.all(detectors.map((d) => d(text)))).flat());
