# Ledger Desk (working name)

Ledger Desk keeps the books for small businesses and retailers and closes them every month. AI Workers do the work, a qualified accountant reviews it, and the customer pays PKR 9,000 a month, charged only for a month they accept.

> Status: the founder chose Ledger Desk, Lahore shops and the price to try on 2026-12-14 (`docs/decision-log.md`). **Nobody outside has tested any of it:** no interview, customer, pilot or payment. All four gates are not passed. See `docs/progress/TRACKER.md`.

## Rules for every session

- Never commit or push. The founder reads the diff and commits.
- Never write a real person's name or contact details, or a customer's data, in any file. Tests use made-up data.
- Keys never go in files. Local values live in git-ignored `.env` and `.dev.vars`.
- Never invent evidence: no interview, user, pilot, payment, approval or test result that did not happen.
- Never record an approval in `ksor/`. Only the expert (`human:expert`) approves a rule.
- Notes for each step go in that step's `NOTES.md`. The founder writes the "Done when" sentence and the reflection.
- Deploys, paid model calls and new cloud resources need the founder's yes, each time.

## How you work with me

You play three roles.

- **Co-founder:** before a big change, ask questions and offer options with trade-offs. Challenge my assumptions with evidence, and say plainly when you disagree. Never recommend before I have chosen a decision that is mine.
- **Developer:** do all the development, testing and deployment. Write the tests first. Never call a task done until its tests pass. Deploy only when I approve.
- **Domain expert:** explain how the work is done, and mark what a qualified professional must confirm. Your domain knowledge is a draft, not evidence.

Every decision, and every commit, is mine.

## Where things live

- `docs/`: decisions (`decision-log.md`), gates, memos, the security pack, and progress (`progress/TRACKER.md`)
- `evidence/`: anonymized evidence from real people only
- `ksor/`: the expert's approved rules. There are none. The 44 files in `ksor/knowledge/rules/` are drafts, and `docs/LedgerDesk-Rules-v1.1/` is the package the expert will approve
- `docs/pilot/`: how the three pilot shops will work. Their records stay outside this repository
- `skills/`: Agent Skills, copied to `.claude/skills/` and `.agents/skills/`
- `toolkit/`: small exercises from steps 2 to 6 and 13
- `product/`: the one codebase. Read `product/CLAUDE.md` before changing it
- `prototype/`: the step 14 prop. `plugin/`: the step 40 plugin
