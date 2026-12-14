import { describe, expect, it, vi } from "vitest";
import { hitRateLimit, type RateLimitStore } from "./rate-limit";

function memoryStore() {
  const counts = new Map<string, number>();
  const expiries = new Map<string, number>();
  const store: RateLimitStore = {
    async incr(key) {
      const n = (counts.get(key) ?? 0) + 1;
      counts.set(key, n);
      return n;
    },
    async expire(key, seconds) {
      expiries.set(key, seconds);
      return 1;
    },
  };
  return { store, expiries };
}

const at15s = 135_000; // 15 s into the 60 s window number 2

describe("hitRateLimit", () => {
  it("allows `limit` hits in a window and refuses the next with the seconds left", async () => {
    const { store, expiries } = memoryStore();
    const hit = () => hitRateLimit({ key: "search:1.2.3.4", limit: 3, windowSec: 60, store, now: at15s });
    for (let i = 0; i < 3; i++) expect(await hit()).toEqual({ allowed: true });
    expect(await hit()).toEqual({ allowed: false, retryAfterSec: 45 });
    expect(expiries.get("rl:search:1.2.3.4:2")).toBe(61);
  });

  it("starts again in the next window and keeps keys apart", async () => {
    const { store } = memoryStore();
    const hit = (key: string, now: number) => hitRateLimit({ key, limit: 1, windowSec: 60, store, now });
    expect(await hit("a", at15s)).toEqual({ allowed: true });
    expect(await hit("a", at15s)).toMatchObject({ allowed: false });
    expect(await hit("b", at15s)).toEqual({ allowed: true });
    expect(await hit("a", 180_000)).toEqual({ allowed: true });
  });

  it("allows when there is no store, when it fails, and when it does not answer in time", async () => {
    expect(await hitRateLimit({ key: "k", limit: 0, windowSec: 60, store: null })).toEqual({ allowed: true });
    const failing: RateLimitStore = { incr: () => Promise.reject(new Error("down")), expire: async () => 1 };
    expect(await hitRateLimit({ key: "k", limit: 0, windowSec: 60, store: failing })).toEqual({ allowed: true });
    const silent: RateLimitStore = { incr: () => new Promise<number>(() => {}), expire: async () => 1 };
    expect(await hitRateLimit({ key: "k", limit: 0, windowSec: 60, store: silent })).toEqual({ allowed: true });
  });
});

describe("onUnavailable: deny", () => {
  it("refuses when there is no store", async () => {
    expect(await hitRateLimit({ key: "k", limit: 5, windowSec: 60, store: null, onUnavailable: "deny" })).toEqual({
      allowed: false,
      retryAfterSec: 30,
      unavailable: true,
    });
  });

  it("refuses when the store throws", async () => {
    const store = { incr: () => Promise.reject(new Error("down")), expire: () => Promise.resolve(1) };
    expect(await hitRateLimit({ key: "k", limit: 5, windowSec: 60, store, onUnavailable: "deny" })).toMatchObject({
      allowed: false,
      unavailable: true,
    });
  });

  it("still allows by default", async () => {
    expect(await hitRateLimit({ key: "k", limit: 5, windowSec: 60, store: null })).toEqual({ allowed: true });
  });
});

describe("the warning when the store is unavailable", () => {
  it("is kept apart per mode: a search warning never hides the refusal one", async () => {
    vi.resetModules();
    const { logger } = await import("@/shared/lib/infra/logger");
    const fresh = await import("./rate-limit");
    const warned = vi.spyOn(logger, "warn").mockImplementation(() => {});
    await fresh.hitRateLimit({ key: "k", limit: 5, windowSec: 60, store: null });
    await fresh.hitRateLimit({ key: "k", limit: 5, windowSec: 60, store: null, onUnavailable: "deny" });
    await fresh.hitRateLimit({ key: "k", limit: 5, windowSec: 60, store: null, onUnavailable: "deny" });
    expect(warned.mock.calls.map(([message]) => message)).toEqual(["rate limit not applied", "rate limit unavailable: request refused"]);
    warned.mockRestore();
  });
});
