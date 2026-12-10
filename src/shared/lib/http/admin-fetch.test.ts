import { afterEach, describe, expect, it, vi } from "vitest";
import { adminFetch, ApiCallError, apiErrorCode } from "./admin-fetch";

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
  it("sends a PUT with a JSON body and returns the data", async () => {
    const fetchMock = stubFetch(Response.json({ success: true, data: { saved: true } }));
    expect(await adminFetch("PUT", "/api/v1/admin/settings", { a: 1 })).toEqual({ saved: true });
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/admin/settings", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: '{"a":1}',
    });
  });

  it("throws ApiCallError with the API's code and status", async () => {
    stubFetch(Response.json({ success: false, error: { code: "LAST_ADMIN", message: "x" } }, { status: 409 }));
    await expect(adminFetch("PATCH", "/api/v1/admin/users/1", {})).rejects.toMatchObject({ code: "LAST_ADMIN", status: 409 });
  });

  it("throws NETWORK when the request never arrives", async () => {
    stubFetch(new TypeError("fetch failed"));
    await expect(adminFetch("GET", "/api/v1/admin/users")).rejects.toMatchObject({ code: "NETWORK", status: 0 });
  });
});

describe("apiErrorCode", () => {
  it("is the code of an ApiCallError, and UNKNOWN for anything else", () => {
    expect(apiErrorCode(new ApiCallError("USER_EXISTS", 409))).toBe("USER_EXISTS");
    expect(apiErrorCode(new Error("boom"))).toBe("UNKNOWN");
    expect(apiErrorCode(undefined)).toBe("UNKNOWN");
  });
});
