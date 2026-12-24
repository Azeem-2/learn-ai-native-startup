# Companies that process customer data for us

As the code is today. **Nothing is in use yet.** Before the first customer, read each company's current terms yourself, and fill in the last two columns with the date.

| Company | What for | What it sees | On now? | Where the data is | Terms read on |
| --- | --- | --- | --- | --- | --- |
| Cloudflare | Runs the product, files, queues, email, AI Gateway, search embeddings (Workers AI) | Everything that passes through, and stored files | When deployed | Runs in Ohio, USA. Files: to check | |
| Neon | Database | Everything in it | When deployed | Ohio, USA | |
| Anthropic, through AI Gateway | Claude models: Haiku 5.5 for conversations, Sonnet 5.5 as its stand-in and for receipts | What a task needs. Emails, phones, cards and account numbers are hidden first. Receipt photos aren't | When a model is used | | |
| Meta (WhatsApp Cloud API) | Messages | Numbers and messages | Off until set up | | |
| Stripe | Test payments only. **No real customer's data goes there** | Made-up companies | In tests | | |
| A payment company for Pakistan | Payments | Company ID, accepted closes, and card details we never see | Not chosen | | |
| A bank-feed provider | Bank lines | The accounts an owner connects | Not chosen | | |

Claude or ChatGPT, when a customer connects their own account, works for the customer and not for us. Their agreement with that company applies.

Start from each company's own pages: [Cloudflare](https://www.cloudflare.com/cloudflare-customer-dpa/), [Neon](https://neon.com/dpa), [Anthropic](https://trust.anthropic.com/), [Meta](https://www.whatsapp.com/legal/business-data-processing-terms), [Stripe](https://stripe.com/legal/dpa).

**When a release sends data somewhere new,** this list changes first, and customers are told before it starts.
