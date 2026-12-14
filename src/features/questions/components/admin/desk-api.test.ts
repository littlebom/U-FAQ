import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ApiCallError } from "@/shared/lib/http/admin-fetch";
import { UI_MESSAGES } from "@/shared/lib/i18n/messages";
import { approveBody, convertHref, DESK_ERROR_KEYS, deskErrorKey, initialAnswer, loadLatest, saved, seenFor, seeServer, storedAnswer, typed } from "./desk-api";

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
  "src/features/questions/components/admin/desk-overview-card.tsx",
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

describe("the answer editor's state", () => {
  const v1 = "<p>v1</p>";
  const T1 = "2026-12-15T08:00:00.000Z";
  const T2 = "2026-12-15T08:05:00.000Z";
  const T3 = "2026-12-15T08:10:00.000Z";
  const start = () => initialAnswer(v1, T1);

  it("starts from the server's answer and its version", () => {
    expect(start()).toEqual({ answer: v1, lastSeenServer: v1, basedOn: T1, dirty: false, behind: false, revision: 0, sent: null });
  });

  it("save v2 while the page still shows v1: nothing is taken, the typed v2 stays, no remount", () => {
    const afterSave = saved(typed(start(), "<p>v2 </p>"), "<p>v2 </p>");
    expect(afterSave).toMatchObject({ answer: "<p>v2 </p>", lastSeenServer: v1, basedOn: T1, dirty: false, revision: 0 });
    expect(seeServer(afterSave, v1, T1, false)).toBe(afterSave);
  });

  it("then the refreshed v2' (sanitized, different) arrives and nothing was typed: it is taken, basedOn moves", () => {
    const afterSave = saved(typed(start(), "<p>v2 </p>"), "<p>v2 </p>");
    expect(seeServer(afterSave, "<p>v2</p>", T2, false)).toEqual({ answer: "<p>v2</p>", lastSeenServer: "<p>v2</p>", basedOn: T2, dirty: false, behind: false, revision: 1, sent: null });
  });

  it("a refreshed answer equal to what the editor shows is noted without a remount (the caret stays)", () => {
    const afterSave = saved(typed(start(), "<p>v2</p>"), "<p>v2</p>");
    expect(seeServer(afterSave, "<p>v2</p>", T2, false)).toEqual({ answer: "<p>v2</p>", lastSeenServer: "<p>v2</p>", basedOn: T2, dirty: false, behind: false, revision: 0, sent: null });
  });

  it("not dirty, the server changes: adopted, basedOn moves", () => {
    expect(seeServer(start(), "<p>theirs</p>", T2, false)).toEqual({ answer: "<p>theirs</p>", lastSeenServer: "<p>theirs</p>", basedOn: T2, dirty: false, behind: false, revision: 1, sent: null });
  });

  it("dirty, the server's answer changes: the typing stays, behind, basedOn does not move", () => {
    const next = seeServer(typed(start(), "<p>mine</p>"), "<p>theirs</p>", T2, false);
    expect(next).toEqual({ answer: "<p>mine</p>", lastSeenServer: "<p>theirs</p>", basedOn: T1, dirty: true, behind: true, revision: 0, sent: null });
    // a later change of the row that leaves the answer as it is does not clear it
    expect(seeServer(next, "<p>theirs</p>", T3, false)).toBe(next);
  });

  it("dirty, the row changes but not its answer: still based on the same answer, basedOn moves, no remount", () => {
    const typing = typed(start(), "<p>mine</p>");
    expect(seeServer(typing, v1, T2, false)).toEqual({ ...typing, basedOn: T2 });
  });

  it("does nothing while the server answer and version are unchanged", () => {
    const state = start();
    expect(seeServer(state, v1, T1, false)).toBe(state);
  });

  it("loadLatest throws the typing away for the server's latest answer", () => {
    const behind = seeServer(typed(start(), "<p>mine</p>"), "<p>theirs</p>", T2, false);
    expect(loadLatest(behind, "<p>theirs</p>", T2)).toEqual({ answer: "<p>theirs</p>", lastSeenServer: "<p>theirs</p>", basedOn: T2, dirty: false, behind: false, revision: 1, sent: null });
  });

  it("after this person's own action, takes the refreshed server answer even over typing", () => {
    expect(seeServer(typed(start(), "<p>mine</p>"), v1, T2, true)).toEqual({ answer: v1, lastSeenServer: v1, basedOn: T2, dirty: false, behind: false, revision: 1, sent: null });
  });

  it("typing more during one's own save: the saved answer coming back is this person's own, not someone else's", () => {
    // typed v2, saved v2, typed more before the save returned
    const during = typed(typed(start(), "<p>v2</p>"), "<p>v2 and more</p>");
    const afterSave = saved(during, "<p>v2</p>");
    expect(afterSave).toMatchObject({ answer: "<p>v2 and more</p>", dirty: true, sent: "<p>v2</p>", revision: 0 });
    // the refreshed question brings the saved v2: seen, basedOn moves, not behind, the typing stays, no remount
    expect(seeServer(afterSave, "<p>v2</p>", T2, false)).toEqual({
      answer: "<p>v2 and more</p>",
      lastSeenServer: "<p>v2</p>",
      basedOn: T2,
      dirty: true,
      behind: false,
      revision: 0,
      sent: null,
    });
  });

  it("the stored (sanitized) answer the save returns is what counts as this person's own", () => {
    const during = typed(typed(start(), '<p><a href="https://x.test" rel="nofollow">x</a></p>'), "<p>more</p>");
    const stored = '<p><a href="https://x.test" rel="noopener noreferrer" target="_blank">x</a></p>';
    const afterSave = saved(during, '<p><a href="https://x.test" rel="nofollow">x</a></p>', stored);
    expect(afterSave).toMatchObject({ dirty: true, sent: stored });
    expect(seeServer(afterSave, stored, T2, false)).toMatchObject({ lastSeenServer: stored, basedOn: T2, behind: false, dirty: true });
  });

  it("a save of exactly what the editor shows clears dirty; the sent text is kept until the server's answer is seen", () => {
    const afterSave = saved(typed(start(), "<p>v2</p>"), "<p>v2</p>");
    expect(afterSave).toMatchObject({ dirty: false, sent: "<p>v2</p>" });
  });

  it("while dirty after one's own save, an answer different from both the last seen and the sent one still sets behind", () => {
    const afterSave = saved(typed(typed(start(), "<p>v2</p>"), "<p>v2 and more</p>"), "<p>v2</p>");
    expect(seeServer(afterSave, "<p>theirs</p>", T2, false)).toEqual({
      answer: "<p>v2 and more</p>",
      lastSeenServer: "<p>theirs</p>",
      basedOn: T1,
      dirty: true,
      behind: true,
      revision: 0,
      sent: "<p>v2</p>",
    });
  });

  it("approve and return carry the version the typed answer is based on while dirty, the page's otherwise", () => {
    const behind = seeServer(typed(start(), "<p>mine</p>"), "<p>theirs</p>", T2, false);
    expect(seenFor(behind, T2)).toBe(T1);
    expect(seenFor(start(), T2)).toBe(T2);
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

describe("convertHref", () => {
  it("opens the new-article form filled from the question", () => {
    expect(convertHref("0b0f6f0e-0000-4000-8000-00000000dead")).toBe("/admin/articles/new?fromQuestion=0b0f6f0e-0000-4000-8000-00000000dead");
  });
});

describe("storedAnswer", () => {
  it("reads the stored answer a save returns, and nothing from any other result", () => {
    expect(storedAnswer({ answerHtml: "<p>a</p>" })).toBe("<p>a</p>");
    expect(storedAnswer({ status: "ANSWERED" })).toBeNull();
    expect(storedAnswer(undefined)).toBeNull();
    expect(storedAnswer(null)).toBeNull();
  });
});
