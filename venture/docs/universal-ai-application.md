# The five tests

> **Draft by Claude, not validated.** No customer, interview or measurement stands behind it. The founder changes it, decides and signs it.

| Test | Today | Proof | To pass it |
| --- | --- | --- | --- |
| 1. The main job is done from Claude **and** from ChatGPT | **Passed on staging, with made-up books** | On 2026-12-14 both real apps read, recorded for approval and ran a close: `product/docs/client-matrix.md`. The first close from Claude ended with wrong figures, a fault of ours. It is fixed on staging, and four closes since had the right figures | Do it once with a real customer |
| 2. The worker does it with no AI app open | **On this computer** | `product/test/workers/cut-off.test.ts` closes a month with every AI app shut out | Run it on staging |
| 3. One core behind both | **Passed in code** | Site, WhatsApp, API and connector call the same tools (`product/src/tools/`) and the same door | |
| 4. We own the logic, knowledge, records and customers, on our accounts | **Partly** | All code and data formats are ours. No accounts opened yet for the product | Open them in the company's name |
| 5. The walls hold in every channel | **Passed in tests** | `npm run test:walls` and the Workers suite | Run them against staging |
