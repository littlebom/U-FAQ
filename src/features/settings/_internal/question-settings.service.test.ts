import { beforeEach, describe, expect, it, vi } from "vitest";

// vi.mock is hoisted above the imports, so the mocks it uses must be created with vi.hoisted.
const { findMany, loggerError } = vi.hoisted(() => ({ findMany: vi.fn(), loggerError: vi.fn() }));
vi.mock("@/shared/lib/infra/prisma", () => ({ prisma: { setting: { findMany } } }));
vi.mock("@/shared/lib/infra/logger", () => ({ logger: { error: loggerError, info: vi.fn(), warn: vi.fn(), debug: vi.fn() } }));

import { getQuestionSettings, readQuestionSettings } from "./question-settings.service";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("readQuestionSettings", () => {
  it("lets a failed read through, so the card never shows defaults in place of the saved values", async () => {
    findMany.mockRejectedValue(new Error("down"));
    await expect(readQuestionSettings()).rejects.toThrow("down");
  });
});

describe("getQuestionSettings", () => {
  it("counts questions as closed when the settings cannot be read, and logs the error's name only", async () => {
    findMany.mockRejectedValue(new Error("connect ECONNREFUSED db.internal:5432"));
    await expect(getQuestionSettings()).resolves.toEqual({ questionMode: "CLOSED", answerReview: false });
    expect(loggerError).toHaveBeenCalledWith("question settings could not be read: questions count as closed", {
      component: "settings",
      err: "Error",
    });
  });
});
