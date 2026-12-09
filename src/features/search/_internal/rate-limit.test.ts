import { beforeEach, describe, expect, it, vi } from "vitest";

const { hitRateLimit } = vi.hoisted(() => ({ hitRateLimit: vi.fn(async () => ({ allowed: true as const })) }));
vi.mock("@/shared/lib/infra/rate-limit", () => ({ hitRateLimit }));

import { checkSearchRateLimit } from "./rate-limit";

beforeEach(() => hitRateLimit.mockClear());

describe("checkSearchRateLimit", () => {
  it("counts an address against its own key, 30 a minute", async () => {
    expect(await checkSearchRateLimit("203.0.113.7")).toEqual({ allowed: true });
    expect(hitRateLimit).toHaveBeenCalledWith({ key: "search:203.0.113.7", limit: 30, windowSec: 60 });
  });

  it("counts every request without a trustworthy address against one shared key", async () => {
    await checkSearchRateLimit(null);
    expect(hitRateLimit).toHaveBeenCalledWith({ key: "search:no-trusted-ip", limit: 30, windowSec: 60 });
  });
});
