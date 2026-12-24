# Skills over MCP

**Built:** the server offers skills through the official extension, in two kinds.

| Kind | Who gets it | Where it comes from | Now |
| --- | --- | --- | --- |
| Shared | Every company | `src/skills/`, only if the expert admitted every rule it names, at that exact version | **None.** There are no admitted rules, so `npm run build:skills` ships nothing |
| A company's own | Members of that company | An owner writes it in settings | Works, kept in `company_skills` behind the wall |

A skill is advice to the host's model. It can't give anyone a right: the tools check that. A company's skill may hold its way of working, so only its members can read it, and it is deleted with the company.

**Not tested in a real app.** The extension is new, so some apps may ignore it. The tools' own descriptions must work without it.
