# Service levels

Claude's draft. The founder's aims of 2026-12-14 are 99.9% a month, an ordinary answer in two seconds for 95 of 100, back within 4 hours, and at most 24 hours of work lost. **Nothing has been measured in production,** so the table alerts on easier numbers until 28 days of real use show what is possible.

| What the customer cares about | How we measure it | Suggested target | Alert when |
| --- | --- | --- | --- |
| A close never gets stuck without telling someone | `close_jobs` older than an hour whose run isn't running, waiting for people or finished | 100% each month | One is found |
| An approval takes effect soon after the click | Time from the approval to the `outcome` record in `door_records`, matched by request | 95% within 30 seconds | More than 5 in an hour take longer |
| A request gets an answer | Share of requests to `/mcp`, `/api/v1` and the pages that don't end in a server error, from Workers logs | 99.5% over 28 days | More than 2% fail over 15 minutes |

**Always alert, whatever the rate:** a log line with an `alert` field. There are two. `outcome_unknown` means we asked an outside system to do something and don't know whether it did. `wrong_account` means a connection answered for a different account from the one it was made for. A person looks at both.

Alert on what customers feel, not on CPU or the number of retries.

**Following one job:** each piece of work has one `correlationId`. It is in the Worker's log lines, `assignments`, `usage_rows`, `door_records` and `case_records`. Search the logs for it, then:

```sql
SELECT * FROM usage_rows WHERE correlation_id = '...';   -- with the company set, as in src/core/db.ts
SELECT kind, recorded_at, actor FROM door_records WHERE correlation_id = '...' ORDER BY recorded_at;
```

**Not built:** OpenTelemetry traces. Workers observability is on, which records a trace of each request. Joining AI Gateway's side to them, and creating the alerts, needs the deployed Worker.
