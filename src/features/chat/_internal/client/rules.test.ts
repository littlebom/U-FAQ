import { describe, expect, it } from "vitest";
import { afterLoad, focusOnReady, revertsMark } from "./rules";

const ID = "0b0f6f0e-0000-4000-8000-000000000001";
const view = { id: ID, locale: "th" as const, turns: [], full: true };

describe("loading the tab's conversation", () => {
  it("takes the conversation the server returned", () => {
    expect(afterLoad({ id: ID, token: "tok" }, { ok: true, data: view }, "th")).toEqual({ clear: false, view, token: "tok" });
  });

  it("forgets the stored conversation only when the server says it does not exist", () => {
    expect(afterLoad({ id: ID, token: "tok" }, { ok: false, code: "NOT_FOUND" }, "th")).toEqual({ clear: true, view: null, token: null });
  });

  it("keeps the id and the token after any other failure, so the next message continues the same conversation", () => {
    for (const code of ["NETWORK", "UNKNOWN", "INTERNAL_ERROR", "RATE_LIMITED", "LIMIT_UNAVAILABLE"]) {
      expect(afterLoad({ id: ID, token: "tok" }, { ok: false, code }, "en"), code).toEqual({
        clear: false,
        view: { id: ID, locale: "en", turns: [], full: false },
        token: "tok",
      });
    }
    expect(afterLoad({ id: ID, token: null }, { ok: false, code: "NETWORK" }, "th").token).toBeNull();
  });
});

describe("a mark that did not reach the server", () => {
  it("is taken back only while it is still the turn's mark", () => {
    expect(revertsMark("UP", "UP")).toBe(true);
    expect(revertsMark(null, null)).toBe(true);
    expect(revertsMark("DOWN", "UP")).toBe(false); // a newer choice
    expect(revertsMark(null, "UP")).toBe(false);
  });
});

describe("the message box takes the focus", () => {
  it("in the panel, when the conversation is loaded and after every answer or refusal", () => {
    expect(focusOnReady("panel", "loading", "ready")).toBe(true);
    expect(focusOnReady("panel", "sending", "ready")).toBe(true);
  });

  it("on the page, after a send only: no jump when the page opens", () => {
    expect(focusOnReady("page", "loading", "ready")).toBe(false);
    expect(focusOnReady("page", "sending", "ready")).toBe(true);
  });

  it("never while nothing can be typed, and never without a change", () => {
    for (const variant of ["panel", "page"] as const) {
      expect(focusOnReady(variant, "ready", "sending")).toBe(false);
      expect(focusOnReady(variant, "ready", "loading")).toBe(false);
      expect(focusOnReady(variant, "ready", "ready")).toBe(false);
    }
  });
});
