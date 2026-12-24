# Spec: the spending worker

Written by Claude on 2026-12-13, as a stand-in. **Step 16 asks the founder to write this spec and its failure tests.**

**Job:** answer "What did we spend on supplies last month?" for one shop, from made-up records.

**Tool:** `spending(category, month)`. It only reads. Code adds up the amounts.

**It works when:**
1. the figure in the answer comes from the tool,
2. it is told to refuse a question about anything else, and no tool runs,
3. input that makes no sense gets a refusal from the tool, not a figure,
4. if the server dies halfway, we know exactly what happens to the question.

The same tests run on two foundations: Pi Durable, and the OpenAI Agents SDK with nothing added.

**Run:** `npm test` and `node cost.ts`. No key and no cost: the model is scripted.

**What a scripted model can't show:** whether a real model refuses, and how well a cheaper one does.
