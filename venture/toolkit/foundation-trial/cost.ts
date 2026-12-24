// What one monthly close would cost on each foundation. Run: node cost.ts
// Prices were read on 2026-12-13. How long and how often are guesses until real jobs run.
import { monthlyClose, prices } from "../cost-model/ledger-desk.ts";
import { priceJob } from "../cost-model/model.ts";

const guess = { secondsPerModelCall: 4, jobsCutShort: 0.02 };
const quoted = {
  durableObjectPerGbSecond: 12.5 / 1e6, // developers.cloudflare.com/durable-objects/platform/pricing, 128 MB for each object
  managedAgentsPerHour: 0.08, // platform.claude.com/docs/en/about-claude/pricing, only while it runs
};
const models = priceJob({ ...monthlyClose, reviewMinutes: { value: 0, source: { kind: "guessed" } }, runtimeUsd: { value: 0, source: { kind: "guessed" } } }, prices).totalUsd;
const calls = monthlyClose.work.reduce((n, w) => n + w.itemsPerJob.value, 0), seconds = calls * guess.secondsPerModelCall, object = seconds * 0.128 * quoted.durableObjectPerGbSecond;

console.log(`${calls} model calls, ${(seconds / 60).toFixed(0)} minutes of running, ${(guess.jobsCutShort * 100).toFixed(0)}% of jobs cut short halfway (guesses)`);
console.table([
  { foundation: "Pi Durable on Cloudflare", models, running: object, "done again after a crash": 0 }, // carries on from the last saved step
  { foundation: "OpenAI Agents SDK on Cloudflare, nothing added", models, running: object, "done again after a crash": (models * guess.jobsCutShort) / 2 },
  { foundation: "Claude Managed Agents", models, running: (seconds / 3600) * quoted.managedAgentsPerHour, "done again after a crash": 0 }, // from its documentation, not tried by us
].map((r) => ({ ...r, models: r.models.toFixed(4), running: r.running.toFixed(4), "done again after a crash": r["done again after a crash"].toFixed(4), total: (r.models + r.running + r["done again after a crash"]).toFixed(4) })));
