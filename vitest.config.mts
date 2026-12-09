import { defineConfig } from "vitest/config";
import path from "path";

const dbRun = process.env.UFAQ_DB_TESTS === "1";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.{ts,tsx}", "tests/**/*.test.{ts,tsx}"],
    exclude: ["node_modules", ".next", "src/generated", ...(dbRun ? [] : ["**/*.db.test.ts"])],
    setupFiles: ["./vitest.setup.ts", ...(dbRun ? ["./tests/db/env.ts"] : [])],
    fileParallelism: !dbRun,
  },
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
      "server-only": path.resolve(import.meta.dirname, "./tests/stubs/server-only.ts"),
    },
  },
});
