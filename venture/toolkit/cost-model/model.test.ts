import { describe, expect, it } from "vitest";
import { biggestLine, contribution, priceFloor, priceJob, type Job } from "./model.ts";
import { monthlyClose as job, prices } from "./ledger-desk.ts";

const set = (key: "reviewMinutes" | "runtimeUsd", value: number): Job => ({ ...job, [key]: { value, source: { kind: "guessed" } } });

describe("the cost model", () => {
  it("prices a job as the sum of its parts", () => {
    const cost = priceJob(job, prices);
    expect(cost.totalUsd).toBeCloseTo(cost.lines.reduce((s, l) => s + l.usd, 0), 12);
    expect(cost.lines[0]!.usd).toBeCloseTo((200 * (1700 * 2 + 100 * 10)) / 1e6, 12); // worked by hand: $0.88
  });
  it("shows a negative contribution when the price is below cost", () => {
    const total = priceJob(job, prices).totalUsd;
    expect(contribution(job, prices, total - 1).usd).toBeCloseTo(-1, 9);
  });
  it("changes only the review line when the review time changes", () => {
    const before = priceJob(job, prices).lines, after = priceJob(set("reviewMinutes", 60), prices).lines;
    expect(after.filter((l, i) => l.usd !== before[i]!.usd).map((l) => l.name)).toEqual(["Review"]);
  });
  it("gives the price that leaves the margin asked for", () => {
    expect(contribution(job, prices, priceFloor(job, prices, 0.7)).margin).toBeCloseTo(0.7, 9);
  });
  it("names the line that matters most", () => expect(biggestLine(priceJob(job, prices)).name).toBe("Review"));
  it("refuses a negative quantity and a model with no price", () => {
    expect(() => priceJob(set("reviewMinutes", -1), prices)).toThrow("Review minutes");
    expect(() => priceJob(job, { ...prices, perMillionTokens: {} })).toThrow("No price recorded");
  });
  it("labels every assumption as a guess until someone is interviewed or a job is measured", () => {
    const all = [...job.work.flatMap((w) => [w.itemsPerJob, w.tokensInPerItem, w.tokensOutPerItem]), job.runtimeUsd, job.reviewMinutes, job.reviewerUsdPerHour];
    expect(all.every((a) => a.source.kind === "guessed")).toBe(true);
  });
});
