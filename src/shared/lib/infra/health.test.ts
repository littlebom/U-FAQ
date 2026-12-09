import { beforeEach, describe, expect, it, vi } from "vitest";

// vi.mock is hoisted above the imports, so the mocks it uses must be created with vi.hoisted.
const { queryRaw, ping } = vi.hoisted(() => ({ queryRaw: vi.fn(), ping: vi.fn() }));
vi.mock("./prisma", () => ({ prisma: { $queryRaw: queryRaw } }));
vi.mock("./redis", () => ({ redis: { ping } }));

import { checkHealth } from "./health";

beforeEach(() => {
  vi.clearAllMocks();
  queryRaw.mockResolvedValue([{ ok: 1 }]);
  ping.mockResolvedValue("PONG");
});

describe("checkHealth", () => {
  it("reports both dependencies up", async () => {
    expect(await checkHealth()).toEqual({ db: "up", redis: "up" });
  });

  it("reports the database down without throwing", async () => {
    queryRaw.mockRejectedValue(new Error("connection refused"));
    expect(await checkHealth()).toEqual({ db: "down", redis: "up" });
  });

  it("reports Redis down without throwing", async () => {
    ping.mockRejectedValue(new Error("connection refused"));
    expect(await checkHealth()).toEqual({ db: "up", redis: "down" });
  });
});
