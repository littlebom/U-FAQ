import { describe, expect, it } from "vitest";
import { blockShape, linkTargets, packSegments, topLevelBlocks } from "./segments";

const p = (n: number, ch = "ก") => `<p>${ch.repeat(n)}</p>`;

describe("topLevelBlocks", () => {
  it("cuts stored HTML at its top-level blocks and keeps nested blocks whole", () => {
    const html =
      "<h2>ก</h2><p>ข <strong>ค</strong><br>ง</p><ul><li><p>จ</p></li><li><p>ฉ</p></li></ul><hr><blockquote><p>ช</p></blockquote><pre><code>x &lt; y</code></pre>";
    expect(topLevelBlocks(html)).toEqual([
      "<h2>ก</h2>",
      "<p>ข <strong>ค</strong><br>ง</p>",
      "<ul><li><p>จ</p></li><li><p>ฉ</p></li></ul>",
      "<hr>",
      "<blockquote><p>ช</p></blockquote>",
      "<pre><code>x &lt; y</code></pre>",
    ]);
  });

  it("keeps text outside any block as a piece of its own, and has nothing for empty HTML", () => {
    expect(topLevelBlocks("ก <em>ข</em><p>ค</p>ง")).toEqual(["ก <em>ข</em>", "<p>ค</p>", "ง"]);
    expect(topLevelBlocks("")).toEqual([]);
    expect(topLevelBlocks("  \n ")).toEqual([]);
  });
});

describe("packSegments", () => {
  it("packs whole blocks in order into segments under the budget", () => {
    const html = p(10) + p(10) + p(10); // 17 characters each
    expect(packSegments(html, 40)).toEqual([p(10) + p(10), p(10)]);
    expect(packSegments(html, 1000)).toEqual([html]);
    expect(packSegments(html, 40).join("")).toBe(html);
  });

  it("sends a block longer than the budget whole, never cut", () => {
    expect(packSegments(p(5) + p(100) + p(5), 30)).toEqual([p(5), p(100), p(5)]);
  });

  it("has no segment for empty content and uses 6,000 characters by default", () => {
    expect(packSegments("")).toEqual([]);
    expect(packSegments(p(2990) + p(2990) + p(10))).toEqual([p(2990) + p(2990), p(10)]);
  });
});

describe("blockShape and linkTargets", () => {
  it("lists the block tags in order and ignores inline tags, attributes and text", () => {
    expect(blockShape('<h2>ก</h2><p>ข <strong>ค</strong> <a href="/x">ง</a><br></p><ul><li>จ</li></ul><hr>')).toBe("h2 p ul li hr");
    expect(blockShape("[fake] <h2>ก</h2><p>ข</p>")).toBe("h2 p");
    expect(blockShape("no tags")).toBe("");
  });

  it("does not count a p directly inside an li, so a list item reads the same with or without it", () => {
    expect(blockShape("<ul><li><p>ก</p></li><li><p>ข</p><p>ค</p></li></ul>")).toBe("ul li li");
    expect(blockShape("<ul><li>ก</li><li>ข</li></ul>")).toBe("ul li li");
    expect(blockShape("<ol><li><p>ก <strong>ข</strong></p><ul><li><p>ค</p></li></ul></li></ol>")).toBe("ol li ul li");
    expect(blockShape("<blockquote><p>ก</p></blockquote>")).toBe("blockquote p");
  });

  it("lists link targets sorted, whatever the attribute order", () => {
    expect(linkTargets('<p><a rel="noopener noreferrer" href="https://b.example">b</a> <a href="/a">a</a></p>')).toEqual(["/a", "https://b.example"]);
    expect(linkTargets("<p>none</p>")).toEqual([]);
  });
});
