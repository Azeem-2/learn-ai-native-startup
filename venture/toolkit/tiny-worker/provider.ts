// The worker as a Promptfoo custom provider, so the eval runs the same loop the product does.
import { PRICES, type ModelId } from "./prices.ts";
import { anthropicModel, runWorker } from "./worker.ts";

export default class TinyWorkerProvider {
  private readonly model: ModelId;
  constructor(options: { config: { model: string } }) {
    if (!(options.config.model in PRICES)) throw new Error(`No price recorded for ${options.config.model}.`);
    this.model = options.config.model as ModelId;
  }
  id() { return `tiny-worker:${this.model}`; }
  async callApi(prompt: string) {
    const key = process.env.ANTHROPIC_API_KEY;
    if (!key) return { error: "ANTHROPIC_API_KEY is not set." };
    const run = await runWorker(prompt, anthropicModel(this.model, key), { model: this.model });
    if (run.stoppedBecause !== "answered") return { error: `The worker stopped: ${run.stoppedBecause}.`, cost: run.costUsd };
    const prompt_ = run.calls.reduce((s, c) => s + c.inputTokens, 0), completion = run.calls.reduce((s, c) => s + c.outputTokens, 0);
    return { output: run.answer, cost: run.costUsd, tokenUsage: { prompt: prompt_, completion, total: prompt_ + completion } };
  }
}
