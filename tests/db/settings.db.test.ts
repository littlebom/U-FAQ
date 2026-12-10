import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("better-auth/next-js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("better-auth/next-js")>()),
  nextCookies: () => ({ id: "next-cookies" }),
}));

import { GET as getRoute, PUT as putRoute } from "@/app/api/v1/admin/settings/route";
import { getSettings, readSettings, saveSettings } from "@/features/settings/server";
import { prisma } from "@/shared/lib/infra/prisma";
import { apiRequest, resetContent, signedIn } from "./content-helpers";

const PATH = "/api/v1/admin/settings";
const EMPTY = { siteName: { th: "", en: "" }, contactEmail: null, privacyPolicy: { th: "", en: "" } };
const FORM = {
  siteName: { th: "ศูนย์ช่วยเหลือนิสิต", en: "Student Help" },
  contactEmail: "help@chula.ac.th",
  privacyPolicy: { th: "<p>นโยบายภาษาไทย</p>", en: "<p>English policy</p>" },
};

beforeEach(async () => {
  await resetContent();
  await prisma.setting.deleteMany();
});

afterAll(async () => {
  // Other db files read the settings (the sign-in email): leave none behind.
  await prisma.setting.deleteMany();
  await prisma.$disconnect();
});

describe("the settings service", () => {
  it("reads the defaults from an empty table", async () => {
    expect(await readSettings()).toEqual(EMPTY);
    expect(await getSettings()).toEqual(EMPTY);
  });

  it("saves the three keys and reads them back; a second save updates the same rows", async () => {
    expect(await saveSettings({ ...FORM })).toEqual(FORM);
    expect(await readSettings()).toEqual(FORM);

    await saveSettings({ ...FORM, contactEmail: "", siteName: { th: "", en: "" } });
    expect(await readSettings()).toEqual({ ...FORM, contactEmail: null, siteName: { th: "", en: "" } });
    expect((await prisma.setting.findMany({ orderBy: { key: "asc" } })).map((row) => row.key)).toEqual([
      "contactEmail",
      "privacyPolicy",
      "siteName",
    ]);
  });

  it("sanitizes the policy before it is stored, and stores a text with no words as nothing", async () => {
    const saved = await saveSettings({
      ...FORM,
      privacyPolicy: { th: '<p onclick="x()">ข้อความ</p><script>alert(1)</script><h2>หัวข้อ</h2>', en: "<p></p>" },
    });
    expect(saved.privacyPolicy).toEqual({ th: "<p>ข้อความ</p><h2>หัวข้อ</h2>", en: "" });
    const row = await prisma.setting.findUniqueOrThrow({ where: { key: "privacyPolicy" } });
    expect(row.value).toEqual({ th: "<p>ข้อความ</p><h2>หัวข้อ</h2>", en: "" });
  });

  it("refuses an English policy without a Thai one, and stores nothing", async () => {
    await expect(saveSettings({ ...FORM, privacyPolicy: { th: "<p> </p>", en: "<p>English only</p>" } })).rejects.toMatchObject({
      code: "POLICY_TH_REQUIRED",
      statusCode: 422,
    });
    expect(await prisma.setting.count()).toBe(0);
  });

  it("counts a stored value of the wrong shape as empty", async () => {
    await prisma.setting.create({ data: { key: "siteName", value: 42 } });
    await prisma.setting.create({ data: { key: "contactEmail", value: "not an email" } });
    expect(await readSettings()).toEqual(EMPTY);
  });
});

describe("/api/v1/admin/settings", () => {
  it("answers 401 without a session and 403 to STAFF, on both handlers", async () => {
    expect((await getRoute(apiRequest("GET", PATH))).status).toBe(401);
    expect((await putRoute(apiRequest("PUT", PATH, { body: FORM }))).status).toBe(401);

    const { cookie } = await signedIn("STAFF");
    expect((await getRoute(apiRequest("GET", PATH, { cookie }))).status).toBe(403);
    expect((await putRoute(apiRequest("PUT", PATH, { cookie, body: FORM }))).status).toBe(403);
    expect(await prisma.setting.count()).toBe(0);
  });

  it("lets an ADMIN read the defaults, save, and read the saved values", async () => {
    const { cookie } = await signedIn("ADMIN");
    expect(await (await getRoute(apiRequest("GET", PATH, { cookie }))).json()).toEqual({ success: true, data: EMPTY });

    const saved = await putRoute(apiRequest("PUT", PATH, { cookie, body: { ...FORM, contactEmail: " help@chula.ac.th " } }));
    expect(saved.status).toBe(200);
    expect(await saved.json()).toEqual({ success: true, data: FORM });
    expect(await (await getRoute(apiRequest("GET", PATH, { cookie }))).json()).toEqual({ success: true, data: FORM });
  });

  it("refuses another origin (403), a bad email and an unknown key (422), English without Thai (422) and a body that is not JSON (400)", async () => {
    const { cookie } = await signedIn("ADMIN");
    const put = (body: unknown) => putRoute(apiRequest("PUT", PATH, { cookie, body }));

    expect((await putRoute(apiRequest("PUT", PATH, { cookie, body: FORM, origin: "https://evil.example" }))).status).toBe(403);
    expect((await put({ ...FORM, contactEmail: "nope" })).status).toBe(422);
    expect((await put({ ...FORM, theme: "dark" })).status).toBe(422);
    const english = await put({ ...FORM, privacyPolicy: { th: "", en: "<p>English only</p>" } });
    expect(english.status).toBe(422);
    expect(await english.json()).toMatchObject({ success: false, error: { code: "POLICY_TH_REQUIRED" } });
    expect((await putRoute(apiRequest("PUT", PATH, { cookie, rawBody: "{nope" }))).status).toBe(400);
    expect(await prisma.setting.count()).toBe(0);
  });
});
