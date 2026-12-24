// The whole Worker, in Cloudflare's own runtime, with scripted model answers and no key.
import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

const DATABASE = "postgres://postgres:postgres@127.0.0.1:54330/postgres";
// Made-up values. They protect nothing, and no test reads a real key.
const bindings = {
  ENVIRONMENT: "test", WORK_IN: process.env.WORK_IN ?? "object", BASE_URL: "http://localhost:8787", EMAIL_FROM: "hello@ledger.test", FOUNDER_EMAIL: "founder@ledger.test", AI_GATEWAY: "test", DATABASE_URL: DATABASE, AUTH_DATABASE_URL: DATABASE,
  BETTER_AUTH_SECRET: "a-test-secret-for-sign-in-0123456789", SIGNING_KEY: "a-test-signing-key-that-is-not-secret", SIGNING_KEY_PREVIOUS: "off", FILE_SCANNER_KEY: "off",
  WHATSAPP_APP_SECRET: "test-app-secret", WHATSAPP_ACCESS_TOKEN: "test-access-token", WHATSAPP_PHONE_NUMBER_ID: "100200300", WHATSAPP_VERIFY_TOKEN: "test-verify-token",
  STRIPE_SECRET_KEY: "sk_test_made_up", STRIPE_WEBHOOK_SECRET: "a-test-payment-webhook-secret", STRIPE_PRICE_ID: "price_test", OPS_KEY: "a-test-operator-key-of-32-characters-or-more", PRIVACY_FILTER: "off", OPENAI_DOMAIN_TOKEN: "made-up-domain-token",
};
export const WORKER = {
  main: "./test/workers/main.ts",
  miniflare: {
    compatibilityDate: "2026-12-08", compatibilityFlags: ["nodejs_compat"], bindings, r2Buckets: ["FILES"], queueProducers: { JOBS: "jobs" },
    durableObjects: { DESKS: { className: "Desk", useSQLite: true }, CONVERSATIONS: { className: "Conversation", useSQLite: true }, COORDINATORS: { className: "Coordinator", useSQLite: true }, DRAFTS: { className: "ReviewDraft", useSQLite: true }, FILTERS: { className: "PrivacyFilter", useSQLite: true } },
    workflows: { MONTHLY_CLOSE: { name: "monthly-close", className: "MonthlyClose" }, INGEST: { name: "ingest", className: "Ingest" }, DREAM: { name: "dream", className: "Dream" } },
    email: { send_email: [{ name: "EMAIL" }] },
  },
};
export default defineConfig({
  plugins: [cloudflareTest(WORKER)],
  test: { name: "workers", include: ["test/workers/**/*.test.ts"], testTimeout: 60_000, globalSetup: ["test/support/database.ts"], fileParallelism: false,
    onUnhandledError: (error) => (error as { message?: string }).message !== "the server died", // the crash one test causes on purpose
  },
});
