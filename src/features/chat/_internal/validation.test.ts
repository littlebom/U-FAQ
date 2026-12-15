import { describe, expect, it } from "vitest";
import { feedbackInput, messageInput, pageInput } from "./validation";

const ID = "0b0f6f0e-0000-4000-8000-000000000001";

describe("chat API bodies (spec 3 §3, §11)", () => {
  it("accepts a first message and a message in a conversation, trimmed", () => {
    expect(messageInput.parse({ locale: "th", message: "  ลงทะเบียนเรียนอย่างไร \n" })).toEqual({ locale: "th", message: "ลงทะเบียนเรียนอย่างไร" });
    expect(messageInput.parse({ conversationId: ID, locale: "en", message: "How do I register?" })).toEqual({ conversationId: ID, locale: "en", message: "How do I register?" });
  });

  it("counts 500 code points, not UTF-16 units", () => {
    expect(messageInput.safeParse({ locale: "th", message: "😀".repeat(500) }).success).toBe(true);
    expect(messageInput.safeParse({ locale: "th", message: "ก".repeat(501) }).success).toBe(false);
  });

  it("refuses an empty message, an unknown language, a bad id and an extra key", () => {
    for (const body of [
      { locale: "th", message: "   " },
      { locale: "th" },
      { locale: "fr", message: "ก" },
      { message: "ก" },
      { conversationId: "abc", locale: "th", message: "ก" },
      { locale: "th", message: "ก", userId: ID },
      { locale: "th", message: 5 },
    ]) {
      expect(messageInput.safeParse(body).success, JSON.stringify(body)).toBe(false);
    }
  });

  it("refuses a control character other than line feed, carriage return and tab", () => {
    for (const message of ["ก\u0000ข", "ก\u0007ข", "ก\u007fข"]) expect(messageInput.safeParse({ locale: "th", message }).success, JSON.stringify(message)).toBe(false);
    expect(messageInput.parse({ locale: "th", message: "บรรทัดแรก\nบรรทัดสอง\tแท็บ" }).message).toBe("บรรทัดแรก\nบรรทัดสอง\tแท็บ");
    expect(messageInput.safeParse({ locale: "th", message: "ก\r\nข" }).success).toBe(true);
  });

  it("refuses a message with no visible character, and keeps an invisible one between visible ones", () => {
    for (const message of ["\u200b\u200b", "\ufeff ", "\u2060\u200e"]) expect(messageInput.safeParse({ locale: "th", message }).success, JSON.stringify(message)).toBe(false);
    expect(messageInput.parse({ locale: "th", message: "ก\u200bข" }).message).toBe("ก\u200bข");
  });

  it("accepts UP, DOWN and null as feedback and nothing else", () => {
    expect(feedbackInput.parse({ feedback: "UP" })).toEqual({ feedback: "UP" });
    expect(feedbackInput.parse({ feedback: null })).toEqual({ feedback: null });
    for (const body of [{}, { feedback: "up" }, { feedback: true }, { feedback: "UP", note: "x" }]) expect(feedbackInput.safeParse(body).success, JSON.stringify(body)).toBe(false);
  });

  it("reads the page of a list: 1 when missing, a whole number from 1", () => {
    expect(pageInput.parse(undefined)).toBe(1);
    expect(pageInput.parse(null)).toBe(1);
    expect(pageInput.parse("3")).toBe(3);
    for (const raw of ["0", "-1", "1.5", "abc", ""]) expect(pageInput.safeParse(raw).success, raw).toBe(false);
  });
});
