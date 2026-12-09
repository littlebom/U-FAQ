import { loadEnvConfig } from "@next/env";
import { defineConfig } from "prisma/config";

// Prisma 7 does not read .env by itself. @next/env never overrides a variable that is already set,
// so `DATABASE_URL=... prisma migrate deploy` (scripts/test-db.sh, Docker) keeps its own value.
loadEnvConfig(process.cwd());

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  // No URL at all is allowed: `prisma generate` (postinstall, Docker build) does not need one.
  datasource: {
    ...(process.env.DATABASE_URL ? { url: process.env.DATABASE_URL } : {}),
  },
});
