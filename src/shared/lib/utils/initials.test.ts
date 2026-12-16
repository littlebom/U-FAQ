import { describe, expect, it } from "vitest";
import { initialOf, initialsOf } from "./initials";

describe("initialsOf", () => {
  it("gives the first two consonants of a Thai first name", () => {
    expect(initialsOf("สมชาย ใจดี")).toBe("สม");
    expect(initialsOf("วรรณา ศรีสุข")).toBe("วร");
    expect(initialsOf("ปกรณ์ วงศ์ไทย")).toBe("ปก");
  });

  it("never leaves a Thai vowel or tone mark standing alone", () => {
    expect(initialsOf("เอกชัย")).toBe("อก");
    expect(initialsOf("น้ำ")).toBe("น");
  });

  it("gives the first letter of the first two words of another name, in capitals", () => {
    expect(initialsOf("E2E Admin")).toBe("EA");
    expect(initialsOf("dev admin extra")).toBe("DA");
  });

  it("gives the first two letters of a single word", () => {
    expect(initialsOf("admin")).toBe("AD");
    expect(initialsOf("é")).toBe("É");
  });

  it("skips words without a letter and answers ? for a name without any", () => {
    expect(initialsOf("-- x")).toBe("X");
    expect(initialsOf("   ")).toBe("?");
    expect(initialsOf("")).toBe("?");
  });
});

describe("initialOf", () => {
  it("gives the first letter of a name, in capitals; for Thai, its first consonant", () => {
    expect(initialOf("somchai jaidee", "x@example.com")).toBe("S");
    expect(initialOf("สมชาย ใจดี", "x@example.com")).toBe("ส");
    expect(initialOf("เอกชัย", "x@example.com")).toBe("อ");
  });

  it("falls back to the email's first letter when the name has none", () => {
    expect(initialOf("", "jane@example.com")).toBe("J");
    expect(initialOf("  -- ", "9lives@example.com")).toBe("9");
    expect(initialOf("", "")).toBe("?");
  });
});
