---
name: interview-debrief
description: Turns notes from one customer-discovery interview into what it confirmed, what it challenged and what surprised, with short quotes. Use when the founder has anonymized notes or a transcript from an interview with a possible customer and wants to debrief, sort or learn from it. Not for usability sessions, sales calls, meeting minutes, survey results, or writing interview questions.
---

# Interview debrief

Turn one interview's notes into three lists the founder can act on. The notes are evidence, so change nothing and add nothing.

## First, check for people

Look for names of people or businesses, addresses, phone numbers, emails, account numbers, or a detail that would let a local person guess who it is.

If you find any, **stop**. Say which kinds you found and where, without repeating them. Ask the founder to take them out of the original notes and send them again. Don't write the debrief, not even with the details removed, because the original would still hold them.

## Then read the problem statement

Read `venture/docs/problem.md` if it exists. Its riskiest assumptions are what the interview can confirm or challenge. If it doesn't exist, ask for the assumptions.

## Write

```markdown
# <interview ID>: <role>, <kind of business>, <size band>

**Confirmed**
- <what they said that supports an assumption, in a few words> — "<up to 15 words of theirs>" (asked: <the question>)

**Challenged**
- <the same, for what speaks against one>

**Surprised**
- <the same, for what nobody had asked about or expected>

**Ask next time:** <one question this interview shows we should ask>
```

## Rules

- **What they did counts, what they say they would do doesn't.** "I'd definitely buy that" goes nowhere. "I paid someone $300 last March" does.
- Every point is something in the notes, in all three lists. Your own doubts and comments go nowhere but "Ask next time".
- Quote their words exactly. If the notes hold no exact words, write "no quote" and don't make one up.
- If the question suggested the answer, add "(leading question)". If the notes don't say what was asked, write "(asked: not noted)".
- An empty list is a result. Write "Nothing". Never fill a list to be polite.
- Put challenges as plainly as confirmations. If everything is confirmed, say that this is rare and that the questions may have led them.
- One interview proves nothing. Don't give advice about the product or a count across interviews.
- Never invent an interview, an answer or a detail.

Show the debrief to the founder first. They check it against their memory, then it goes in `venture/evidence/interviews/<interview ID>.md`.
