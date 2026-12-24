# The API and webhooks

> Draft by Claude from the code on 2026-12-13. Nothing is live yet, so addresses are placeholders. No customer has tried these pages.

**Make a key:** Settings → API keys. We show it once. Choose "Read" or "Read and record", and how many days it lasts. It belongs to one company. It can never approve.

```bash
curl "https://ledger-desk.example/api/v1/closes/2026-03" -H "Authorization: Bearer $LEDGER_DESK_KEY"
```

- The whole description, ready for your tools: `/openapi.json`.
- 120 requests a minute. After that you get `429`, with `Retry-After`.
- For anything that records, send an `Idempotency-Key` header of your own, 8 to 200 characters. Send the same key again after a timeout, and it happens once.

## Webhooks

Settings → Webhooks → an `https` address and the events you want. We show the signing secret once.

| Event | When |
| --- | --- |
| `close.ready` | Every bank line of a month has an entry, and a reviewer can sign it off |

Check each message the [Standard Webhooks](https://www.standardwebhooks.com/) way. It can arrive twice, so remember `webhook-id`. If you don't answer, we try again for a while. Nothing from your books is in the message: call the API to read them.
