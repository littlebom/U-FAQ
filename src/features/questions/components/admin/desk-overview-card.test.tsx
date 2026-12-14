import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DeskOverviewCard } from "./desk-overview-card";

const attr = (tag: string, name: string) => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];
const links = (html: string) =>
  [...html.matchAll(/<a\s[^>]*>/g)].map(([tag]) => ({ href: attr(tag, "href"), label: attr(tag, "aria-label") }));

describe("the Questions card of the admin home", () => {
  it("a manager sees the four numbers, each a link to its desk tab named '<label>: <n>'", () => {
    const html = renderToStaticMarkup(<DeskOverviewCard counts={{ manager: true, open: 1234, answering: 2, review: 3, mine: 4 }} locale="en" />);
    expect(html).toContain('data-testid="dash-questions"');
    expect(html).toContain(">Questions</h2>");
    expect(links(html)).toEqual([
      { href: "/admin/questions?tab=open", label: "To assign: 1,234" },
      { href: "/admin/questions?tab=answering", label: "Being answered: 2" },
      { href: "/admin/questions?tab=review", label: "To review: 3" },
      { href: "/admin/questions?tab=mine", label: "My work: 4" },
    ]);
    // the test id is on each number itself
    expect(html).toContain('data-testid="dash-questions-open">1,234</span>');
    expect(html).toContain('data-testid="dash-questions-mine">4</span>');
  });

  it("a member of staff sees only งานของฉัน", () => {
    const html = renderToStaticMarkup(<DeskOverviewCard counts={{ manager: false, open: 0, answering: 0, review: 0, mine: 5 }} locale="th" />);
    expect(html).toContain(">คำถาม</h2>");
    expect(links(html)).toEqual([{ href: "/admin/questions?tab=mine", label: "งานของฉัน: 5" }]);
    expect(html).toContain('data-testid="dash-questions-mine">5</span>');
    expect(html).not.toContain("dash-questions-open");
  });
});
