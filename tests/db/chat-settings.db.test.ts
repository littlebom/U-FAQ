import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("better-auth/next-js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("better-auth/next-js")>()),
  nextCookies: () => ({ id: "next-cookies" }),
}));

import { GET as getRoute, PUT as putRoute } from "@/app/api/v1/admin/settings/chat/route";
import { getChatSettings, readChatSettings, readQuestionSettings, saveChatSettings, saveQuestionSettings } from "@/features/settings/server";
import { prisma } from "@/shared/lib/infra/prisma";
import { apiRequest, resetContent, signedIn } from "./content-helpers";

const PATH = "/api/v1/admin/settings/chat";
const OFF = { chatEnabled: false, chatDailyLimit: 2000 };
const ON = { chatEnabled: true, chatDailyLimit: 300 };

beforeEach(async () => {
  await resetContent();
  await prisma.setting.deleteMany();
});

afterAll(async () => {
  await prisma.setting.deleteMany();
  await prisma.$disconnect();
});

describe("the chat settings service", () => {
  it("reads the defaults from an empty table", async () => {
    expect(await readChatSettings()).toEqual(OFF);
    expect(await getChatSettings()).toEqual(OFF);
  });

  it("saves the two keys and reads them back; a second save updates the same rows", async () => {
    expect(await saveChatSettings(ON)).toEqual(ON);
    expect(await readChatSettings()).toEqual(ON);
    await saveChatSettings({ chatEnabled: false, chatDailyLimit: 50 });
    expect(await readChatSettings()).toEqual({ chatEnabled: false, chatDailyLimit: 50 });
    expect(await prisma.setting.count()).toBe(2);
  });

  it("leaves the question settings alone, and they leave it alone", async () => {
    await saveChatSettings(ON);
    await saveQuestionSettings({ questionMode: "OPEN", answerReview: true });
    expect(await readChatSettings()).toEqual(ON);
    expect(await readQuestionSettings()).toEqual({ questionMode: "OPEN", answerReview: true });
    expect(await prisma.setting.count()).toBe(4);
  });
});

describe("/api/v1/admin/settings/chat", () => {
  it("answers 401 without a session and 403 to everyone but an ADMIN", async () => {
    expect((await getRoute(apiRequest("GET", PATH))).status).toBe(401);
    expect((await putRoute(apiRequest("PUT", PATH, { body: ON }))).status).toBe(401);
    for (const role of ["USER", "STAFF", "SUPERVISOR"] as const) {
      const { cookie } = await signedIn(role);
      expect((await getRoute(apiRequest("GET", PATH, { cookie }))).status, role).toBe(403);
      expect((await putRoute(apiRequest("PUT", PATH, { cookie, body: ON }))).status, role).toBe(403);
    }
    expect(await prisma.setting.count()).toBe(0);
  });

  it("lets an ADMIN read and save", async () => {
    const { cookie } = await signedIn("ADMIN");
    expect(await (await getRoute(apiRequest("GET", PATH, { cookie }))).json()).toMatchObject({ success: true, data: OFF });
    const saved = await putRoute(apiRequest("PUT", PATH, { cookie, body: ON }));
    expect(saved.status).toBe(200);
    expect(await saved.json()).toMatchObject({ success: true, data: ON });
    expect(await readChatSettings()).toEqual(ON);
  });

  it("refuses a wrong body (422) and another origin (403), and stores nothing", async () => {
    const { cookie } = await signedIn("ADMIN");
    expect((await putRoute(apiRequest("PUT", PATH, { cookie, body: { chatEnabled: true, chatDailyLimit: 0 } }))).status).toBe(422);
    expect((await putRoute(apiRequest("PUT", PATH, { cookie, body: ON, origin: "https://evil.example" }))).status).toBe(403);
    expect(await prisma.setting.count()).toBe(0);
  });
});
