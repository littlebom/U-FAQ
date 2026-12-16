import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/shared/lib/i18n/client";

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: () => undefined, refresh: () => undefined }) }));

const { ArticleForm } = await import("./article-form");

const SEED = { title: "หอพักเปิดเมื่อไร", content: "", categoryId: null, createPath: "/api/v1/admin/articles?fromChat=x", noticeKey: "art.seed.chat" };

const render = (seed?: typeof SEED) =>
  renderToStaticMarkup(
    <I18nProvider locale="th">
      <ArticleForm article={null} categories={[]} seed={seed} />
    </I18nProvider>,
  );

/** The `<option>` of each status select, in the order of the languages (th, en). */
const publishedOptions = (html: string) => html.match(/<option[^>]*value="PUBLISHED"[^>]*>/g) ?? [];

describe("ArticleForm: the status of a new article", () => {
  it("offers no publish on a form filled from what a person wrote: its first save is a draft", () => {
    const options = publishedOptions(render(SEED));
    expect(options).toHaveLength(2);
    for (const option of options) expect(option).toContain("disabled");
  });

  it("offers publish in Thai on an ordinary new article", () => {
    const [th, en] = publishedOptions(render());
    expect(th).not.toContain("disabled");
    // English waits for Thai to be published, as before.
    expect(en).toContain("disabled");
  });
});
