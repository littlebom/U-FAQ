import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { I18nProvider } from "@/shared/lib/i18n/client";
import { initialChatState, type ChatState } from "../_internal/client/state";
import type { TurnView } from "../_internal/types";
import { ChatThreadView } from "./chat-thread";
import type { Chat } from "./use-chat";

const turn = (over: Partial<TurnView>): TurnView => ({ id: "t1", question: "ลงทะเบียนอย่างไร", outcome: "ANSWERED", answer: "ทำที่เว็บทะเบียน", sources: [], feedback: null, createdAt: "2026-12-15T03:00:00.000Z", ...over });
const chat = (state: Partial<ChatState>): Chat => ({ state: { ...initialChatState, phase: "ready", ...state }, send: () => undefined, retry: () => undefined, mark: () => undefined, startOver: () => undefined });
const render = (state: Partial<ChatState>, askAllowed = true, locale: "th" | "en" = "th") =>
  renderToStaticMarkup(
    <I18nProvider locale={locale}>
      <ChatThreadView chat={chat(state)} askAllowed={askAllowed} variant="panel" />
    </I18nProvider>,
  );

describe("the chat thread (spec 3 §8)", () => {
  it("opens with the notice and a link to the privacy policy", () => {
    const html = render({});
    expect(html).toContain("คำตอบอาจผิดได้");
    expect(html).toContain('href="/th/privacy"');
    expect(render({}, true, "en")).toContain('href="/en/privacy"');
  });

  it("shows an answer as plain text: markup in it is escaped and a URL in it is not a link", () => {
    const html = render({ turns: [turn({ answer: '<img src=x onerror=alert(1)> ดูที่ https://evil.example\n[ลิงก์](https://evil.example)' })] });
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img");
    expect(html).not.toContain('href="https://evil.example"');
    expect(html).toContain("whitespace-pre-wrap");
  });

  it("lists the sources the API returned: a link when there is a URL, the title alone when there is none", () => {
    const html = render({ turns: [turn({ sources: [{ title: "การลงทะเบียนเรียน", url: "/th/a/reg-abc" }, { title: "บทความเก่า", url: null }] })] });
    expect(html).toContain('href="/th/a/reg-abc"');
    expect(html).toContain("การลงทะเบียนเรียน");
    expect(html).toContain("บทความเก่า");
    expect(html).toContain("(ไม่เผยแพร่แล้ว)");
    expect((html.match(/<a /g) ?? []).length).toBe(2); // the policy link and one source
  });

  it("offers 👍 and 👎 under an answer only, with the pressed one marked", () => {
    const html = render({ turns: [turn({ feedback: "UP" })] });
    expect(html).toMatch(/aria-pressed="true"[^>]*aria-label="มีประโยชน์"|aria-label="มีประโยชน์"[^>]*aria-pressed="true"/);
    expect(html).toMatch(/aria-pressed="false"[^>]*aria-label="ไม่มีประโยชน์"|aria-label="ไม่มีประโยชน์"[^>]*aria-pressed="false"/);
    expect(render({ turns: [turn({ outcome: "NO_ANSWER", answer: null })] })).not.toContain("aria-pressed");
  });

  it("says nothing was found and offers the ask form, unless questions are closed", () => {
    const state = { turns: [turn({ outcome: "NO_ANSWER" as const, answer: null })] };
    expect(render(state)).toContain("ไม่พบข้อมูลเรื่องนี้ในบทความ");
    expect(render(state)).toContain("ส่งคำถามถึงเจ้าหน้าที่");
    expect(render(state, false)).toContain("ไม่พบข้อมูลเรื่องนี้ในบทความ");
    expect(render(state, false)).not.toContain("ส่งคำถามถึงเจ้าหน้าที่");
  });

  it("offers a retry after an ERROR turn of this page, and not for one of an earlier visit", () => {
    const turns = [turn({ outcome: "ERROR", answer: null })];
    expect(render({ turns, lastMessage: "ลงทะเบียนอย่างไร" })).toContain("ลองใหม่");
    const earlier = render({ turns });
    expect(earlier).toContain("เกิดข้อผิดพลาด");
    expect(earlier).not.toContain("ลองใหม่");
  });

  it("shows each refusal in its own words and keeps the box closed when nothing can be sent", () => {
    expect(render({ problem: { kind: "limited", retryAfterSec: 125 } })).toContain("อีก 3 นาที");
    const budget = render({ problem: { kind: "budget" } });
    expect(budget).toContain("กรุณาลองใหม่พรุ่งนี้");
    expect(budget).toContain('href="/th/search"');
    expect(render({ problem: { kind: "unavailable" } })).toContain("ใช้ไม่ได้ชั่วคราว");
    const full = render({ full: true, turns: [turn({})] });
    expect(full).toContain("ครบ 20 คำถามแล้ว");
    expect(full).toContain("เริ่มบทสนทนาใหม่");
    expect(full).not.toContain("<textarea");
    expect(render({ problem: { kind: "disabled" } })).not.toContain("<textarea");
  });

  it("shows the question being answered, and closes the box while it waits", () => {
    const html = render({ phase: "sending", pending: "ค่าเทอมเท่าไร" });
    expect(html).toContain("ค่าเทอมเท่าไร");
    expect(html).toContain("กำลังหาคำตอบ");
    expect(html).toMatch(/<textarea[^>]*disabled/);
  });
});
