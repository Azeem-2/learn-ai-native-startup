import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [cloudflareTest({ config: true, miniflare: { bindings: { DATABASE_URL: "postgres://postgres:postgres@127.0.0.1:54329/postgres" } } })],
  test: { globalSetup: ["test/database.ts"], include: ["test/**/*.test.ts"] },
});
