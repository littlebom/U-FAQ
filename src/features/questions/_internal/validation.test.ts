import { describe, expect, it } from "vitest";
import { askInput } from "./validation";

const base = { title: "ขอใบรับรองได้ที่ไหน", body: "ต้องใช้เอกสารอะไรบ้างครับ", locale: "th" };

describe("askInput", () => {
  it("accepts a signed-in question without a name or an email, and ignores them when sent", () => {
    const parsed = askInput(false).parse({ ...base, name: "x", email: "a@example.com" });
    expect(parsed).toEqual({ title: base.title, body: base.body, locale: "th" });
  });

  it("requires a name and an email from an anonymous sender, and lowers the email", () => {
    expect(askInput(true).safeParse(base).success).toBe(false);
    expect(askInput(true).parse({ ...base, name: " สมชาย ", email: " Somchai@Example.com " })).toMatchObject({
      name: "สมชาย",
      email: "somchai@example.com",
    });
    expect(askInput(true).safeParse({ ...base, name: "ส", email: "not an email" }).success).toBe(false);
  });

  it("keeps the title within 5 to 200 characters and the body within 10 to 5,000, after trimming", () => {
    const ok = askInput(false);
    expect(ok.safeParse({ ...base, title: "  ก ข  " }).success).toBe(false);
    expect(ok.safeParse({ ...base, title: "ก".repeat(200) }).success).toBe(true);
    expect(ok.safeParse({ ...base, title: "ก".repeat(201) }).success).toBe(false);
    expect(ok.safeParse({ ...base, body: "สั้นไป" }).success).toBe(false);
    expect(ok.safeParse({ ...base, body: "ก".repeat(5000) }).success).toBe(true);
    expect(ok.safeParse({ ...base, body: "ก".repeat(5001) }).success).toBe(false);
  });

  it("keeps line breaks inside the body", () => {
    expect(askInput(false).parse({ ...base, body: "บรรทัดแรก\nบรรทัดที่สอง" }).body).toBe("บรรทัดแรก\nบรรทัดที่สอง");
  });

  it("accepts a category id only as a uuid, and a language only as th or en", () => {
    const ok = askInput(false);
    expect(ok.safeParse({ ...base, categoryId: "0b0f6f0e-0000-4000-8000-000000000001" }).success).toBe(true);
    expect(ok.safeParse({ ...base, categoryId: "abc" }).success).toBe(false);
    expect(ok.safeParse({ ...base, locale: "fr" }).success).toBe(false);
  });
});
