# From a report to a fix

> **Draft by Claude, not validated.** No customer, interview or measurement stands behind it. The founder changes it, decides and signs it.
> The times are the ones the product already uses to sort messages. Change both together. A staffed hour is one of the 8 in the week when someone answers: Monday to Friday 19:00 to 20:00, Saturday 10:00 to 13:00, Lahore time.

```mermaid
flowchart TD
  A[A report comes in] --> B{Could someone see<br>another company's data?<br>Or are the books wrong,<br>posted twice, or unknown?}
  B -->|Yes or not sure| S1[1: at once]
  B -->|No| C{Can a customer<br>not work?}
  C -->|Yes| S2[2: 2 staffed hours]
  C -->|No| E{Is it broken, but there<br>is another way?}
  E -->|Yes| S3[3: this week]
  E -->|No| S4[4: next planning]
```

| | First answer within | Who | Do first |
| --- | --- | --- | --- |
| **1** | 1 staffed hour. The founder is emailed at once, day or night | Founder, always | Switch off what is leaking or posting (`product/docs/runbook.md`). Then look for the cause |
| **2** | 2 staffed hours | On duty | Tell the customer, then fix |
| **3** | 4 staffed hours | On duty | Into this week's sprint |
| **4** | 2 weeks | Monday planning | Say yes, no or later. Never silence |

**For every 1 and 2:** write the test that would have caught it, before the fix. A model may raise the urgency. It never lowers it.
