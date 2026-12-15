import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined }) }));

import { I18nProvider } from "@/shared/lib/i18n/client";
import { MyConversations } from "./my-conversations";

const item = (n: number, title = `คำถามที่ ${n}`) => ({ id: `0b0f6f0e-0000-4000-8000-00000000000${n}`, title, turns: n, locale: "th" as const, lastMessageAt: "2026-12-10T03:00:00.000Z", when: "10 ธ.ค. 2569 10:00" });
const render = (items: ReturnType<typeof item>[], total = items.length, page = 1, locale: "th" | "en" = "th") =>
  renderToStaticMarkup(
    <I18nProvider locale={locale}>
      <MyConversations page={{ items, total, page, pageSize: 20 }} />
    </I18nProvider>,
  );

describe("the list of My conversations (spec 3 §8)", () => {
  it("links each conversation by its first question, with its number of questions and a delete button named after it", () => {
    const html = render([item(1), item(2)]);
    expect(html).toContain(`href="/th/chat/${item(1).id}"`);
    expect(html).toContain("คำถามที่ 2");
    expect(html).toContain("2 คำถาม");
    expect(html).toContain('aria-label="ลบบทสนทนา: คำถามที่ 1"');
  });

  it("shows a first question as text: markup in it is escaped", () => {
    expect(render([item(1, "<b>หนา</b>")])).toContain("&lt;b&gt;หนา&lt;/b&gt;");
  });

  it("says so when there is none, and has no pager for one page", () => {
    const html = render([]);
    expect(html).toContain("ยังไม่มีบทสนทนา");
    expect(html).not.toContain("<nav");
  });

  it("pages by links: no previous on the first page, no next on the last", () => {
    const first = render([item(1)], 41, 1);
    expect(first).toContain('href="/th/chat?page=2"');
    expect(first).toContain("หน้า 1 จาก 3");
    expect(first).not.toContain("ก่อนหน้า");
    const last = render([item(1)], 41, 3);
    expect(last).toContain('href="/th/chat?page=2"');
    expect(last).not.toContain("ถัดไป");
    expect(render([item(1)], 41, 2)).toContain('href="/th/chat"');
  });

  it("names a conversation without a first question by a fallback, in the link and in the delete button", () => {
    const html = render([item(1, "")]);
    expect(html).toMatch(/<a [^>]*href="\/th\/chat\/[^"]+"[^>]*>บทสนทนา<\/a>/);
    expect(html).toContain('aria-label="ลบบทสนทนา: บทสนทนา"');
    expect(render([item(1, "")], 1, 1, "en")).toContain('aria-label="Delete the conversation: Conversation"');
  });

  it("shows the date as the server formatted it, and counts questions without an English plural (M1, M9)", () => {
    expect(render([item(1)])).toContain("1 คำถาม · 10 ธ.ค. 2569 10:00");
    expect(render([item(1)], 1, 1, "en")).toContain("Questions: 1 · 10 ธ.ค. 2569 10:00");
  });

  it("lets the heading take the focus after a delete", () => {
    expect(render([item(1)])).toMatch(/<h2 [^>]*tabindex="-1"/);
  });
});
