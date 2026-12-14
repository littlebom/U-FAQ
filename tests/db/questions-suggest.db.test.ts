import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("better-auth/next-js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("better-auth/next-js")>()),
  nextCookies: () => ({ id: "next-cookies" }),
}));

import { GET } from "@/app/api/v1/public/questions/suggest/route";
import { saveQuestionSettings } from "@/features/settings/server";
import { setAiProviderForTests } from "@/shared/lib/ai/provider";
import { prisma } from "@/shared/lib/infra/prisma";
import { resetContent } from "./content-helpers";
import { article, axisProvider, staffUser } from "./search-helpers";

const { provider } = axisProvider([/รหัสผ่าน/]);
const embed = vi.spyOn(provider, "embed");
const ip = () => `198.18.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
const get = (query: string, from = ip()) =>
  GET(new Request(`http://localhost:3000/api/v1/public/questions/suggest?${query}`, { headers: { "x-forwarded-for": from } }));
const items = async (res: Response) => ((await res.json()) as { data: { items: Array<{ title: string; path: string }> } }).data.items;

beforeAll(() => setAiProviderForTests(provider));
beforeEach(async () => {
  await resetContent();
  await prisma.setting.deleteMany();
  await prisma.searchLog.deleteMany();
  await saveQuestionSettings({ questionMode: "OPEN", answerReview: false });
  embed.mockClear();
});
afterAll(async () => {
  setAiProviderForTests(null);
  await prisma.setting.deleteMany();
  await prisma.$disconnect();
});

describe("GET /api/v1/public/questions/suggest (spec 2 §6)", () => {
  it("answers published articles that share words with the title, without an embedding call or a search log", async () => {
    const author = await staffUser();
    await article(author, { th: { title: "วิธีรีเซ็ตรหัสผ่าน", content: "<p>ขั้นตอน</p>", status: "PUBLISHED" } });
    await article(author, { th: { title: "ร่างที่ยังไม่เผยแพร่ รหัสผ่าน", content: "<p>x</p>", status: "DRAFT" } });

    const res = await get(`q=${encodeURIComponent("รีเซ็ตรหัสผ่าน")}&locale=th`);

    expect(res.status).toBe(200);
    const found = await items(res);
    expect(found.map((item) => item.title)).toEqual(["วิธีรีเซ็ตรหัสผ่าน"]);
    expect(found[0].path).toMatch(/^\/th\/a\//);
    expect(embed).not.toHaveBeenCalled();
    expect(await prisma.searchLog.count()).toBe(0);
  });

  it("answers nothing for fewer than three characters, and nothing while questions are closed", async () => {
    await article(await staffUser(), { th: { title: "วิธีรีเซ็ตรหัสผ่าน", content: "<p>x</p>", status: "PUBLISHED" } });
    expect(await items(await get(`q=${encodeURIComponent("รห")}&locale=th`))).toEqual([]);
    await saveQuestionSettings({ questionMode: "CLOSED", answerReview: false });
    expect(await items(await get(`q=${encodeURIComponent("รีเซ็ตรหัสผ่าน")}&locale=th`))).toEqual([]);
  });

  it("answers at most five", async () => {
    const author = await staffUser();
    for (let n = 1; n <= 7; n += 1) {
      await article(author, { th: { title: `รีเซ็ตรหัสผ่าน แบบที่ ${n}`, content: "<p>x</p>", status: "PUBLISHED" } });
    }
    expect(await items(await get(`q=${encodeURIComponent("รีเซ็ตรหัสผ่าน")}&locale=th`))).toHaveLength(5);
  });

  it("answers 429 with Retry-After after 30 calls in a minute from one client", async () => {
    const from = ip();
    for (let n = 0; n < 30; n += 1) expect((await get("q=abc&locale=th", from)).status).toBe(200);
    const limited = await get("q=abc&locale=th", from);
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get("Retry-After"))).toBeGreaterThan(0);
  });

  it("answers 422 for an unknown language", async () => {
    expect((await get("q=abc&locale=fr")).status).toBe(422);
  });
});
