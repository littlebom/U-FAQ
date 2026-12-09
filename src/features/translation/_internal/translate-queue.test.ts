import { describe, expect, it, vi } from "vitest";

// The job itself needs the database; this file tests only what the queue does without Redis.
vi.mock("./draft-job", () => ({ runDraftJob: vi.fn() }));

import { AiAnswerError } from "@/shared/lib/ai/errors";
import { draftJobId, draftJobStatus, enqueueDraftJob, safeMessage } from "./translate-queue";

const ARTICLE = "8a6f0c0e-1b7d-4a53-9a59-3d1f8d8f1c11";

describe("the translate-draft queue without Redis (spec §10)", () => {
  it("refuses a request and a status read with 503 QUEUE_UNAVAILABLE, so the person is told to try again", async () => {
    await expect(enqueueDraftJob({ articleId: ARTICLE, enVersion: null })).rejects.toMatchObject({ code: "QUEUE_UNAVAILABLE", statusCode: 503 });
    await expect(draftJobStatus(ARTICLE)).rejects.toMatchObject({ code: "QUEUE_UNAVAILABLE", statusCode: 503 });
  });

  it("names one job per article", () => {
    expect(draftJobId(ARTICLE)).toBe(`translate-${ARTICLE}`);
  });
});

describe("safeMessage (plan 1E decision 13)", () => {
  it("keeps the message of this plan's own errors and only the name of any other", () => {
    const own = Object.assign(new Error("the model's answer for segment 2 of 3 was not usable after 2 tries"), { name: "TranslationError" });
    expect(safeMessage(own)).toBe("the model's answer for segment 2 of 3 was not usable after 2 tries");
    expect(safeMessage(Object.assign(new Error("x"), { name: "StaleSourceError" }))).toBe("x");
    expect(safeMessage(new AiAnswerError("the model stopped early: MAX_TOKENS"))).toBe("the model stopped early: MAX_TOKENS");

    expect(safeMessage(new Error("quota exceeded while translating: วิธีรีเซ็ตรหัสผ่าน"))).toBe("Error");
    expect(safeMessage(Object.assign(new Error("secret"), { name: "ApiError", status: 429 }))).toBe("ApiError (status 429)");
    expect(safeMessage(Object.assign(new Error("secret"), { name: "PrismaClientKnownRequestError", code: "P2002" }))).toBe("PrismaClientKnownRequestError (code P2002)");
    expect(safeMessage("a string")).toBe("unknown error");
  });
});
