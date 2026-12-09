/**
 * `npm run index:rebuild` — after changing AI_PROVIDER (plan 1D decision 7): delete every chunk, set every published
 * translation PENDING and queue it. The worker (`npm run worker`) does the indexing. Without Redis the jobs would run
 * in this process and be cut off by the exit below; they stay PENDING and the worker's sweep picks them up.
 */
import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd(), process.env.NODE_ENV !== "production");

async function main() {
  const { validateEnv } = await import("@/shared/lib/env");
  validateEnv();
  const { rebuildIndex } = await import("@/features/search/worker");
  const count = await rebuildIndex();
  console.log(`queued ${count} published translations for the search index`);
  process.exit(0);
}

main().catch((err: unknown) => {
  console.error("index:rebuild failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
