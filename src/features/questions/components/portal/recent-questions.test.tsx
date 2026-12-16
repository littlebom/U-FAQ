import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { MyQuestionRow } from "../../_internal/account.service";
import { RecentQuestions } from "./recent-questions";

const row = (n: number, extra: Partial<MyQuestionRow> = {}): MyQuestionRow => ({
  id: `0b0f6f0e-0000-4000-8000-00000000000${n}`,
  number: 100 + n,
  title: `คำถาม ${n}`,
  locale: "th",
  status: "RECEIVED",
  createdAt: "2026-12-10T03:00:00.000Z",
  answeredAt: null,
  ...extra,
});

describe("RecentQuestions (the account page)", () => {
  it("links each question to its page, with its status chip and the date in Bangkok time", () => {
    const html = renderToStaticMarkup(<RecentQuestions rows={[row(1, { status: "ANSWERED", locale: "en", title: "<b>x</b>" }), row(2)]} locale="th" askAllowed />);
    expect(html).toContain(`href="/th/account/questions/${row(1).id}"`);
    expect(html).toContain('lang="en"');
    expect(html).toContain("&lt;b&gt;x&lt;/b&gt;");
    expect(html).toContain('class="st ok"');
    expect(html).toContain('class="st info"');
    expect(html).toContain("10 ธ.ค. 2569");
    expect(html).not.toContain('data-testid="account-questions-empty"');
  });

  it("says so when there is none, with a link to ask while asking is open", () => {
    const open = renderToStaticMarkup(<RecentQuestions rows={[]} locale="th" askAllowed />);
    expect(open).toContain('data-testid="account-questions-empty"');
    expect(open).toContain("คุณยังไม่เคยส่งคำถาม");
    expect(open).toContain('href="/th/ask"');
    const closed = renderToStaticMarkup(<RecentQuestions rows={[]} locale="en" askAllowed={false} />);
    expect(closed).toContain("You have not sent a question yet.");
    expect(closed).not.toContain("/ask");
  });
});
