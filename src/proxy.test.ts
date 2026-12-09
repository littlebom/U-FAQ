import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { proxy } from "./proxy";

function request(headers: Record<string, string>) {
  return new NextRequest("http://localhost:3000/", { headers });
}

describe("proxy", () => {
  it("sends / to the language of the cookie", () => {
    const res = proxy(request({ cookie: "NEXT_LOCALE=en", "accept-language": "th" }));
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://localhost:3000/en");
  });

  it("sends / to the language of Accept-Language when there is no cookie", () => {
    expect(proxy(request({ "accept-language": "en-US,en;q=0.9" })).headers.get("location")).toBe("http://localhost:3000/en");
  });

  it("sends / to Thai by default", () => {
    expect(proxy(request({})).headers.get("location")).toBe("http://localhost:3000/th");
  });
});
