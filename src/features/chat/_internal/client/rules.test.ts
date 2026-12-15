import { describe, expect, it } from "vitest";
import { afterLoad, closesOnKey, closesOnLinkClick, focusOnReady, isTypingField, revertsMark, scrollsPage } from "./rules";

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

describe("an arriving answer leaves the focus where the person is typing", () => {
  it("counts an input, a textarea, a select and a contenteditable as a field being typed in", () => {
    for (const tagName of ["INPUT", "TEXTAREA", "SELECT"]) expect(isTypingField({ tagName }), tagName).toBe(true);
    expect(isTypingField({ tagName: "DIV", isContentEditable: true })).toBe(true);
  });

  it("does not count a link, a button, the page itself or nothing", () => {
    for (const tagName of ["A", "BUTTON", "BODY", "DIV"]) expect(isTypingField({ tagName, isContentEditable: false }), tagName).toBe(false);
    expect(isTypingField(null)).toBe(false);
  });
});

describe("Escape closes the panel", () => {
  it("when it is a plain Escape", () => {
    expect(closesOnKey({ key: "Escape", isComposing: false, keyCode: 27 })).toBe(true);
  });

  it("never while a composition is open, also on Safari, which ends one with keyCode 229", () => {
    expect(closesOnKey({ key: "Escape", isComposing: true, keyCode: 27 })).toBe(false);
    expect(closesOnKey({ key: "Escape", isComposing: false, keyCode: 229 })).toBe(false);
  });

  it("never on another key", () => {
    expect(closesOnKey({ key: "Enter", isComposing: false, keyCode: 13 })).toBe(false);
  });
});

describe("the chat page scrolls to the newest message", () => {
  it("after a send and when its answer or refusal arrives", () => {
    expect(scrollsPage("ready", "sending")).toBe(true);
    expect(scrollsPage("sending", "ready")).toBe(true);
  });

  it("never when the page opens or loads its conversation, nor without a change", () => {
    expect(scrollsPage("loading", "ready")).toBe(false);
    expect(scrollsPage("loading", "loading")).toBe(false);
    expect(scrollsPage("ready", "ready")).toBe(false);
  });
});

describe("a link inside the panel closes it", () => {
  const plain = { button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false };

  it("closes on a plain primary click of a link that opens in the same tab", () => {
    expect(closesOnLinkClick(plain, { target: "" })).toBe(true);
    expect(closesOnLinkClick(plain, { target: "_self" })).toBe(true);
  });

  it("closes even though next/link has already prevented the default navigation", () => {
    // The rule does not look at defaultPrevented: next/link prevents it on every plain local click.
    expect(closesOnLinkClick({ ...plain, defaultPrevented: true } as typeof plain, { target: "" })).toBe(true);
  });

  it("stays open for a click that opens another tab or window", () => {
    for (const key of ["metaKey", "ctrlKey", "shiftKey", "altKey"] as const) expect(closesOnLinkClick({ ...plain, [key]: true }, { target: "" })).toBe(false);
    expect(closesOnLinkClick({ ...plain, button: 1 }, { target: "" })).toBe(false);
    expect(closesOnLinkClick(plain, { target: "_blank" })).toBe(false);
  });

  it("stays open for a click outside a link", () => {
    expect(closesOnLinkClick(plain, null)).toBe(false);
  });
});
