import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AccountIdentityCard, AccountInfoCard } from "./account-profile";

const stats = [
  { label: "account.stats.asked", value: 4 },
  { label: "account.stats.answered", value: 2 },
];

describe("AccountIdentityCard", () => {
  it("shows the name's first letter, the name, the role and since when", () => {
    const html = renderToStaticMarkup(
      <AccountIdentityCard locale="th" user={{ name: "somchai jaidee", email: "x@example.com", role: "STAFF" }} memberSince="ธันวาคม 2569" stats={stats} />,
    );
    expect(html).toMatch(/<span aria-hidden="true"[^>]*>S<\/span>/);
    expect(html).toContain("somchai jaidee");
    expect(html).toContain("เจ้าหน้าที่");
    expect(html).toContain("สมาชิกตั้งแต่ ธันวาคม 2569");
    expect(html).toContain("คำถามที่ส่ง");
    expect(html).toContain(">4<");
    expect(html).toContain(">2<");
    expect(html).not.toContain("บทสนทนา");
    // The figures are a named group; the bare list carries no name of its own.
    expect(html).toContain('role="group" aria-label="สรุปการใช้งาน"');
    expect(html).not.toMatch(/<dl[^>]*aria-label/);
  });

  it("lets a long label wrap inside its tile ('Conversations' in the 320px aside)", () => {
    const html = renderToStaticMarkup(
      <AccountIdentityCard locale="en" user={{ name: "Jane", email: "jane@example.com", role: "USER" }} memberSince={null} stats={[...stats, { label: "account.stats.chats", value: 3 }]} />,
    );
    expect(html).toMatch(/<dt class="[^"]*\[overflow-wrap:anywhere\][^"]*"[^>]*>Conversations<\/dt>/);
    expect(html).toMatch(/<dt class="[^"]*min-w-0/);
  });

  it("uses the email's first letter when the name is empty, and shows the email instead of a name", () => {
    const html = renderToStaticMarkup(<AccountIdentityCard locale="en" user={{ name: "", email: "jane@example.com", role: "USER" }} memberSince="December 2026" stats={stats} />);
    expect(html).toMatch(/<span aria-hidden="true"[^>]*>J<\/span>/);
    expect(html).toContain("Member since December 2026");
  });

  it("shows a dash, named for screen readers, for a number that could not be read", () => {
    const html = renderToStaticMarkup(
      <AccountIdentityCard locale="en" user={{ name: "Jane", email: "jane@example.com", role: "USER" }} memberSince={null} stats={[{ label: "account.stats.asked", value: null }]} />,
    );
    expect(html).toContain("–");
    expect(html).toContain("Unknown");
    expect(html).not.toContain("Member since");
  });
});

describe("AccountInfoCard", () => {
  it("lists the email (with its test id), the role and the language", () => {
    const html = renderToStaticMarkup(<AccountInfoCard locale="th" user={{ email: "jane@example.com", role: "ADMIN", locale: "en" }} />);
    expect(html).toMatch(/data-testid="account-email"[^>]*>jane@example.com</);
    expect(html).toContain("ผู้ดูแลระบบ");
    expect(html).toContain("English");
  });
});
