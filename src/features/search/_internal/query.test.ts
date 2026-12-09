import { describe, expect, it } from "vitest";
import { normalizeQuery } from "./query";

describe("normalizeQuery (spec §8 step 1)", () => {
  it("trims and collapses spaces", () => {
    expect(normalizeQuery("  ลืม   รหัสผ่าน \n")).toEqual({ ok: true, query: "ลืม รหัสผ่าน" });
  });

  it("needs 2 to 200 characters, counted as code points", () => {
    expect(normalizeQuery(" ก ")).toEqual({ ok: false, reason: "short" });
    expect(normalizeQuery("กา")).toEqual({ ok: true, query: "กา" });
    expect(normalizeQuery("ก".repeat(200))).toMatchObject({ ok: true });
    expect(normalizeQuery("ก".repeat(201))).toEqual({ ok: false, reason: "long" });
  });
});
