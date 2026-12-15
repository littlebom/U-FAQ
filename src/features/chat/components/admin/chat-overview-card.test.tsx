import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ChatOverviewCard } from "./chat-overview-card";

const render = (week = { total: 40, answered: 30, noAnswer: 8, from: "2026-12-09" }, locale: "th" | "en" = "th") =>
  renderToStaticMarkup(<ChatOverviewCard overview={{ enabled: true, today: 120, dailyLimit: 2000, week }} locale={locale} />);

describe("the Chatbot card of the admin home (spec 3 §9)", () => {
  it("shows today against the budget, the share answered and the unanswered count, with links into /admin/chat", () => {
    const html = render();
    expect(html).toContain("120 / 2,000");
    expect(html).toContain("75%");
    // The number is the total of the list it opens: the same first Bangkok day.
    expect(html).toContain('href="/admin/chat?tab=unanswered&amp;from=2026-12-09"');
    expect(html).toContain('href="/admin/chat?tab=conversations"');
    expect(html).toMatch(/data-testid="dash-chat-noAnswer"[^>]*>8</);
  });

  it("shows a dash for the share when nothing was asked in 7 days", () => {
    expect(render({ total: 0, answered: 0, noAnswer: 0, from: "2026-12-09" })).toContain("–");
  });

  it("says that the chatbot is off", () => {
    const html = renderToStaticMarkup(<ChatOverviewCard overview={{ enabled: false, today: 0, dailyLimit: 2000, week: { total: 3, answered: 1, noAnswer: 2, from: "2026-12-09" } }} locale="th" />);
    expect(html).toContain("ปิดอยู่");
  });
});
