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
});
