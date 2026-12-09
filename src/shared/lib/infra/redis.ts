import Redis, { type RedisOptions } from "ioredis";
import { logger } from "@/shared/lib/infra/logger";

const globalForRedis = globalThis as unknown as { redis: Redis | null | undefined };

function createRedisClient(): Redis | null {
  if (!process.env.REDIS_URL) {
    // Hard requirement in production — see docs/architecture/redis.md.
    // Without it, presence is per-instance, queues run inline, and rate
    // limiting / caching fall back to in-process memory (lost on restart,
    // not shared across instances).
    if (process.env.NODE_ENV === "production") {
      logger.warn(
        "REDIS_URL is not set in production — running in degraded in-process mode (presence per-instance, queues inline, rate-limit/cache not shared)",
        { component: "redis" },
      );
    }
    return null;
  }

  try {
    const client = new Redis(process.env.REDIS_URL, {
      maxRetriesPerRequest: 3,
      lazyConnect: true,
    });
    // Prevent unhandled 'error' crashes, but surface the FIRST error so a Redis
    // outage isn't completely silent (subsequent errors are throttled).
    let loggedError = false;
    client.on("error", (err) => {
      if (!loggedError) {
        loggedError = true;
        logger.error("Redis connection error", {
          component: "redis",
          err: err instanceof Error ? err.message : String(err),
        });
      }
    });
    client.on("ready", () => {
      loggedError = false;
    });
    return client;
  } catch {
    return null;
  }
}

export const redis = globalForRedis.redis ?? createRedisClient();

if (process.env.NODE_ENV !== "production") {
  globalForRedis.redis = redis;
}

/**
 * BullMQ requires `maxRetriesPerRequest: null` on its connection (workers issue
 * blocking commands). The shared `redis` client above keeps a finite retry count
 * for cache/rate-limit/presence, so queues use these OWN connection options
 * instead — BullMQ instantiates a fresh connection per queue/worker from them.
 * `null` when REDIS_URL is unset (queues then fall back to in-process mode).
 */
export function createBullConnection(url = process.env.REDIS_URL): RedisOptions | null {
  if (!url) return null;
  const u = new URL(url);
  // ioredis reads the same /N from the URL for the shared client: queues and probeExportJob's lock read must agree
  const db = Number(u.pathname.slice(1));
  return {
    ...(u.pathname.length > 1 && Number.isInteger(db) ? { db } : {}),
    host: u.hostname,
    port: u.port ? Number(u.port) : 6379,
    username: u.username ? decodeURIComponent(u.username) : undefined,
    password: u.password ? decodeURIComponent(u.password) : undefined,
    maxRetriesPerRequest: null,
  };
}

export const bullConnection = createBullConnection();
