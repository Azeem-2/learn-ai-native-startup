import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

const object = (className: string) => ({ className, useSQLite: true });
export default defineConfig({
  plugins: [cloudflareTest({ main: "./test/main.ts", miniflare: { compatibilityDate: "2026-12-08", compatibilityFlags: ["nodejs_compat"], durableObjects: { PI: object("PiWorker"), SDK: object("SdkWorker") } } })],
  test: { include: ["test/**/*.test.ts"], testTimeout: 30_000, fileParallelism: false, onUnhandledError: (e) => (e as { message?: string }).message !== "the server died" },
});
