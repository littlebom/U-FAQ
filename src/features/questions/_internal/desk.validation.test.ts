import { describe, expect, it } from "vitest";
import { approveInput, assignInput, closeInput, deskListQuery, draftInput, returnInput, submitInput } from "./desk.validation";

const ID = "0b0f6f0e-0000-4000-8000-000000000001";

describe("desk inputs", () => {
  it("reads the list query with defaults, and a number search with or without #", () => {
    expect(deskListQuery.parse({})).toEqual({ page: 1, unverified: false });
    expect(deskListQuery.parse({ tab: "review", q: " #12 ", page: "3", unverified: "1" })).toEqual({ tab: "review", q: "#12", page: 3, unverified: true });
    expect(deskListQuery.safeParse({ tab: "nope" }).success).toBe(false);
    expect(deskListQuery.safeParse({ page: "0" }).success).toBe(false);
  });

  it("takes an assignee as a uuid", () => {
    expect(assignInput.parse({ assigneeId: ID })).toEqual({ assigneeId: ID });
    expect(assignInput.safeParse({ assigneeId: "me" }).success).toBe(false);
  });

  it("takes an answer of up to 100,000 characters; a draft may be empty, approval may leave the answer out", () => {
    expect(draftInput.parse({ answerHtml: "" })).toEqual({ answerHtml: "" });
    expect(submitInput.parse({ answerHtml: "<p>a</p>" })).toEqual({ answerHtml: "<p>a</p>" });
    expect(submitInput.safeParse({ answerHtml: "x".repeat(100_001) }).success).toBe(false);
    expect(approveInput.parse({})).toEqual({});
    expect(approveInput.parse({ answerHtml: "<p>b</p>" })).toEqual({ answerHtml: "<p>b</p>" });
  });

  it("requires a note of 1 to 1,000 characters to return an answer", () => {
    expect(returnInput.parse({ note: " แก้ย่อหน้าแรก " })).toEqual({ note: "แก้ย่อหน้าแรก" });
    expect(returnInput.safeParse({ note: "  " }).success).toBe(false);
    expect(returnInput.safeParse({ note: "x".repeat(1001) }).success).toBe(false);
  });

  it("reads a close: a reason, an optional note, and whether to tell the asker", () => {
    expect(closeInput.parse({ reason: "SPAM", notify: false })).toEqual({ reason: "SPAM", notify: false });
    expect(closeInput.parse({ reason: "OTHER", note: " ติดต่อคณะ ", notify: true })).toEqual({ reason: "OTHER", note: "ติดต่อคณะ", notify: true });
    expect(closeInput.safeParse({ reason: "BORED", notify: true }).success).toBe(false);
    expect(closeInput.safeParse({ reason: "OTHER" }).success).toBe(false);
  });
});
