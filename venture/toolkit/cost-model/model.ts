// What one monthly close costs. See SPEC.md.
export type Source = { kind: "measured"; where: string } | { kind: "quoted"; interviewId: string } | { kind: "guessed" };
export interface Assumption { value: number; source: Source }

export interface ModelWork { name: string; model: string; itemsPerJob: Assumption; tokensInPerItem: Assumption; tokensOutPerItem: Assumption }
export interface Job { work: ModelWork[]; runtimeUsd: Assumption; reviewMinutes: Assumption; reviewerUsdPerHour: Assumption }
export interface Prices { readOn: string; perMillionTokens: Record<string, { input: number; output: number }> }
export interface JobCost { lines: { name: string; usd: number }[]; totalUsd: number }

const read = (name: string, a: Assumption): number => {
  if (!Number.isFinite(a.value) || a.value < 0) throw new Error(`${name} must be zero or more, not ${a.value}.`);
  return a.value;
};

export function priceJob(job: Job, prices: Prices): JobCost {
  const lines = job.work.map((w) => {
    const price = prices.perMillionTokens[w.model];
    if (!price) throw new Error(`No price recorded for ${w.model}.`);
    const perItem = (read(`${w.name} tokens in`, w.tokensInPerItem) * price.input + read(`${w.name} tokens out`, w.tokensOutPerItem) * price.output) / 1e6;
    return { name: w.name, usd: perItem * read(`${w.name} items`, w.itemsPerJob) };
  });
  lines.push({ name: "Runtime", usd: read("Runtime", job.runtimeUsd) });
  lines.push({ name: "Review", usd: (read("Review minutes", job.reviewMinutes) / 60) * read("Reviewer cost", job.reviewerUsdPerHour) });
  return { lines, totalUsd: lines.reduce((sum, l) => sum + l.usd, 0) };
}

export function contribution(job: Job, prices: Prices, pricePerResult: number) {
  const usd = pricePerResult - priceJob(job, prices).totalUsd;
  return { usd, margin: pricePerResult > 0 ? usd / pricePerResult : null };
}

/** The lowest price that leaves a given margin, for example 0.5 for 50 percent. */
export function priceFloor(job: Job, prices: Prices, margin: number): number {
  if (margin < 0 || margin >= 1) throw new Error("Margin must be from 0 up to, but not including, 1.");
  return priceJob(job, prices).totalUsd / (1 - margin);
}

export const biggestLine = (cost: JobCost) => cost.lines.reduce((a, b) => (b.usd > a.usd ? b : a));
