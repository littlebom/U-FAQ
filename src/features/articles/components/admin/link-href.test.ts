import { describe, expect, it } from "vitest";
import { normalizeLinkHref } from "./link-href";

describe("normalizeLinkHref", () => {
  it("adds https:// to an address typed without a scheme", () => {
    expect(normalizeLinkHref("www.example.org")).toBe("https://www.example.org");
    expect(normalizeLinkHref("  example.org/a?b=1  ")).toBe("https://example.org/a?b=1");
    expect(normalizeLinkHref("example.org:8080/x")).toBe("https://example.org:8080/x");
    expect(normalizeLinkHref("//example.org/x")).toBe("https://example.org/x");
  });

  it("keeps a path, an anchor, a mailto and an http(s) address as they are", () => {
    for (const href of ["/path", "/th/a/x#sec-1", "#a", "mailto:x@y", "https://x", "HTTP://x.org", "MailTo:x@y"]) {
      expect(normalizeLinkHref(href)).toBe(href);
    }
  });

  it("refuses another scheme instead of making it a web link", () => {
    for (const href of ["javascript:alert(1)", " JavaScript:alert(1)", "data:text/html,x", "vbscript:x"]) {
      expect(normalizeLinkHref(href)).toBeNull();
    }
  });

  it("answers an empty value with empty (remove the link)", () => {
    expect(normalizeLinkHref("   ")).toBe("");
  });
});
