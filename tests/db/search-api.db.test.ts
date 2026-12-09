import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("better-auth/next-js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("better-auth/next-js")>()),
  nextCookies: () => ({ id: "next-cookies" }),
}));

import { GET } from "@/app/api/v1/public/search/route";
import { setAiProviderForTests } from "@/shared/lib/ai/provider";
import { prisma } from "@/shared/lib/infra/prisma";
import { resetContent } from "./content-helpers";
import { article, axisProvider, staffUser } from "./search-helpers";

const { provider } = axisProvider([/รหัสผ่าน/]);
/** A fresh address per run, so counts from an earlier run in the same minute do not interfere. */
const ip = () => `198.18.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
const get = (query: string, from: string) =>
  GET(new Request(`http://localhost:3000/api/v1/public/search?${query}`, { headers: { "x-forwarded-for": from } }));

beforeAll(() => setAiProviderForTests(provider));
beforeEach(resetContent);
afterAll(async () => {
  setAiProviderForTests(null);
  await prisma.$disconnect();
});

describe("GET /api/v1/public/search (spec §8)", () => {
  it("answers the search result without sign-in", async () => {
    await article(await staffUser(), { th: { title: "วิธีรีเซ็ตรหัสผ่าน", content: "<p>x</p>", status: "PUBLISHED" } });
    const res = await get(`q=${encodeURIComponent("รหัสผ่าน")}&locale=th`, ip());
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { query: string; hits: Array<{ title: string }> } };
    expect(body.data.query).toBe("รหัสผ่าน");
    expect(body.data.hits.map((hit) => hit.title)).toEqual(["วิธีรีเซ็ตรหัสผ่าน"]);
  });

  it("answers 422 QUERY_INVALID for a missing or one-letter query and 422 VALIDATION_ERROR for an unknown language", async () => {
    const from = ip();
    for (const query of ["locale=th", "q=%E0%B8%81"]) {
      const res = await get(query, from);
      expect(res.status).toBe(422);
      expect(((await res.json()) as { error: { code: string } }).error.code).toBe("QUERY_INVALID");
    }
    const res = await get("q=abc&locale=fr", from);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("VALIDATION_ERROR");
  });

  it("refuses the 31st search in a minute from one address with 429 and Retry-After, and not another address", async () => {
    const from = ip();
    for (let i = 0; i < 30; i++) expect((await get("q=abc", from)).status).toBe(200);
    const limited = await get("q=abc", from);
    expect(limited.status).toBe(429);
    expect(((await limited.json()) as { error: { code: string } }).error.code).toBe("RATE_LIMITED");
    expect(Number(limited.headers.get("retry-after"))).toBeGreaterThan(0);
    expect((await get("q=abc", ip())).status).toBe(200);
  });
});
