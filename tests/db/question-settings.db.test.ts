import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("better-auth/next-js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("better-auth/next-js")>()),
  nextCookies: () => ({ id: "next-cookies" }),
}));

import { GET as getRoute, PUT as putRoute } from "@/app/api/v1/admin/settings/questions/route";
import { getQuestionSettings, readQuestionSettings, readSettings, saveQuestionSettings, saveSettings } from "@/features/settings/server";
import { prisma } from "@/shared/lib/infra/prisma";
import { apiRequest, resetContent, signedIn } from "./content-helpers";

const PATH = "/api/v1/admin/settings/questions";
const CLOSED = { questionMode: "CLOSED", answerReview: false };
const OPEN_REVIEWED = { questionMode: "OPEN", answerReview: true };

beforeEach(async () => {
  await resetContent();
  await prisma.setting.deleteMany();
});

afterAll(async () => {
  await prisma.setting.deleteMany();
  await prisma.$disconnect();
});

describe("the question settings service", () => {
  it("reads the defaults from an empty table", async () => {
    expect(await readQuestionSettings()).toEqual(CLOSED);
    expect(await getQuestionSettings()).toEqual(CLOSED);
  });

  it("saves the two keys and reads them back; a second save updates the same rows", async () => {
    expect(await saveQuestionSettings({ questionMode: "OPEN", answerReview: true })).toEqual(OPEN_REVIEWED);
    expect(await readQuestionSettings()).toEqual(OPEN_REVIEWED);
    await saveQuestionSettings({ questionMode: "LOGIN", answerReview: false });
    expect(await readQuestionSettings()).toEqual({ questionMode: "LOGIN", answerReview: false });
    expect(await prisma.setting.count()).toBe(2);
  });

  it("leaves the site settings alone, and the site settings leave it alone", async () => {
    await saveQuestionSettings({ questionMode: "OPEN", answerReview: true });
    await saveSettings({ siteName: { th: "ศูนย์ช่วยเหลือ", en: "" }, contactEmail: "", privacyPolicy: { th: "", en: "" } });
    expect(await readQuestionSettings()).toEqual(OPEN_REVIEWED);
    expect((await readSettings()).siteName.th).toBe("ศูนย์ช่วยเหลือ");
    expect(await prisma.setting.count()).toBe(5);
  });
});

describe("/api/v1/admin/settings/questions", () => {
  it("answers 401 without a session and 403 to everyone but an ADMIN", async () => {
    expect((await getRoute(apiRequest("GET", PATH))).status).toBe(401);
    expect((await putRoute(apiRequest("PUT", PATH, { body: OPEN_REVIEWED }))).status).toBe(401);
    for (const role of ["USER", "STAFF", "SUPERVISOR"] as const) {
      const { cookie } = await signedIn(role);
      expect((await getRoute(apiRequest("GET", PATH, { cookie }))).status, role).toBe(403);
      expect((await putRoute(apiRequest("PUT", PATH, { cookie, body: OPEN_REVIEWED }))).status, role).toBe(403);
    }
    expect(await prisma.setting.count()).toBe(0);
  });

  it("lets an ADMIN read and save", async () => {
    const { cookie } = await signedIn("ADMIN");
    expect(await (await getRoute(apiRequest("GET", PATH, { cookie }))).json()).toMatchObject({ success: true, data: CLOSED });
    const saved = await putRoute(apiRequest("PUT", PATH, { cookie, body: OPEN_REVIEWED }));
    expect(saved.status).toBe(200);
    expect(await saved.json()).toMatchObject({ success: true, data: OPEN_REVIEWED });
    expect(await readQuestionSettings()).toEqual(OPEN_REVIEWED);
  });

  it("refuses a wrong body (422) and another origin (403), and stores nothing", async () => {
    const { cookie } = await signedIn("ADMIN");
    expect((await putRoute(apiRequest("PUT", PATH, { cookie, body: { questionMode: "ANYONE", answerReview: true } }))).status).toBe(422);
    expect((await putRoute(apiRequest("PUT", PATH, { cookie, body: OPEN_REVIEWED, origin: "https://evil.example" }))).status).toBe(403);
    expect(await prisma.setting.count()).toBe(0);
  });
});
