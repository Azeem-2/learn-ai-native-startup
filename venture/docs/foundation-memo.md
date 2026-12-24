# Foundation memo

> **Draft by Claude, not validated.** No customer, interview or measurement stands behind it. The founder changes it, decides and signs it.

**The same small worker was built twice** and killed in the middle of a job (`toolkit/foundation-trial/`, 8 tests, scripted model, 2026-12-13).

| | Pi Durable | OpenAI Agents SDK, nothing added | Claude Managed Agents |
| --- | --- | --- | --- |
| After the kill (**measured**; hosted one from its documentation) | Finished the job by itself. The tool ran once | Forgot the question. Asked again, it did everything again | Anthropic runs it. Not tried |
| Cost of one close: models (**estimated**) | $1.0054 | $1.0054 | $1.0054 |
| Running it (**estimated**) | $0.0016 | $0.0016 | $0.0223 |
| Done again after a crash (**estimated**) | 0 | $0.0101 | 0 |
| **Total, without the review** | **$1.01** | **$1.02** | **$1.03** |
| Who writes the crash handling | Pi | **You** | Anthropic |
| Where the conversation is kept | Your Cloudflare account | Yours | Anthropic's |
| Other companies' models | Yes | Yes | No |
| Worry | Experimental. Version upgrades change stored data one way | You must build and test the durability | One supplier for the model and the runtime |

Run `node cost.ts` there. Prices: [Anthropic](https://platform.claude.com/docs/en/about-claude/pricing) and [Cloudflare](https://developers.cloudflare.com/durable-objects/platform/pricing/), read 2026-12-13. The token counts, 4 seconds a call and 2% of jobs cut short are guesses.

**What this says:** cost doesn't decide it. Two cents separate all three, next to $20 of review. What decides it is who handles a crash, where the data lives, and how much you mind an experimental library.

**A cheaper model:** not scored. That needs real model calls, which need your yes. The trial is ready: `product/evals/intents.jsonl` and `model-trial.md`.

**Later:** Haiku 5.5, the cheaper Claude model, was scored on the connector, dashboard and attack sets on 2026-12-13 and 14 (`../product/docs/eval-results.md`). Those aren't this memo's trial: **the five golden questions are still unscored.**

**Your choice, and why** (founder, 2026-12-14): **Pi Durable on Cloudflare.** A close has stages, background jobs, questions and approvals over several days, so the work must last and recover. Cloudflare runs the servers, which suits one founder. If you change your mind, `product/src/worker/conversation.ts` and `src/env.ts` are the files that change. The tools, the books and the approvals don't.

**What would change it:** recovery that fails in tests, too much delay or cost, weak security, harmful dependence on one company, or rules on where data may be.
Claude adds: a Pi upgrade that can't read a stored conversation, or more than one day a month spent on Pi itself.
