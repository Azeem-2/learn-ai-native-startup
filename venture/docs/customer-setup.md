# Set up Ledger Desk in your AI app

> **Draft by Claude, not validated.** No customer, interview or measurement stands behind it. The founder changes it, decides and signs it.
> Not walked through with a customer. Claude connected both apps to staging on 2026-12-14, for one person's own account, and wrote those menus down as they were. The address below is a placeholder until the product is live. Menus move, so follow the linked page if a name differs.

**You need:** a Ledger Desk account in your company, and your AI app's administrator.

## The administrator, once

| App | Do |
| --- | --- |
| **Claude, Team or Enterprise** ([how](https://claude.com/docs/connectors/custom/add-unlisted.md)) | Organization settings → Connectors → Add → a custom connector. Enter `https://ledger-desk.example/mcp`, keep what it detects, and press Add |
| **ChatGPT, for a workspace** ([how](https://help.openai.com/articles/12584461)) | Admin console → your workspace → Plugins → Add → Create MCP plugin. Enter the same address and choose OAuth. Then allow it for the people who need it |
| **Claude, one person's own account** | Plugins → Your plugins → Add → Add custom connector. Enter the address and a name, press Add, then Connect |
| **ChatGPT, one person's own account** | Plugins → Add → Add custom MCP server. Enter a name and the address, keep OAuth, accept the warning about custom servers, press Create as a plugin, then Continue |
| **Claude Code** | Install the plugin, or run `claude mcp add --transport http ledger-desk https://ledger-desk.example/mcp` |

## Each person, once

1. Open the app's connectors page and press **Connect** beside Ledger Desk.
2. Sign in with your Ledger Desk email, and choose your company.
3. Press **Connect**. The app can now read. If it should also record things, tick the box first.
4. Ask: **"How much did we spend in March?"** You should see a total, dates and the sources.

## Good to know

- **The app can never approve anything.** Approvals are for a person, and never for the one who asked.
- **One connection is one company.** For another, disconnect and connect again.
- **To stop:** remove it in the app. An owner can also remove a person in Ledger Desk, and that stops their app at once.
- **Updates arrive by themselves.** The plugin's commands update when you update the plugin.
- **Your company uses its own sign-in?** Sign in on our site first, then press Connect.

## If it breaks

| You see | Do |
| --- | --- |
| "This app was only allowed to read" | Connect again, and tick the box that lets it record |
| "This company has no active plan" | An owner opens Billing on our site |
| Anything else | Send us the reference number in the message |

| Walked through with | Date | Where it broke |
| --- | --- | --- |
| Claude (on staging, with made-up books) | 2026-12-14 | Choosing the company. Fixed, and done again the same day with no help |
| ChatGPT (on staging, with made-up books) | 2026-12-14 | The same |
| | | |
