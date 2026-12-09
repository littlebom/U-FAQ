import { describe, expect, it } from "vitest";
import { renderEmail } from "./templates";

describe("renderEmail", () => {
  it("renders the test template in Thai and English", () => {
    const th = renderEmail({ template: "test", vars: { siteName: "U-FAQ" } }, "th");
    const en = renderEmail({ template: "test", vars: { siteName: "U-FAQ" } }, "en");
    expect(th.subject).toBe("อีเมลทดสอบจาก U-FAQ");
    expect(en.subject).toBe("Test email from U-FAQ");
    expect(en.text).toContain("outgoing email from U-FAQ is working");
    expect(en.html).toContain('<html lang="en">');
  });

  it("escapes HTML in variables", () => {
    const out = renderEmail({ template: "test", vars: { siteName: "<script>x</script>" } }, "en");
    expect(out.html).not.toContain("<script>");
    expect(out.html).toContain("&lt;script&gt;");
  });

  it("renders the magic-link email with an escaped button link and the URL in the text part", () => {
    const url = "http://localhost:3000/api/auth/magic-link/verify?token=a&callbackURL=%2Fen%2Faccount";
    const email = renderEmail({ template: "magic-link", vars: { siteName: "U-FAQ", url, minutes: 15 } }, "en");
    expect(email.subject).toBe("Your sign-in link for U-FAQ");
    expect(email.html).toContain(`href="${url.replace("&", "&amp;")}"`);
    expect(email.html).toContain("15 minutes");
    expect(email.text).toContain(url);
  });

  it("renders the magic-link email in Thai", () => {
    const email = renderEmail({ template: "magic-link", vars: { siteName: "U-FAQ", url: "http://x/y", minutes: 15 } }, "th");
    expect(email.subject).toBe("ลิงก์เข้าสู่ระบบ U-FAQ");
    expect(email.text).toContain("15 นาที");
  });
});
