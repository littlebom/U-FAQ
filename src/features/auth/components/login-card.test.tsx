import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/shared/lib/i18n/client";

vi.mock("next/navigation", () => ({ usePathname: () => "/th/login" }));
vi.mock("../auth-client", () => ({ authClient: {} }));

const { LoginCard } = await import("./login-card");

const render = (props: { microsoftEnabled?: boolean; initialError?: string | null; locale?: "th" | "en" } = {}) =>
  renderToStaticMarkup(
    <I18nProvider locale={props.locale ?? "th"}>
      <LoginCard microsoftEnabled={props.microsoftEnabled ?? false} callbackPath="/th/account" initialError={props.initialError ?? null} />
    </I18nProvider>,
  );

/** The opening tag of the first element carrying `marker` (an attribute that names it). */
const tagWith = (html: string, marker: string): string => {
  const at = html.indexOf(marker);
  expect(at).toBeGreaterThan(-1);
  return html.slice(html.lastIndexOf("<", at), html.indexOf(">", at) + 1);
};

describe("the sign-in card's tabs", () => {
  it("has a named tablist with the password tab first and selected, and the email-link tab second", () => {
    const html = render();
    expect(html).toMatch(/role="tablist" aria-label="วิธีเข้าสู่ระบบ"|aria-label="วิธีเข้าสู่ระบบ"[^>]*role="tablist"/);
    const tabs = [...html.matchAll(/<button[^>]*role="tab"[^>]*>([^<]*)<\/button>/g)];
    expect(tabs.map((tab) => tab[1])).toEqual(["รหัสผ่าน", "ลิงก์ทางอีเมล"]);
    expect(tabs[0][0]).toContain('aria-selected="true"');
    expect(tabs[0][0]).toContain('tabindex="0"');
    expect(tabs[0][0]).toContain('type="button"');
    expect(tabs[1][0]).toContain('aria-selected="false"');
    expect(tabs[1][0]).toContain('tabindex="-1"');
  });

  it("shows the password panel and hides the email-link panel, each labelled by its tab", () => {
    const html = render();
    const passwordPanel = tagWith(html, 'data-testid="login-panel-password"');
    const linkPanel = tagWith(html, 'data-testid="login-panel-emailLink"');
    expect(passwordPanel).toContain('role="tabpanel"');
    expect(passwordPanel).not.toContain("hidden");
    expect(linkPanel).toContain('role="tabpanel"');
    expect(linkPanel).toContain('hidden=""');

    const passwordTab = tagWith(html, 'aria-selected="true"');
    const tabId = /id="([^"]+)"/.exec(passwordTab)![1];
    const panelId = /id="([^"]+)"/.exec(passwordPanel)![1];
    expect(passwordTab).toContain(`aria-controls="${panelId}"`);
    expect(passwordPanel).toContain(`aria-labelledby="${tabId}"`);
  });

  it("puts the password form, with its stable hook and fields, in the password panel, and no fold", () => {
    const html = render();
    expect(html).not.toContain("<details");
    expect(html).not.toContain("<summary");
    const form = tagWith(html, 'data-testid="password-login"');
    expect(form.startsWith("<form")).toBe(true);
    expect(html).toContain('autoComplete="username"');
    expect(html).toContain('autoComplete="current-password"');
    expect(html.indexOf('data-testid="login-panel-password"')).toBeLessThan(html.indexOf('data-testid="password-login"'));
    expect(html.indexOf('data-testid="password-login"')).toBeLessThan(html.indexOf('data-testid="login-panel-emailLink"'));
  });

  it("says who has a password, in both languages", () => {
    expect(render()).toContain("รหัสผ่านมีเฉพาะบัญชีเจ้าหน้าที่ที่ผู้ดูแลระบบสร้างให้");
    expect(render({ locale: "en" })).toContain("Passwords exist only for staff accounts that an administrator created.");
  });

  it("keeps the email-link form in its panel", () => {
    const html = render();
    expect(html.indexOf('data-testid="login-panel-emailLink"')).toBeLessThan(html.indexOf("ส่งลิงก์เข้าสู่ระบบ"));
  });

  it("shows the Microsoft button, its note and the divider above the tabs only when Microsoft is on", () => {
    const off = render();
    expect(off).not.toContain("Microsoft 365");
    expect(off).not.toContain(">หรือ<");
    const on = render({ microsoftEnabled: true });
    expect(on).toContain("เข้าสู่ระบบด้วย Microsoft 365");
    expect(on).toContain("เจ้าหน้าที่ของจุฬาฯ กรุณาเข้าสู่ระบบด้วย Microsoft 365");
    expect(on.indexOf("เข้าสู่ระบบด้วย Microsoft 365")).toBeLessThan(on.indexOf('role="tablist"'));
    expect(on.indexOf("หรือ")).toBeLessThan(on.indexOf('role="tablist"'));
  });

  it("opens on the email-link tab after a failed link, where a new link can be asked for", () => {
    const html = render({ initialError: "invalid_token" });
    const tabs = [...html.matchAll(/<button[^>]*role="tab"[^>]*>([^<]*)<\/button>/g)];
    expect(tabs[0][0]).toContain('aria-selected="false"');
    expect(tabs[1][1]).toBe("ลิงก์ทางอีเมล");
    expect(tabs[1][0]).toContain('aria-selected="true"');
    expect(tagWith(html, 'data-testid="login-panel-emailLink"')).not.toContain("hidden");
    expect(tagWith(html, 'data-testid="login-panel-password"')).toContain('hidden=""');
  });

  it("gives both tabs' submit buttons the same primary look", () => {
    const html = render();
    const passwordSubmit = /<button type="submit"[^>]*>เข้าสู่ระบบ<\/button>/.exec(html)![0];
    const linkSubmit = /<button type="submit"[^>]*>ส่งลิงก์เข้าสู่ระบบ<\/button>/.exec(html)![0];
    const classOf = (tag: string) => /class="([^"]+)"/.exec(tag)![1];
    expect(classOf(passwordSubmit)).toBe(classOf(linkSubmit));
    expect(classOf(passwordSubmit)).toContain("bg-brand-deep");
  });

  it("still shows the error of a redirect", () => {
    const html = render({ initialError: "invalid_token" });
    expect(html).toContain('role="alert"');
    expect(html).toContain("ลิงก์นี้ใช้ไปแล้วหรือหมดอายุ กรุณาขอลิงก์ใหม่");
  });
});
