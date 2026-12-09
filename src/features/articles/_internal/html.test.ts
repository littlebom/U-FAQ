import { describe, expect, it } from "vitest";
import { makeExcerpt, prepareArticle, sanitizeHtml, toPlainText } from "./html";

describe("sanitizeHtml", () => {
  it("keeps the editor's tags and Thai text", () => {
    const html = "<h2>หัวข้อ</h2><p>สวัสดี <strong>โลก</strong> <em>a</em> <u>b</u> <s>c</s></p><ul><li><p>หนึ่ง</p></li></ul><pre><code>x &lt; y</code></pre><hr>";
    expect(sanitizeHtml(html)).toBe(html);
  });

  it("removes scripts, event handlers, styles, ids and tags outside the list", () => {
    expect(sanitizeHtml("<p>ok<script>alert(1)</script></p>")).toBe("<p>ok</p>");
    expect(sanitizeHtml('<h2 id="x" style="color:red" onclick="a()">หัวข้อ</h2>')).toBe("<h2>หัวข้อ</h2>");
    expect(sanitizeHtml('<h2 data-x="1" aria-label="y">หัวข้อ</h2><p data-id="2">ก</p>')).toBe("<h2>หัวข้อ</h2><p>ก</p>");
    expect(sanitizeHtml('<img src="x" onerror="alert(1)"><iframe src="https://evil.example"></iframe><p>t</p>')).toBe("<p>t</p>");
    expect(sanitizeHtml("<h1>big</h1><table><tr><td>cell</td></tr></table>")).toBe("bigcell");
  });

  it("keeps safe links, opens web links in a new tab, and always sets rel", () => {
    const web = sanitizeHtml('<a href="https://chula.ac.th" target="_self">y</a>');
    expect(web).toContain('href="https://chula.ac.th"');
    expect(web).toContain('target="_blank"');
    expect(web).toContain('rel="noopener noreferrer"');

    const local = sanitizeHtml('<a href="/th/a/slug" target="_blank">z</a>');
    expect(local).toContain('href="/th/a/slug"');
    expect(local).not.toContain("target=");
    expect(sanitizeHtml('<a href="mailto:a@example.com">m</a>')).toContain('href="mailto:a@example.com"');
  });

  it("drops the address of a javascript: link and of a link to another host written as // or /\\", () => {
    expect(sanitizeHtml('<a href="javascript:alert(1)">x</a>')).not.toContain("href");
    expect(sanitizeHtml('<a href="//evil.example">w</a>')).not.toContain("href");
    expect(sanitizeHtml('<a href="/\\evil.example">w</a>')).not.toContain("href");
  });
});

describe("toPlainText", () => {
  it("returns the text of the HTML with entities decoded and blocks separated by one space", () => {
    expect(toPlainText("<p>a &amp; b</p><p>c&nbsp;d</p>")).toBe("a & b c d");
    expect(toPlainText("<p></p>")).toBe("");
  });
});

describe("makeExcerpt", () => {
  it("uses what staff typed", () => {
    expect(makeExcerpt("  คำโปรย ", "เนื้อหา")).toBe("คำโปรย");
  });

  it("falls back to the first 200 characters of the text, and to null when there is none", () => {
    expect(makeExcerpt(null, "ก".repeat(250))).toBe("ก".repeat(200));
    expect(makeExcerpt("", "สั้น")).toBe("สั้น");
    expect(makeExcerpt(null, "")).toBeNull();
  });
});

describe("prepareArticle", () => {
  it("gives each h2 and h3 an id and lists them", () => {
    const { html, toc } = prepareArticle("<h2>หนึ่ง</h2><p>a</p><h3>สอง &amp; <em>สาม</em></h3>");
    expect(html).toBe('<h2 id="sec-1">หนึ่ง</h2><p>a</p><h3 id="sec-2">สอง &amp; <em>สาม</em></h3>');
    expect(toc).toEqual([
      { id: "sec-1", text: "หนึ่ง", level: 2 },
      { id: "sec-2", text: "สอง & สาม", level: 3 },
    ]);
  });

  it("skips a heading without text", () => {
    expect(prepareArticle("<h2> </h2><h2>ก</h2>").toc).toEqual([{ id: "sec-1", text: "ก", level: 2 }]);
  });

  it("sanitizes again, whatever is stored", () => {
    expect(prepareArticle('<h2 onclick="x()">a</h2><script>alert(1)</script>').html).toBe('<h2 id="sec-1">a</h2>');
  });

  it("never adds a heading id inside an attribute: heading markup in an href stays escaped text", () => {
    const { html, toc } = prepareArticle('<a href="/x<h2><img src=x onerror=alert(1)></h2>">x</a>');
    expect(toc).toEqual([]);
    expect(html).not.toMatch(/<img|<h2|id=/i);
    // `onerror` survives only as escaped text inside the href (no literal < or > in it), never as an attribute.
    expect(html).toBe('<a href="/x&lt;h2&gt;&lt;img src=x onerror=alert(1)&gt;&lt;/h2&gt;" rel="noopener noreferrer">x</a>');
  });
});
