import { afterEach, describe, expect, it, vi } from "vitest";
import { adminFetch, ApiCallError, errorKey } from "./api";

afterEach(() => {
  vi.unstubAllGlobals();
});

function stubFetch(response: Response | Error) {
  const fetchMock = vi.fn(async () => {
    if (response instanceof Error) throw response;
    return response;
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("adminFetch", () => {
  it("sends JSON and returns the data of a successful answer", async () => {
    const fetchMock = stubFetch(Response.json({ success: true, data: { id: "1" } }, { status: 201 }));
    expect(await adminFetch("POST", "/api/v1/admin/categories", { slug: "a" })).toEqual({ id: "1" });
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/admin/categories", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: '{"slug":"a"}',
    });
  });

  it("sends no body and no content type without one", async () => {
    const fetchMock = stubFetch(Response.json({ success: true, data: [] }));
    await adminFetch("GET", "/api/v1/admin/categories");
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/admin/categories", { method: "GET", headers: undefined, body: undefined });
  });

  it("returns undefined for an answer without data", async () => {
    stubFetch(Response.json({ success: true }));
    expect(await adminFetch("DELETE", "/api/v1/admin/categories/1")).toBeUndefined();
  });

  it("throws ApiCallError with the API's code and status", async () => {
    stubFetch(Response.json({ success: false, error: { code: "SLUG_TAKEN", message: "x" } }, { status: 409 }));
    await expect(adminFetch("POST", "/x", {})).rejects.toMatchObject({ name: "ApiCallError", code: "SLUG_TAKEN", status: 409 });
  });

  it("throws NETWORK when the request fails and UNKNOWN when the answer is not the API's JSON", async () => {
    stubFetch(new TypeError("failed to fetch"));
    await expect(adminFetch("GET", "/x")).rejects.toMatchObject({ code: "NETWORK", status: 0 });
    stubFetch(new Response("<html>", { status: 502 }));
    await expect(adminFetch("GET", "/x")).rejects.toMatchObject({ code: "UNKNOWN", status: 502 });
  });
});

describe("errorKey", () => {
  it("maps the API's codes to message keys, and anything else to the generic one", () => {
    expect(errorKey(new ApiCallError("SLUG_TAKEN", 409))).toBe("content.error.slugTaken");
    expect(errorKey(new ApiCallError("EN_NEEDS_TH_PUBLISHED", 422))).toBe("content.error.enNeedsTh");
    expect(errorKey(new ApiCallError("UNAUTHORIZED", 401))).toBe("content.error.forbidden");
    expect(errorKey(new ApiCallError("SAVE_CONFLICT", 409))).toBe("content.error.saveConflict");
    expect(errorKey(new ApiCallError("BAD_REQUEST", 400))).toBe("content.error.badRequest");
    expect(errorKey(new ApiCallError("SOMETHING_NEW", 500))).toBe("content.error.generic");
    expect(errorKey(new Error("boom"))).toBe("content.error.generic");
  });

  it("has a message for each translation-draft error", () => {
    expect(errorKey(new ApiCallError("QUEUE_UNAVAILABLE", 503))).toBe("content.error.queueUnavailable");
    expect(errorKey(new ApiCallError("TH_CONTENT_REQUIRED", 422))).toBe("content.error.thContentRequired");
    expect(errorKey(new ApiCallError("EN_PUBLISHED", 409))).toBe("content.error.enPublished");
    expect(errorKey(new ApiCallError("EN_EXISTS", 409))).toBe("content.error.enExists");
    expect(errorKey(new ApiCallError("AI_DRAFT_NEEDS_REVIEW", 422))).toBe("content.error.aiDraftNeedsReview");
  });

  it("has a message for the convert route's refusals (a form seeded from a question)", () => {
    expect(errorKey(new ApiCallError("ALREADY_CONVERTED", 409))).toBe("content.error.alreadyConverted");
    expect(errorKey(new ApiCallError("QUESTION_CONFLICT", 409))).toBe("content.error.saveConflict");
  });
});
