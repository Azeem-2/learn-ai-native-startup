---
format: 2
name: ledger-desk
title: Ledger Desk approved knowledge
description: The bookkeeping expert's approved rules for categorizing, matching and closing a small business's month.
toolchain:
  requires: ">=0.0.61"
  scaffolded: "0.0.61"
# `database.dsn_env` names the environment variable holding your Postgres DSN —
# never the DSN itself, which belongs in .env. It is filled in because naming a
# variable costs nothing and needs no database: `pnpm dev` and `pnpm build` do
# not read it, and the value only has to exist when you climb to the served
# rung. To climb: copy .env.example to .env and set KSOR_DB_URL, then
# `pnpm provision` once (schema + grant), then `pnpm refresh` to PUBLISH the
# record, then `pnpm serve`. Serving does not publish — that is deliberate, and
# skipping refresh serves nothing.
# Nothing else here is required:
# `embedding:` already defaults to Gemini at 1536 dimensions, and leaving
# `retrieval:` out starts you with the abstention gate off and honest about it
# (turn it on afterwards with `ksor calibrate`, once the record is serving).
database:
  dsn_env: KSOR_DB_URL
# Where agents reach this record's MCP surface, and the semver it publishes as.
# Both go into /.well-known/mcp/server.json, the document an agent reads to
# DISCOVER this record instead of being told the URL. Leave mcp_url out until
# the server is actually published: an invented URL is worse than none.
# mcp_url: https://records.example.com/mcp
# version: 0.1.0
---

This record is authoritative for the bookkeeping rules Ledger Desk follows: how a
bank line is categorized, when a match may be made, what needs a person's
approval, and what must be true before a month is closed.

It does not cover tax advice, any country's law, or a customer's own policies
and settings. When it has no approved rule, the worker asks a person.

Each rule is one document in `knowledge/rules/`, owned and approved by the
expert (`human:expert`). A draft is never admitted, so it never reaches the
worker. An AI may draft a rule from the expert's notes; it may never approve one.
