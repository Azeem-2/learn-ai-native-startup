import { bindings, defineConfig, exports } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "ledger-desk-toolkit",
    entrypoint,
    compatibilityDate: "2026-12-08",
    compatibilityFlags: ["nodejs_compat"],
    env: { DATABASE_URL: bindings.secret() },
    exports: { Counter: exports.durableObject({ storage: "sqlite" }) },
  },
});
