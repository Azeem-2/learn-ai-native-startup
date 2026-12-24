# Ledger Desk plugin

It adds the Ledger Desk connector and two commands to Claude. It holds no paid work and no customer data. Everything it does goes through the connector, where the server checks who you are, what you may do and whether your company has a plan.

**Before you can release it:** put the real address in `.mcp.json` (it now says `ledger-desk.example`, which goes nowhere), and walk through `venture/docs/customer-setup.md`.

**Try it on your own computer**

```
claude --plugin-dir venture/plugin
```

Then run `/mcp` to sign in, and type `/ledger-desk:close-status 2026-03`.

**Check it:** `claude plugin validate venture/plugin`
