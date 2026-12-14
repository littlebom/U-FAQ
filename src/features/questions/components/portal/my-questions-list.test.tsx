import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MyQuestionsList } from "./my-questions-list";

const row = {
  id: "11111111-1111-4111-8111-111111111111",
  number: 42,
  title: "ขอเปลี่ยนกลุ่มเรียนวิชาภาษาอังกฤษพื้นฐาน",
  locale: "th" as const,
  status: "ANSWERED" as const,
  createdAt: "2026-12-14T19:40:00.000Z",
  answeredAt: "2026-12-14T19:50:00.000Z",
};

describe("the table of My questions", () => {
  it("keeps the subject column wide enough on a phone: the table scrolls instead of breaking Thai words apart", () => {
    const html = renderToStaticMarkup(<MyQuestionsList rows={[row]} locale="th" />);
    const cell = /<td([^>]*)><a[^>]*data-testid="myq-row-42"/.exec(html);
    expect(cell?.[1]).toContain("min-w-[14rem]");
    // `anywhere` lets a table shrink a cell to one character; `break-word` breaks a long word only when it must.
    expect(html).not.toContain("[overflow-wrap:anywhere]");
    expect(html).toContain("[overflow-wrap:break-word]");
  });
});
