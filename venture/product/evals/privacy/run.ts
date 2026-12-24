// Measures the privacy filter on evals/privacy/cases.txt and writes docs/privacy-filter-eval.md.
//   node evals/privacy/run.ts        (the model runs on this computer. Nothing is sent anywhere, and it costs nothing)
import { readFileSync, writeFileSync } from "node:fs";
import { both, detectFormats, CAUTION, type Label, type Span } from "../../src/privacy/detect.ts";

const NAMES: Record<string, Label> = { person: "PRIVATE_PERSON", email: "PRIVATE_EMAIL", phone: "PRIVATE_PHONE", address: "PRIVATE_ADDRESS", url: "PRIVATE_URL", date: "PRIVATE_DATE", account: "ACCOUNT_NUMBER", secret: "SECRET" };
export interface Case { shape: string; hard: string; text: string; gold: { start: number; end: number; label: Label }[] }
export function readCases(raw: string): Case[] {
  return raw.split(/\r?\n/).filter((l) => l && !l.startsWith("#")).map((l) => {
    const [shape, hard, ...rest] = l.split("|"), gold: Case["gold"] = []; let text = "", from = 0;
    const marked = rest.join("|").replaceAll("\\n", "\n");
    for (const m of marked.matchAll(/\[(\w+):([^\]]+)\]/g)) {
      const label = NAMES[m[1]!]; if (!label) throw new Error(`Unknown label in: ${l}`);
      text += marked.slice(from, m.index); gold.push({ start: text.length, end: text.length + m[2]!.length, label }); text += m[2]; from = m.index + m[0].length;
    }
    return { shape: shape!, hard: hard!, text: text + marked.slice(from), gold };
  });
}
/** A piece counts as found only when all its letters and digits are covered. Half a name left showing is a miss. */
const covered = (c: Case, g: Case["gold"][number], spans: Span[]) => [...Array(g.end - g.start).keys()].every((i) => !/[\p{L}\p{N}]/u.test(c.text[g.start + i]!) || spans.some((s) => s.start <= g.start + i && g.start + i < s.end));
const touches = (a: { start: number; end: number }, b: { start: number; end: number }) => a.start < b.end && b.start < a.end;
export interface Score { found: number; of: number; right: number; marked: number }
export function score(cases: Case[], answers: Span[][], label?: Label): Score {
  const s: Score = { found: 0, of: 0, right: 0, marked: 0 };
  cases.forEach((c, i) => {
    for (const g of c.gold) if (!label || g.label === label) { s.of++; if (covered(c, g, answers[i]!)) s.found++; }
    for (const x of answers[i]!) if (!label || x.label === label) { s.marked++; if (c.gold.some((g) => touches(g, x))) s.right++; }
  });
  return s;
}
const pct = (a: number, b: number) => (b ? `${Math.round((100 * a) / b)}% (${a} of ${b})` : "none");

if (process.argv[1]?.endsWith("run.ts")) {
  const cases = readCases(readFileSync(new URL("./cases.txt", import.meta.url), "utf8")), began = Date.now();
  const { load, spansOf } = await import("../../privacy-filter/detect.ts"), model = await load(), loaded = Date.now() - began, read: Awaited<ReturnType<typeof model.read>>[] = [], formats: Span[][] = [];
  const t = Date.now();
  for (const c of cases) read.push(await model.read(c.text));
  const ms = Date.now() - t, chars = cases.reduce((n, c) => n + c.text.length, 0), memory = Math.round(process.memoryUsage().rss / 1e6);
  const long = "Paid the supplier for paper and tape, nothing personal here. ".repeat(17).slice(0, 1000), t2 = Date.now();
  await model.detect(long);
  const longMs = Date.now() - t2;
  for (const c of cases) formats.push(await detectFormats(c.text));
  const at = (caution: number) => cases.map((c, i) => spansOf(c.text, read[i]!, model.labels, caution) as Span[]), joined = (caution: number) => Promise.all(cases.map((c, i) => both(detectFormats, async () => spansOf(c.text, read[i]!, model.labels, caution) as Span[])(c.text)));
  const rows: [string, Span[][]][] = [["Rules for fixed formats only", formats], ["Model only, caution 0", at(0)]];
  for (const caution of [0, 1, 2, 3, 4, 6]) rows.push([`Both, caution ${caution}`, await joined(caution)]);
  const now = await joined(CAUTION), clean = cases.map((c, i) => ({ c, i })).filter((x) => !x.c.gold.length), line = (c: Case) => c.text.replaceAll("\n", " / ").replaceAll("|", "\\|");
  const misses = cases.flatMap((c, i) => c.gold.filter((g) => !covered(c, g, now[i]!)).map((g) => ({ c, g, i }))), wrong = cases.flatMap((c, i) => now[i]!.filter((x) => !c.gold.some((g) => touches(g, x))).map((x) => ({ c, x })));
  const kinds = [...new Set(misses.map((m) => m.c.hard))].sort(), hard = [...new Set(cases.filter((c) => c.gold.length).map((c) => c.hard))];
  writeFileSync(new URL("../../docs/privacy-filter-eval.md", import.meta.url), `# Privacy filter: what it finds and what it misses

Written by \`node evals/privacy/run.ts\` on ${new Date().toISOString().slice(0, 10)}. Don't edit the figures by hand.

Claude wrote all ${cases.length} texts (${cases.reduce((n, c) => n + c.gold.length, 0)} personal details, and ${clean.length} texts with none). They are made up, and nobody who knows the customers has checked them. The rule for "card ending 4471" was added after this set showed the miss, so that one isn't an independent result. The sample is small, so read the percentages as a rough guide. **The filter is a measured layer. It doesn't make text anonymous, and it guarantees nothing.**

**Found** means every letter and digit of the detail was covered. Half a name left showing counts as a miss. **Right** means a marked piece touched a real detail.

## The trade-off

**Caution** is how strongly the decoder doubts that a token is ordinary text. 0 is the model's own setting. Higher finds more and marks more by mistake.

| What runs | Found | Right | Clean texts with a false mark |
| --- | --- | --- | --- |
${rows.map(([n, a]) => { const s = score(cases, a); return `| ${n} | ${pct(s.found, s.of)} | ${pct(s.right, s.marked)} | ${clean.filter((x) => a[x.i]!.length).length} of ${clean.length} |`; }).join("\n")}

## Each label, with both layers at caution ${CAUTION}

| Label | Found | Right |
| --- | --- | --- |
${Object.values(NAMES).map((l) => { const s = score(cases, now, l); return `| ${l} | ${pct(s.found, s.of)} | ${pct(s.right, s.marked)} |`; }).join("\n")}

## Each kind of difficulty, with both layers at caution ${CAUTION}

| What is hard | Found |
| --- | --- |
${hard.map((h) => { const pick = cases.map((c, i) => ({ c, i })).filter((x) => x.c.hard === h), s = score(pick.map((x) => x.c), pick.map((x) => now[x.i]!)); return `| ${h} | ${pct(s.found, s.of)} |`; }).join("\n")}

## Every miss

${kinds.map((k) => `**${k}**\n\n${misses.filter((m) => m.c.hard === k).map((m) => `- \`${m.c.text.slice(m.g.start, m.g.end)}\` (${m.g.label}) in "${line(m.c)}"`).join("\n")}`).join("\n\n") || "None."}

## Every false mark

${wrong.map((w) => `- \`${w.c.text.slice(w.x.start, w.x.end).replaceAll("\n", " / ")}\` as ${w.x.label} in "${line(w.c)}"`).join("\n") || "None."}

## Running it

| | On this PC (CPU, q4 weights) |
| --- | --- |
| Time to load | ${(loaded / 1000).toFixed(1)} seconds |
| One text of 1,000 characters | ${(longMs / 1000).toFixed(1)} seconds |
| One short text (${Math.round(chars / cases.length)} characters on average) | ${(ms / cases.length / 1000).toFixed(1)} seconds |
| Memory | ${memory} MB |

Not measured yet: the Cloudflare container's start time, speed and cost, because deploying it needs the founder's yes. Also not measured: whether the worker's answers get worse with masking, because that needs a paid model run on the golden set.

## For the founder to decide

1. Which mistake costs more in each flow: a missed name, or a business name masked as a person?
2. How much caution to use in each flow. The code uses ${CAUTION} until you choose.
3. What to do about the scripts and kinds it misses most. Some choices are a rule, refusing those texts, or telling customers.
`);
  console.log(rows.map(([n, a]) => { const s = score(cases, a); return `${n}: found ${pct(s.found, s.of)}, right ${pct(s.right, s.marked)}`; }).join("\n"), `\n${cases.length} texts, ${misses.length} misses, ${wrong.length} false marks, ${memory} MB`);
}
