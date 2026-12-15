import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { StaffTurnView } from "../../_internal/types";
import { StaffTurn } from "./staff-turn";

const turn = (data: Partial<StaffTurnView> = {}): StaffTurnView => ({
  id: "0b0f6f0e-0000-4000-8000-000000000001",
  question: "ลงทะเบียนอย่างไร",
  standaloneQuery: "ลงทะเบียนเรียนอย่างไร",
  outcome: "ANSWERED",
  answer: "ทำที่เว็บทะเบียน",
  sources: [],
  feedback: null,
  createdAt: "2026-12-12T01:00:00.000Z",
  ...data,
});
const render = (view: StaffTurnView) => renderToStaticMarkup(<StaffTurn turn={view} locale="en" conversationLocale="th" when="12 Dec 2026, 08:00" />);

describe("one turn as staff read it (spec 3 §9)", () => {
  it("shows an answer as text: markup in it is escaped", () => {
    const html = render(turn({ answer: "<img src=x onerror=alert(1)>" }));
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;");
  });

  it("links a public source and leaves an unpublished one as its title", () => {
    const html = render(turn({ sources: [{ title: "Registration", url: "/en/articles/registration" }, { title: "Parking", url: null }] }));
    expect(html).toContain('href="/en/articles/registration"');
    expect(html.match(/<a /g)).toHaveLength(1);
    expect(html).toContain('<span lang="th">Parking</span> (no longer published)');
    expect(render(turn({ sources: [{ title: "Parking", url: null }] }))).not.toContain("<a");
  });

  it("shows what was searched only when it differs from the question", () => {
    expect(render(turn())).toContain("Searched as");
    const same = render(turn({ standaloneQuery: "ลงทะเบียนอย่างไร" }));
    expect(same).not.toContain("Searched as");
    expect(same.split("ลงทะเบียนอย่างไร")).toHaveLength(2);
    expect(render(turn({ standaloneQuery: null }))).not.toContain("Searched as");
  });

  it("names the outcome and the mark", () => {
    const html = render(turn({ outcome: "NO_ANSWER", answer: null, feedback: "DOWN" }));
    expect(html).toContain("No answer");
    expect(html).toContain("Marked 👎");
    expect(html).not.toContain(">Answer<");
  });

  it("marks what the person and the model wrote with the conversation's language, and leaves the staff labels in the page's", () => {
    const html = render(turn({ sources: [{ title: "การลงทะเบียน", url: "/th/articles/registration" }, { title: "ที่จอดรถ", url: null }] }));
    expect(html).toContain('<dd lang="th" class="whitespace-pre-wrap text-ink [overflow-wrap:anywhere]">ลงทะเบียนอย่างไร</dd>');
    expect(html).toContain('lang="th" class="text-ink-2 [overflow-wrap:anywhere]">ลงทะเบียนเรียนอย่างไร</dd>');
    expect(html).toContain('<dd lang="th" class="whitespace-pre-wrap text-ink [overflow-wrap:anywhere]">ทำที่เว็บทะเบียน</dd>');
    expect(html).toMatch(/<a lang="th"[^>]*>การลงทะเบียน<\/a>/);
    expect(html).toContain('<span lang="th">ที่จอดรถ</span> (no longer published)');
    expect(html.match(/lang="th"/g)).toHaveLength(5);
    expect(html).toMatch(/<span class="st ok">Answered<\/span>/);
    expect(html).toMatch(/<dt[^>]*>Question<\/dt>/);
  });
});
