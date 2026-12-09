import { prisma } from "./prisma";
import { redis } from "./redis";

export type DependencyState = "up" | "down";

async function state(probe: () => Promise<unknown>): Promise<DependencyState> {
  try {
    await probe();
    return "up";
  } catch {
    return "down";
  }
}

/** Never throws: each dependency is probed on its own, so one being down still reports the other. */
export async function checkHealth(): Promise<{ db: DependencyState; redis: DependencyState }> {
  const [db, cache] = await Promise.all([
    state(() => prisma.$queryRaw`SELECT 1 AS ok`),
    state(async () => {
      if (!redis) throw new Error("REDIS_URL is not set");
      await redis.ping();
    }),
  ]);
  return { db, redis: cache };
}
