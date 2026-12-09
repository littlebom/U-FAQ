import { beforeEach, describe, expect, it, vi } from "vitest";

// vi.mock is hoisted above the imports, so the mocks it uses must be created with vi.hoisted.
const { findMany, loggerError } = vi.hoisted(() => ({ findMany: vi.fn(), loggerError: vi.fn() }));
vi.mock("@/shared/lib/infra/prisma", () => ({ prisma: { setting: { findMany } } }));
vi.mock("@/shared/lib/infra/logger", () => ({ logger: { error: loggerError, info: vi.fn(), warn: vi.fn(), debug: vi.fn() } }));

import { getSettings, preparePolicy, readSettings } from "./settings.service";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("getSettings", () => {
  it("reads the rows", async () => {
    findMany.mockResolvedValue([{ key: "siteName", value: { th: "ศูนย์", en: "Center" } }]);
    expect((await getSettings()).siteName).toEqual({ th: "ศูนย์", en: "Center" });
  });

  it("answers the defaults and logs the error's name, never its message, when the read fails", async () => {
    findMany.mockRejectedValue(new Error("connect ECONNREFUSED db.internal:5432"));
    expect(await getSettings()).toEqual({ siteName: { th: "", en: "" }, contactEmail: null, privacyPolicy: { th: "", en: "" } });
    expect(loggerError).toHaveBeenCalledWith("settings could not be read: the defaults are used", { component: "settings", err: "Error" });
  });
});

describe("readSettings", () => {
  it("lets a failed read through, so the form never shows defaults in place of the saved values", async () => {
    findMany.mockRejectedValue(new Error("down"));
    await expect(readSettings()).rejects.toThrow("down");
  });
});

describe("preparePolicy", () => {
  const base = { siteName: { th: "", en: "" }, contactEmail: null };

  it("sanitizes the stored text again on the way out", () => {
    const settings = { ...base, privacyPolicy: { th: '<p>นโยบาย</p><img src=x onerror="alert(1)">', en: "" } };
    expect(preparePolicy(settings, "th")).toEqual({ html: "<p>นโยบาย</p>", contentLocale: "th" });
    expect(preparePolicy(settings, "en")).toEqual({ html: "<p>นโยบาย</p>", contentLocale: "th" });
  });

  it("answers null when no policy is published", () => {
    expect(preparePolicy({ ...base, privacyPolicy: { th: "", en: "" } }, "th")).toBeNull();
  });
});
