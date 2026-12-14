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

  it("renders question-verify with the title, the link and the seven days, in both languages", () => {
    const vars = { siteName: "U-FAQ", title: "ขอใบรับรอง <b>ด่วน</b>", url: "http://localhost:3000/th/questions/abc.def", days: 7 };
    const th = renderEmail({ template: "question-verify", vars }, "th");
    const en = renderEmail({ template: "question-verify", vars }, "en");
    expect(th.subject).toBe("ยืนยันคำถามของคุณถึง U-FAQ");
    expect(en.subject).toBe("Confirm your question to U-FAQ");
    expect(th.html).toContain(`href="${vars.url}"`);
    expect(th.html).toContain("ขอใบรับรอง &lt;b&gt;ด่วน&lt;/b&gt;");
    expect(th.html).not.toContain("<b>ด่วน</b>");
    expect(th.text).toContain("7 วัน");
    expect(en.text).toContain("7 days");
    expect(en.text).toContain(vars.url);
  });

  it("renders question-received with the reference number", () => {
    const vars = { siteName: "U-FAQ", number: 1234, title: "ขอใบรับรอง", url: "http://localhost:3000/th/questions/abc.def" };
    const th = renderEmail({ template: "question-received", vars }, "th");
    expect(th.subject).toBe("เราได้รับคำถาม #1234 แล้ว");
    expect(th.text).toContain("ขอใบรับรอง");
    expect(th.text).toContain(vars.url);
    expect(renderEmail({ template: "question-received", vars }, "en").subject).toBe("We received your question #1234");
  });

  it("renders question-new for staff with the number and the title, and nothing about the asker", () => {
    const vars = { siteName: "U-FAQ", number: 1234, title: "ขอใบรับรอง", url: "http://localhost:3000/admin/questions/abc" };
    const en = renderEmail({ template: "question-new", vars }, "en");
    expect(en.subject).toBe("New question #1234 is waiting to be assigned");
    expect(en.text).toContain("ขอใบรับรอง");
    expect(en.text).toContain(vars.url);
    expect(renderEmail({ template: "question-new", vars }, "th").subject).toBe("มีคำถามใหม่ #1234 รอมอบหมาย");
  });

  it("renders question-assigned with the note when there is one", () => {
    const vars = { siteName: "U-FAQ", number: 12, title: "ขอใบรับรอง", url: "http://localhost:3000/admin/questions/abc", note: "แก้ <ย่อหน้า> แรก" };
    const th = renderEmail({ template: "question-assigned", vars }, "th");
    expect(th.subject).toBe("คำถาม #12 ถูกมอบหมายให้คุณ");
    expect(th.text).toContain("ขอใบรับรอง");
    expect(th.text).toContain("แก้ <ย่อหน้า> แรก");
    expect(th.html).toContain("แก้ &lt;ย่อหน้า&gt; แรก");
    expect(th.text).toContain(vars.url);
    const plain = renderEmail({ template: "question-assigned", vars: { ...vars, note: null } }, "en");
    expect(plain.subject).toBe("Question #12 was assigned to you");
    expect(plain.text).not.toContain("Note");
  });

  it("renders question-review for supervisors", () => {
    const vars = { siteName: "U-FAQ", number: 12, title: "ขอใบรับรอง", url: "http://localhost:3000/admin/questions/abc" };
    expect(renderEmail({ template: "question-review", vars }, "th").subject).toBe("คำตอบของคำถาม #12 รอตรวจ");
    expect(renderEmail({ template: "question-review", vars }, "en").subject).toBe("The answer to question #12 is waiting for review");
  });

  it("renders question-answered with the answer as HTML in the html part and as text in the text part", () => {
    const vars = {
      siteName: "U-FAQ",
      number: 12,
      title: "ขอ <ใบรับรอง>",
      url: "http://localhost:3000/th/questions/abc.def",
      answerHtml: "<p>ติดต่อ <strong>ทะเบียน</strong></p>",
      answerText: "ติดต่อ ทะเบียน",
    };
    const th = renderEmail({ template: "question-answered", vars }, "th");
    expect(th.subject).toBe("คำถาม #12 ของคุณได้รับคำตอบแล้ว");
    expect(th.html).toContain("<p>ติดต่อ <strong>ทะเบียน</strong></p>");
    expect(th.html).toContain("ขอ &lt;ใบรับรอง&gt;");
    expect(th.text).toContain("ติดต่อ ทะเบียน");
    expect(th.text).not.toContain("<strong>");
    expect(th.text).toContain(vars.url);
    expect(renderEmail({ template: "question-answered", vars }, "en").subject).toBe("Your question #12 has been answered");
  });

  it("renders question-closed with or without a message from staff", () => {
    const vars = { siteName: "U-FAQ", number: 12, title: "ขอใบรับรอง", url: "http://localhost:3000/th/questions/abc.def", note: "กรุณาติดต่อคณะโดยตรง" };
    const th = renderEmail({ template: "question-closed", vars }, "th");
    expect(th.subject).toBe("คำถาม #12 ของคุณถูกปิดแล้ว");
    expect(th.text).toContain("กรุณาติดต่อคณะโดยตรง");
    const bare = renderEmail({ template: "question-closed", vars: { ...vars, note: null } }, "en");
    expect(bare.subject).toBe("Your question #12 was closed");
    expect(bare.text).not.toContain("Message from our staff");
  });

  it("escapes the closing note in the html of question-closed", () => {
    const vars = { siteName: "U-FAQ", number: 12, title: "ขอใบรับรอง", url: "http://localhost:3000/th/questions/abc.def", note: '<img src=x onerror="alert(1)"> & <b>ตัวหนา</b>' };
    const { html } = renderEmail({ template: "question-closed", vars }, "th");
    expect(html).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt; &amp; &lt;b&gt;ตัวหนา&lt;/b&gt;");
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<b>");
  });
});
