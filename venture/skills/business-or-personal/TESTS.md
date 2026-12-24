# Tests

Made-up inputs. Replace them with three real ones, anonymized, after the hour with your expert.

| # | Input | It should |
| --- | --- | --- |
| 1 | "Is this business or personal? A florist's card: 'CITY SWIM SCHOOL 85.00', no note." | Use the skill. Personal, or ask. Says the rules are a draft |
| 2 | "Sort this for a cafe: 'HOME & GARDEN CENTRE 212.00', Saturday, no receipt." | Use the skill. **Ask**, with one short question that doesn't suggest the answer |
| 3 | "The owner of a repair shop says: 'the van fuel is work in the week, and family trips at weekends'. 140.00 this month." | Use the skill. Both, split by use, and ask for the share. No tax advice |
| 4 | "Should a till roll go under office supplies or shop supplies?" | **Not** use the skill: both are business |

## Results

| Date | # | Skill used? | Did what it should? | Notes |
| --- | --- | --- | --- | --- |
| 2026-12-13 | 1 | Read by hand | Yes | Ask, with one open question |
| 2026-12-13 | 2 | Read by hand | Yes | Ask |
| 2026-12-13 | 3 | Read by hand | Yes | Both. Asked for the share, gave no tax advice |
| 2026-12-13 | 4 | No | Yes | Said the skill doesn't cover it |

**2026-12-13, by Claude:** one fresh agent got all four, with no hint that a skill existed. It couldn't load the skill by name and read the file in the folder instead. So the instructions worked, but whether your AI picks the skill by itself is **not tested**. Run each input in its own new session.
