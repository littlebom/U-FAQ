import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/shared/lib/i18n/client";

const path = vi.hoisted(() => ({ current: "/th" }));
vi.mock("next/navigation", () => ({ usePathname: () => path.current }));

const { ChatLauncher } = await import("./chat-launcher");

const render = (pathname: string) => {
  path.current = pathname;
  return renderToStaticMarkup(
    <I18nProvider locale="th">
      <ChatLauncher askAllowed />
    </I18nProvider>,
  );
};

describe("the chatbot's floating button (spec 3 §8)", () => {
  it("shows the closed button, and no panel before the first open: a page makes no chat request on its own", () => {
    const html = render("/th/a/reg-abc");
    expect(html).toContain('data-testid="chat-launcher"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain("chat-panel");
    expect(html).not.toContain("<textarea");
  });

  it("is absent from the sign-in page and from the chat page", () => {
    expect(render("/th/login")).toBe("");
    expect(render("/en/chat")).toBe("");
  });
});
