# Document search: how well it finds the answer

Written by `WRITE_REPORT=1 npx vitest run test/search` on 2026-12-13. The same check runs in CI.

Claude wrote the five documents and 29 questions. They are made up, and the set is small. Replace them with questions your customers really ask. The embeddings are real (Xenova/bge-m3@4de13258303883538bd53b696b452bf8099f0858, 8-bit weights) and were recorded on this PC. Workers AI serves the same model with its own weights, so check the threshold again on staging.

**Answered** means the right lines were among the passages found. **First** means they came first. **Quiet** means it found nothing for a question the documents don't answer.

| Lowest score accepted | Answered | First | Quiet |
| --- | --- | --- | --- |
| 0.3 | 21 of 22 | 19 of 22 | 0 of 7 |
| 0.35 | 21 of 22 | 19 of 22 | 0 of 7 |
| 0.4 | 21 of 22 | 19 of 22 | 0 of 7 |
| 0.45 | 21 of 22 | 19 of 22 | 3 of 7 |
| 0.5 (in use) | 19 of 22 | 18 of 22 | 5 of 7 |
| 0.55 | 13 of 22 | 13 of 22 | 7 of 7 |
| 0.6 | 12 of 22 | 12 of 22 | 7 of 7 |

## Missed at 0.5

- "How much notice do we give if we want to leave the shop early?" (best score 0.57)
- "Can we start selling hot soup?" (best score 0.47)
- "What is the monthly cost of the shop's insurance?" (best score 0.61)

## Not quiet at 0.5

- "What did we pay for the delivery van?" (best score 0.55)
- "When does our trademark run out?" (best score 0.51)

## What was chosen, and why

The first version used passages of about 900 characters and a guessed threshold of 0.55. It answered 12 of 22 and stayed quiet on 6 of 7. Passages of 450 and 300 characters gave almost the same results as each other, so 450 was kept and the threshold moved to 0.5. With so few questions, one answer more or less means nothing. CI fails below 85% answered or 70% quiet. Those floors were set after seeing the result, so passing them shows that search hasn't got worse, not that it is good enough.

A question that isn't quiet returns a passage that doesn't answer it. The model then has to say that the passage doesn't help, which is tested with a real model (step 34).
