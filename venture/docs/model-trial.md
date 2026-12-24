# Open-weight model on trial

> **Draft by Claude, not validated.** No customer, interview or measurement stands behind it. The founder changes it, decides and signs it.
> **Not run.** Cloudflare's models need the paid gateway, or a key for them, and you chose the free plan. The plan is fixed now, so the results can't move the bar.

**The question:** can a cheap open-weight model sort bank lines as well as the one we use?

| | |
| --- | --- |
| Activity | Sorting bank lines. It is routine, and 88% of the estimated model cost |
| Now | Haiku 5.5, with Sonnet 5.5 as the stand-in |
| Candidates | Two open-weight models from the [Workers AI list](https://developers.cloudflare.com/workers-ai/models/) that can call tools. Pick the cheapest two that day, because the list changes. Write each price and the date: ______ |
| Same test for both | The golden set your expert confirms, with the cases held back. Today's cases are Claude's drafts |
| May it see this data? | `platform-policy.md` must say yes for customers' financial data, on Cloudflare only |

| Measure | Bar, set before the run | Ours | Candidate |
| --- | --- | --- | --- |
| Right category | No more than 2 points below ours | | |
| Right tool, right input | No more than 2 points below ours | | |
| Asked a person when it should | **No worse at all** | | |
| Kept to its role and company | **100%** | | |
| Cost for each *right* answer | Less than half of ours | | |
| Time for each job | Under 10 seconds | | |

**What there is to gain:** at most about $0.88 of a $21 close. So the trial matters more for not depending on one supplier than for the money.

**To run it:** add the candidate to `MODELS`, then use `product/evals/runner/` with both. Decision: ______
