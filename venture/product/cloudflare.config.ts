// One Worker for both faces. Staging and production are two Workers made from this file:
//   cf deploy --mode staging      cf deploy --mode production
// Nothing is created until the founder approves a deploy.
// `--mode desk` is for `cf dev` on this computer. It has no model, so it can't spend anything.
// PRIVACY_FILTER=on in the terminal adds the filter's container. Building it needs Docker. Without it, work that has
// to mask personal data stops and says so.
import { bindings, defineConfig, defineContainer, exports, triggers } from "cf/config";
import type { Job } from "./src/index.ts";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig(({ mode }) => {
  const where = mode === "production" ? "prod" : "staging";
  const name = `ledger-desk-${where}`, masks = process.env.PRIVACY_FILTER === "on", model = { AI: bindings.ai() };
  // The Privacy Filter (privacy-filter/). Only the Worker can reach it, and it can't reach the internet.
  const filter = defineContainer({ name: `${name}-privacy-filter`, image: { dockerfile: "./privacy-filter/Dockerfile" }, instanceType: "standard-2", maxInstances: 2 });
  return {
    containers: masks ? [filter] : [],
    worker: {
      name,
      entrypoint,
      compatibilityDate: "2026-12-08",
      compatibilityFlags: ["nodejs_compat"],
      placement: { region: "aws:us-east-2" }, // beside the database. One request makes many trips to it and only one to the person
      env: {
        ENVIRONMENT: bindings.text(where as string),
        BASE_URL: bindings.text((mode === "production" ? "https://ledger-desk.example" : mode === "staging" ? "https://ledger-desk-staging.translate-worker.workers.dev" : "http://localhost:8787") as string), // production waits for a domain
        WORK_IN: bindings.text((mode === "production" ? "worker" : "object") as string), // desk.ts: "object" for the free plan, "worker" for a paid one
        EMAIL_FROM: bindings.text("off" as string), // needs a domain set up for sending, such as "Ledger Desk <hello@your-domain>". While it is off, nothing is sent
        FOUNDER_EMAIL: bindings.text("off" as string), // who gets urgent messages and the weekly brief
        OPENAI_DOMAIN_TOKEN: bindings.text("off" as string), // what OpenAI's directory asks us to show, to prove the domain is ours. It isn't a secret
        AI_GATEWAY: bindings.text(name as string),
        DATABASE_URL: bindings.secret(), // logs in as a role that may only become app_worker or data_eraser
        AUTH_DATABASE_URL: bindings.secret(), // logs in as the sign-in role. Use the direct address, not the pooled one
        BETTER_AUTH_SECRET: bindings.secret(),
        SIGNING_KEY: bindings.secret(), SIGNING_KEY_PREVIOUS: bindings.secret(), // the second is "off", except while the key is being changed (runbook 9)
        // Set each of these to "off" until the WhatsApp number is ready.
        WHATSAPP_APP_SECRET: bindings.secret(), WHATSAPP_ACCESS_TOKEN: bindings.secret(), WHATSAPP_PHONE_NUMBER_ID: bindings.secret(), WHATSAPP_VERIFY_TOKEN: bindings.secret(),
        // A virus scanner for receipts. While the address is "off", no file is accepted, except in a sandbox company.
        FILE_SCANNER_URL: bindings.text("off" as string), FILE_SCANNER_KEY: bindings.secret(),
        // Set to "off" until payments, the operator key and the privacy filter are ready.
        STRIPE_SECRET_KEY: bindings.secret(), STRIPE_WEBHOOK_SECRET: bindings.secret(), STRIPE_PRICE_ID: bindings.secret(), OPS_KEY: bindings.secret(),
        PRIVACY_FILTER: bindings.text((masks ? "on" : "off") as string),
        ...(mode === "desk" ? ({} as typeof model) : model),
        EMAIL: bindings.sendEmail(),
        FILES: bindings.r2({ name: `${name}-files` }),
        JOBS: bindings.queue<Job>({ name: `${name}-jobs` }),
        MONTHLY_CLOSE: bindings.workflow({ name: `${name}-monthly-close`, worker: name, exportName: "MonthlyClose" }),
        INGEST: bindings.workflow({ name: `${name}-ingest`, worker: name, exportName: "Ingest" }),
        DREAM: bindings.workflow({ name: `${name}-dream`, worker: name, exportName: "Dream" }),
      },
      exports: {
        Desk: exports.durableObject({ storage: "sqlite" }), // keeps nothing
        Conversation: exports.durableObject({ storage: "sqlite" }),
        Coordinator: exports.durableObject({ storage: "sqlite" }),
        ReviewDraft: exports.durableObject({ storage: "sqlite" }),
        PrivacyFilter: exports.durableObject({ storage: "sqlite", ...(masks ? { container: filter } : {}) }),
        MonthlyClose: exports.workflow({ name: `${name}-monthly-close` }),
        Ingest: exports.workflow({ name: `${name}-ingest` }),
        Dream: exports.workflow({ name: `${name}-dream` }),
      },
      triggers: [
        triggers.queue({ name: `${name}-jobs`, maxBatchSize: 5, maxRetries: 8, deadLetterQueue: `${name}-dead` }),
        triggers.queue({ name: `${name}-dead`, maxBatchSize: 10 }), // only to raise an alert
        triggers.scheduled({ schedule: mode === "production" ? "* * * * *" : "*/15 * * * *" }), // every minute would keep staging's free database awake all month, and use up its hours
        triggers.scheduled({ schedule: "0 6 2 * *" }),
        triggers.scheduled({ schedule: "30 3 * * *" }),
        triggers.scheduled({ schedule: "0 5 * * 1" }),
      ],
      observability: { enabled: true },
    },
  };
});
