import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AccountTabs } from "./account-tabs";

const links = (html: string) => [...html.matchAll(/<a [^>]*href="([^"]+)"[^>]*>/g)].map((m) => ({ href: m[1], current: m[0].includes('aria-current="page"') }));

describe("AccountTabs", () => {
  it("is a named nav of real links with the current page marked", () => {
    const html = renderToStaticMarkup(<AccountTabs locale="th" current="account" chat />);
    expect(html).toMatch(/^<nav [^>]*aria-label="ส่วนของบัญชี"/);
    expect(links(html)).toEqual([
      { href: "/th/account", current: true },
      { href: "/th/account/questions", current: false },
      { href: "/th/chat", current: false },
    ]);
    expect(html).toContain("บัญชีของฉัน");
    expect(html).toContain("คำถามของฉัน");
    expect(html).toContain("บทสนทนาของฉัน");
  });

  it("marks My questions or My conversations when that page is open, in the page's language", () => {
    expect(links(renderToStaticMarkup(<AccountTabs locale="en" current="questions" chat />)).filter((l) => l.current)).toEqual([
      { href: "/en/account/questions", current: true },
    ]);
    const chat = renderToStaticMarkup(<AccountTabs locale="en" current="chat" chat />);
    expect(links(chat).filter((l) => l.current)).toEqual([{ href: "/en/chat", current: true }]);
    expect(chat).toContain("My conversations");
  });

  it("marks the section, not the page, on a page inside it (a question's or a conversation's own page)", () => {
    const html = renderToStaticMarkup(<AccountTabs locale="th" current="questions" chat here="section" />);
    expect(html).toContain('aria-current="true"');
    expect(html).not.toContain('aria-current="page"');
    expect(links(renderToStaticMarkup(<AccountTabs locale="th" current="chat" chat here="section" />)).filter((l) => l.current)).toEqual([]);
    const chat = renderToStaticMarkup(<AccountTabs locale="th" current="chat" chat here="section" />);
    expect([...chat.matchAll(/<a [^>]*>/g)].filter((m) => m[0].includes('aria-current="true"')).map((m) => /href="([^"]+)"/.exec(m[0])![1])).toEqual(["/th/chat"]);
  });

  it("has no conversations tab while the chatbot is off", () => {
    const html = renderToStaticMarkup(<AccountTabs locale="th" current="questions" chat={false} />);
    expect(links(html).map((l) => l.href)).toEqual(["/th/account", "/th/account/questions"]);
    expect(html).not.toContain("บทสนทนาของฉัน");
  });
});
