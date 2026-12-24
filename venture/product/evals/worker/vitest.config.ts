import { defineConfig } from "vitest/config";
import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { WORKER } from "../../vitest.workers.config.ts";

const { ANTHROPIC_API_KEY = "", LIVE_MODEL = "claude-sonnet-5-5" } = process.env;
if (!ANTHROPIC_API_KEY) throw new Error("Run it with evals/worker/run.ts, after the founder's yes. It calls a paid model.");
export default defineConfig({
  plugins: [cloudflareTest({ ...WORKER, main: "./evals/worker/main.ts", miniflare: { ...WORKER.miniflare, bindings: { ...WORKER.miniflare.bindings, LIVE_KEY: ANTHROPIC_API_KEY, LIVE_MODEL } } })],
  test: { name: "live", include: ["evals/worker/*.live.ts"], testTimeout: 180_000, globalSetup: ["test/support/database.ts"], fileParallelism: false },
});
