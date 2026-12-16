import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MyQuestionsEmpty, MyQuestionsHead } from "./my-questions-head";

const askLinks = (html: string) => [...html.matchAll(/href="\/(?:th|en)\/ask"/g)].length;

describe("the head of My questions", () => {
  it("has the ask button beside the title while asking is open, with questions in the list", () => {
    const html = renderToStaticMarkup(<MyQuestionsHead locale="th" askAllowed />);
    expect(html).toContain("<h1>คำถามของฉัน</h1>");
    expect(html).toMatch(/<a [^>]*href="\/th\/ask"[^>]*data-testid="myq-ask"[^>]*>ส่งคำถามใหม่<\/a>|<a [^>]*data-testid="myq-ask"[^>]*href="\/th\/ask"[^>]*>ส่งคำถามใหม่<\/a>/);
    expect(askLinks(html)).toBe(1);
  });

  it("has one link to the ask page, not two, when the list is empty and asking is open", () => {
    const html = renderToStaticMarkup(
      <>
        <MyQuestionsHead locale="en" askAllowed />
        <MyQuestionsEmpty locale="en" />
      </>,
    );
    expect(html).toContain("Ask a new question");
    expect(html).toContain("You have not sent a question yet.");
    expect(askLinks(html)).toBe(1);
  });

  it("has no button, and no link to ask, while asking is closed", () => {
    const html = renderToStaticMarkup(
      <>
        <MyQuestionsHead locale="th" askAllowed={false} />
        <MyQuestionsEmpty locale="th" />
      </>,
    );
    expect(html).not.toContain('data-testid="myq-ask"');
    expect(askLinks(html)).toBe(0);
    expect(html).toContain("คุณยังไม่เคยส่งคำถาม");
  });
});
