// The expert's rules. Only documents that `ksor build` admitted get here (see scripts/build-rules.ts).
// With no admitted rule the worker has nothing to apply, so it asks a person.
import { z } from "zod";
import { isDecimal, magnitude, toUnits } from "../core/money.ts";

const Policy = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("category"), counterparties: z.array(z.string().min(2)).min(1), direction: z.enum(["in", "out"]), account: z.string() }),
  z.object({ kind: z.literal("post_without_review"), currency: z.string().length(3), up_to: z.string().refine(isDecimal) }),
  z.object({ kind: z.literal("match_window"), days: z.number().int().min(0).max(60),
    method: z.enum(["cheque", "card", "transfer"]).optional(), working: z.boolean().optional() }), // how far apart a bank line and its entry may be, for every payment or for one kind, in all days or in working days
  z.object({ kind: z.literal("applies_in"), country: z.string().regex(/^[A-Z]{2}$/) }), // the whole document is for companies in this country only. Without it, it holds everywhere
]);
export type Policy = z.infer<typeof Policy>;

export const RuleSet = z.object({
  synthetic: z.boolean(), // true only in test fixtures
  built_from: z.string(),
  documents: z.array(z.object({ document: z.string(), version: z.string().length(64), title: z.string(), text: z.string(), policies: z.array(Policy) })),
});
export type RuleSet = z.infer<typeof RuleSet>;
export type RuleDocument = RuleSet["documents"][number];
export interface RuleRef { document: string; version: string }

/** Case, accents and punctuation don't matter. Letters of every script do, or two names in Urdu would look the same. */
const plain = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^\p{L}\p{N}\p{M} ]/gu, " ").replace(/\s+/g, " ").trim();

export class Rules {
  readonly set: RuleSet;
  constructor(set: RuleSet) { this.set = set; }

  /** The rules for a company in this country. With no country set, only the ones that hold everywhere. */
  in(country: string | null): Rules {
    return new Rules({ ...this.set, documents: this.set.documents.filter((d) => {
      const only = d.policies.flatMap((p) => (p.kind === "applies_in" ? [p.country] : []));
      return !only.length || (country !== null && only.includes(country));
    }) });
  }

  /** The rules for this company now: its country's, without the ones stopped for it. */
  for(t: { country: string | null; suspended?: readonly string[] }): Rules {
    const here = this.in(t.country);
    return t.suspended?.length ? new Rules({ ...here.set, documents: here.set.documents.filter((d) => !t.suspended!.includes(d.document)) }) : here;
  }

  /** The category the expert's rules give, or null. Two rules that disagree give null too: a person decides. */
  categoryFor(counterparty: string, amount: string): { account: string; rule: RuleRef } | null {
    const direction = toUnits(amount) < 0n ? "out" : "in";
    const hits = this.set.documents.flatMap((d) => d.policies.flatMap((p) =>
      p.kind === "category" && p.direction === direction && p.counterparties.some((c) => plain(c) !== "" && plain(c) === plain(counterparty))
        ? [{ account: p.account, rule: { document: d.document, version: d.version } }] : []));
    return new Set(hits.map((h) => h.account)).size === 1 ? hits[0]! : null;
  }
  /** Whether a rule lets this amount be posted with no person. The lowest limit wins if there are several. */
  withinLimit(amount: string, currency: string): { allowed: boolean; rule: RuleRef | null } {
    const limits = this.set.documents.flatMap((d) => d.policies.flatMap((p) =>
      p.kind === "post_without_review" && p.currency === currency ? [{ limit: toUnits(p.up_to), rule: { document: d.document, version: d.version } }] : []))
      .sort((a, b) => (a.limit < b.limit ? -1 : 1));
    const lowest = limits[0];
    return lowest ? { allowed: magnitude(amount) <= lowest.limit, rule: lowest.rule } : { allowed: false, rule: null };
  }
  /** The fewest days any rule allows for this kind of payment, or null when no rule speaks. */
  matchWindow(method: "cheque" | "card" | "transfer" | null = null): { days: number; working: boolean; rule: RuleRef } | null {
    return this.set.documents.flatMap((d) => d.policies.flatMap((p) => p.kind === "match_window" && (!p.method || p.method === method) ? [{ days: p.days, working: p.working ?? false, rule: { document: d.document, version: d.version } }] : []))
      .sort((a, b) => a.days * (a.working ? 1.4 : 1) - b.days * (b.working ? 1.4 : 1))[0] ?? null;
  }
  isCurrent(ref: RuleRef): boolean {
    return this.set.documents.some((d) => d.document === ref.document && d.version === ref.version);
  }
}
