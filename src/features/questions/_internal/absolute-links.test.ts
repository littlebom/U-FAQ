import { describe, expect, it } from "vitest";
import { absoluteLinks } from "./absolute-links";

const BASE = "https://faq.example.ac.th";

describe("absoluteLinks", () => {
  it("makes a site-relative link absolute with the app's URL", () => {
    expect(absoluteLinks('<p><a href="/th/a/fees">ค่าธรรมเนียม</a></p>', BASE)).toBe('<p><a href="https://faq.example.ac.th/th/a/fees">ค่าธรรมเนียม</a></p>');
    expect(absoluteLinks('<a href="/th/a">1</a> <a href="/en/b">2</a>', BASE)).toBe(`<a href="${BASE}/th/a">1</a> <a href="${BASE}/en/b">2</a>`);
  });

  it("leaves protocol-relative and absolute links, and text that only looks like one, as they are", () => {
    for (const html of ['<a href="//evil.example/x">x</a>', '<a href="https://other.example/x">x</a>', '<a href="mailto:a@b.c">x</a>', '<p>href="/th/a"</p>']) {
      expect(absoluteLinks(html, BASE)).toBe(html);
    }
  });

  it("changes nothing without an app URL", () => {
    expect(absoluteLinks('<a href="/th/a">x</a>', "")).toBe('<a href="/th/a">x</a>');
  });
});
