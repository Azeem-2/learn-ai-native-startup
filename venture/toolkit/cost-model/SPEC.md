# The cost of one monthly close

`priceJob(job, prices)` returns what one job costs, line by line. `contribution(job, prices, pricePerResult)` returns the price less that cost (Contribution I).

- Money is in US dollars. Model cost is tokens in and out per item, times items, at the model's published price.
- A job's cost is the sum of its model lines, its runtime and its review.
- Review is minutes times the reviewer's hourly cost.
- Every assumption has a **source**: `measured`, `quoted` (an interviewee said it, with an interview ID) or `guessed`.
- A negative quantity, or a model with no price, is refused.
