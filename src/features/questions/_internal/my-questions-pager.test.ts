import { describe, expect, it } from "vitest";
import { myQuestionsView } from "./my-questions-pager";

describe("myQuestionsView", () => {
  it("shows the empty state only when the account has no question at all", () => {
    expect(myQuestionsView({ page: 1, total: 0, totalPages: 1 })).toEqual({ empty: true, redirectTo: null });
    expect(myQuestionsView({ page: 1, total: 3, totalPages: 1 })).toEqual({ empty: false, redirectTo: null });
    expect(myQuestionsView({ page: 2, total: 21, totalPages: 2 })).toEqual({ empty: false, redirectTo: null });
  });

  it("sends a page beyond the last one to the last page", () => {
    expect(myQuestionsView({ page: 5, total: 21, totalPages: 2 })).toEqual({ empty: false, redirectTo: 2 });
    expect(myQuestionsView({ page: 3, total: 3, totalPages: 1 })).toEqual({ empty: false, redirectTo: 1 });
    expect(myQuestionsView({ page: 2, total: 0, totalPages: 1 })).toEqual({ empty: true, redirectTo: 1 });
  });
});
