// The product's logic, in Node, against a real Postgres with every migration applied.
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    name: "node", include: ["test/{node,privacy,search,cross-tenant,edge-cases,accounting}/**/*.test.{ts,tsx}"], testTimeout: 30_000, globalSetup: ["test/support/database.ts"],
    fileParallelism: false, // one test database, with one session
  },
});
