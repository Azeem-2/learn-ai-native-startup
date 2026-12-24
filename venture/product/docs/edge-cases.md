# Hard cases

`test/edge-cases/cases.json` holds 21 cases. **Claude wrote them all from general knowledge. None is real and no expert has confirmed one.** Step 45 needs at least twenty from the expert's own work, so replace them one by one.

**To add one**
1. The expert tells a real situation. Rough notes stay outside this repo.
2. Write it with made-up names and amounts of the same shape, the expert's answer, and one line on why a generic tool gets it wrong.
3. Set `confirmed_by` to the expert's role, never a name.
4. Run `npx vitest run test/edge-cases`. If the product fails, find the smallest fix: a rule in `venture/ksor/` that the expert approves, or code.
5. Keep the case, always. It runs on every change.

**What runs now:** the part decided by code. No model is asked. Comparing our worker with a plain model on the same cases needs paid calls and your yes.

| Date | Cases | Confirmed by the expert | Passing |
| --- | --- | --- | --- |
| 2026-12-13 | 21 | 0 | 21 |
