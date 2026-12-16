import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { MyConversation } from "../_internal/types";
import { RecentConversations } from "./recent-conversations";

const item = (n: number, title = `คำถามที่ ${n}`): MyConversation => ({
  id: `0b0f6f0e-0000-4000-8000-00000000000${n}`,
  title,
  turns: n,
  locale: "en",
  lastMessageAt: "2026-12-10T03:00:00.000Z",
});

describe("RecentConversations (the account page)", () => {
  it("links each conversation by its first question, in its own language, with its date", () => {
    const html = renderToStaticMarkup(<RecentConversations items={[item(1), item(2, "<i>x</i>")]} locale="th" />);
    expect(html).toContain(`href="/th/chat/${item(1).id}"`);
    expect(html).toContain('lang="en"');
    expect(html).toContain("คำถามที่ 1");
    expect(html).toContain("&lt;i&gt;x&lt;/i&gt;");
    expect(html).toContain("10 ธ.ค. 2569");
  });

  it("names a conversation without a question, and says so when there is none, with a link to the assistant", () => {
    expect(renderToStaticMarkup(<RecentConversations items={[item(1, "")]} locale="en" />)).toContain("Conversation");
    const empty = renderToStaticMarkup(<RecentConversations items={[]} locale="th" />);
    expect(empty).toContain('data-testid="account-chat-empty"');
    expect(empty).toContain("ยังไม่มีบทสนทนา");
    expect(empty).toContain('href="/th/chat"');
  });
});
