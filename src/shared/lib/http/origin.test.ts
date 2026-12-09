import { describe, expect, it } from "vitest";
import { assertSameOrigin } from "./origin";

const req = (origin?: string) =>
  new Request("http://localhost:3000/api/v1/account", { method: "PATCH", headers: origin ? { origin } : {} });

describe("assertSameOrigin", () => {
  it("accepts the app's own origin, ignoring a trailing path in APP_URL", () => {
    expect(() => assertSameOrigin(req("http://localhost:3000"), "http://localhost:3000/")).not.toThrow();
  });

  it("refuses another origin and a missing Origin header with 403", () => {
    expect(() => assertSameOrigin(req("https://evil.example"), "http://localhost:3000")).toThrow(
      expect.objectContaining({ statusCode: 403 }),
    );
    expect(() => assertSameOrigin(req(), "http://localhost:3000")).toThrow(expect.objectContaining({ statusCode: 403 }));
  });
});
