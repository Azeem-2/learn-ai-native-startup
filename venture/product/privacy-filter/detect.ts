// Loads the model from the files beside it and gives labelled pieces with their positions in the text.
import { fileURLToPath } from "node:url";
import { env, pipeline } from "@huggingface/transformers";
import { bestPath } from "./decode.ts";

export interface Span { start: number; end: number; label: string; score: number }
export const MODEL = "openai/privacy-filter";
const LABEL: Record<string, string> = { private_person: "PRIVATE_PERSON", private_email: "PRIVATE_EMAIL", private_phone: "PRIVATE_PHONE", private_address: "PRIVATE_ADDRESS", private_url: "PRIVATE_URL", private_date: "PRIVATE_DATE", account_number: "ACCOUNT_NUMBER", secret: "SECRET" };
const PIECE = 4000, OVERLAP = 200; // characters. Long text is read in pieces, so one document can't use all the memory

/** Where each token starts and ends. A token is a run of bytes, and one letter may take several, so this counts bytes. */
export function positions(text: string, tokens: string[]): { start: number; end: number }[] {
  const at: number[] = []; // for each byte of the text, the character it belongs to
  for (let i = 0; i < text.length; ) { const ch = String.fromCodePoint(text.codePointAt(i)!); for (let b = Buffer.byteLength(ch); b > 0; b--) at.push(i); i += ch.length; }
  let byte = 0;
  const out = tokens.map((t) => { const start = byte; byte += [...t].length; return { start, end: byte }; }); // in this tokenizer, each letter of a token stands for one byte
  if (byte !== at.length) throw new Error("The tokens don't add up to the text.");
  const after = (b: number) => { let n = b; while (n < at.length && at[n] === at[b - 1]) n++; return n < at.length ? at[n]! : text.length; };
  return out.map((p) => ({ start: at[p.start] ?? text.length, end: p.end > p.start ? after(p.end) : (at[p.start] ?? text.length) }));
}
export interface Read { where: { start: number; end: number }[]; logProbs: Float64Array[] }
export interface Filter { labels: string[]; read(text: string): Promise<Read>; detect(text: string, caution?: number): Promise<Span[]> }
/** Turns what the model said about each token into labelled pieces. A piece's score is the average over its tokens. */
export function spansOf(text: string, r: Read, labels: string[], caution = 0): Span[] {
  const out: (Span & { n: number })[] = [];
  bestPath(r.logProbs, labels, caution).forEach((l, i) => {
    const [edge, kind = ""] = labels[l]!.split(/-(.*)/), p = r.where[i]!, score = Math.exp(r.logProbs[i]![l]!), last = out.at(-1);
    if (edge === "O") return;
    if (edge === "B" || edge === "S" || !last) out.push({ start: p.start, end: p.end, label: LABEL[kind]!, score, n: 1 }); else { last.end = p.end; last.score += (score - last.score) / ++last.n; }
  });
  return out.map(({ start, end, label, score }) => { while (start < end && /\s/.test(text[start]!)) start++; while (end > start && /\s/.test(text[end - 1]!)) end--; return { start, end, label, score: Math.min(1, score) }; }).filter((s) => s.start < s.end);
}
export async function load(): Promise<Filter> {
  env.allowRemoteModels = false;
  env.localModelPath = fileURLToPath(new URL("./models/", import.meta.url));
  const { tokenizer, model } = (await pipeline("token-classification", MODEL, { device: "cpu", dtype: "q4" })) as any;
  const labels = Object.entries(model.config.id2label as Record<string, string>).sort(([a], [b]) => Number(a) - Number(b)).map(([, l]) => l);
  const read = async (text: string): Promise<Read> => {
    if (!text.trim()) return { where: [], logProbs: [] };
    const { logits } = await model(tokenizer(text)), [, tokens, wide] = logits.dims as [number, number, number], logProbs: Float64Array[] = [];
    for (let i = 0; i < tokens; i++) {
      const row = Float64Array.from(logits.data.subarray(i * wide, (i + 1) * wide), Number), top = Math.max(...row), sum = Math.log(row.reduce((s, x) => s + Math.exp(x - top), 0)) + top;
      logProbs.push(row.map((x) => x - sum));
    }
    return { where: positions(text, tokenizer.tokenize(text)), logProbs };
  };
  return {
    labels, read,
    async detect(text, caution = 0) {
      const spans: Span[] = [];
      for (let from = 0; from === 0 || from < text.length - OVERLAP; from += PIECE - OVERLAP) {
        const cut = /[\uDC00-\uDFFF]/.test(text[from] ?? "") ? from + 1 : from, piece = text.slice(cut, from + PIECE); // never start in the middle of a character
        for (const s of spansOf(piece, await read(piece), labels, caution)) spans.push({ ...s, start: s.start + cut, end: s.end + cut });
      }
      return spans;
    },
  };
}
