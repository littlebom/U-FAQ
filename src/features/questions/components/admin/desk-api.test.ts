import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ApiCallError } from "@/shared/lib/http/admin-fetch";
import { UI_MESSAGES } from "@/shared/lib/i18n/messages";
import { answerToAdopt, approveBody, DESK_ERROR_KEYS, deskErrorKey } from "./desk-api";

const ROOT = join(import.meta.dirname, "../../../../..");

describe("deskErrorKey", () => {
  it.each([
    ["QUESTION_CONFLICT", 409, "desk.error.conflict"],
    ["ASSIGNEE_INVALID", 422, "desk.error.assignee"],
    ["ANSWER_REQUIRED", 422, "desk.error.answerRequired"],
    ["VALIDATION_ERROR", 422, "desk.error.validation"],
    ["FORBIDDEN", 403, "desk.error.forbidden"],
    ["UNAUTHORIZED", 401, "desk.error.forbidden"],
    ["NOT_FOUND", 404, "desk.error.notFound"],
    ["NETWORK", 0, "desk.error.network"],
    ["SOMETHING_ELSE", 500, "desk.error.generic"],
  ])("maps %s to %s", (code, status, key) => {
    expect(deskErrorKey(new ApiCallError(code, status))).toBe(key);
  });

  it("gives the generic message for an error that is not an API error", () => {
    expect(deskErrorKey(new Error("boom"))).toBe("desk.error.generic");
  });
});

/** The desk's files that show text: every literal key they use must be a message. */
const FILES = [
  "src/features/questions/components/admin/question-desk.tsx",
  "src/features/questions/components/admin/question-timeline.tsx",
  "src/app/admin/questions/page.tsx",
  "src/app/admin/questions/[id]/page.tsx",
];

/** `t("key")`, `translate(locale, "key")`, `setProblem("key")`, `act(…, "key")` and the quoted values of a key map. */
const KEY = /\b(?:t|translate\([^,]+,|setProblem|setDone)\s*\(?\s*"([a-z][\w.]+)"|["'`]((?:desk|qtrack)\.[\w.]+)["'`]/g;

describe("the desk pages of the question system", () => {
  it("use only message keys that exist", () => {
    const missing = FILES.flatMap((file) => {
      const text = readFileSync(join(ROOT, file), "utf8");
      return [...text.matchAll(KEY)].map((match) => match[1] ?? match[2]).filter((key) => !(key in UI_MESSAGES)).map((key) => `${file}: ${key}`);
    });
    expect(missing).toEqual([]);
  });

  it("have a message for every key of the error map, and the generic one", () => {
    for (const key of [...Object.values(DESK_ERROR_KEYS), "desk.error.generic"]) expect(UI_MESSAGES).toHaveProperty([key]);
  });

  it("have a message for every event, close reason and email status the page names", () => {
    const events = ["CREATED", "VERIFIED", "ASSIGNED", "SUBMITTED", "RETURNED", "ANSWERED", "CLOSED", "UNASSIGNED", "EMAIL_FAILED", "EMAIL_RESENT", "CONVERTED"];
    for (const type of events) expect(UI_MESSAGES).toHaveProperty([`desk.event.${type}`]);
    for (const reason of ["SPAM", "DUPLICATE", "OUT_OF_SCOPE", "OTHER"]) expect(UI_MESSAGES).toHaveProperty([`desk.close.reason.${reason}`]);
    for (const status of ["NONE", "PENDING", "SENT", "FAILED"]) expect(UI_MESSAGES).toHaveProperty([`desk.email.${status}`]);
  });
});

describe("answerToAdopt", () => {
  it("takes a new server answer when nothing was typed since the last one", () => {
    expect(answerToAdopt({ server: "<p>new</p>", adopted: "<p>old</p>", dirty: false, force: false })).toBe("<p>new</p>");
  });

  it("keeps what was typed when the person has changed the answer", () => {
    expect(answerToAdopt({ server: "<p>new</p>", adopted: "<p>old</p>", dirty: true, force: false })).toBeNull();
  });

  it("does nothing when the server still has the answer last taken", () => {
    expect(answerToAdopt({ server: "<p>old</p>", adopted: "<p>old</p>", dirty: false, force: false })).toBeNull();
  });

  it("takes the server answer after this person's own action, typed or not", () => {
    expect(answerToAdopt({ server: "<p>old</p>", adopted: "<p>old</p>", dirty: true, force: true })).toBe("<p>old</p>");
  });
});

describe("approveBody", () => {
  it("sends the answer only when the reviewer changed it", () => {
    expect(approveBody("<p>edited</p>", true)).toEqual({ answerHtml: "<p>edited</p>" });
    expect(approveBody("<p>stale</p>", false)).toEqual({});
  });
});

describe("the live regions of the question page", () => {
  it("stay in the accessibility tree while empty (no display:none)", () => {
    const text = readFileSync(join(ROOT, "src/features/questions/components/admin/question-desk.tsx"), "utf8");
    const regions = [...text.matchAll(/<p role="(?:alert|status)"[^>]*>/g)].map((match) => match[0]);
    expect(regions).toHaveLength(2);
    for (const region of regions) expect(region).not.toMatch(/\bhidden\b|empty:hidden/);
  });
});
