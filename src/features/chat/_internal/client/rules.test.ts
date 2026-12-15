import { describe, expect, it } from "vitest";
import { initialChatState, type ChatState } from "./state";
import { afterLoad, canStartOver, closesOnKey, closesOnLinkClick, focusOnReady, isComposing, isTypingField, opensInThisTab, revertsMark, scrollsPage, tabCycle } from "./rules";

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

/** A link as the rules see it: its target and its attributes. */
const link = (attributes: { target?: string; href?: string; download?: string } = {}) => ({
  target: attributes.target ?? "",
  getAttribute: (name: string) => (name === "href" ? (attributes.href ?? "/th/a/x") : name === "download" ? (attributes.download ?? null) : null),
});
const plain = { button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false };

describe("a click on a link opens it in this tab", () => {
  it("for a plain primary click on a link without a target", () => {
    expect(opensInThisTab(plain, link())).toBe(true);
    expect(opensInThisTab(plain, link({ target: "_self" }))).toBe(true);
  });

  it("not for a modified or middle click, a _blank link or a download", () => {
    for (const key of ["metaKey", "ctrlKey", "shiftKey", "altKey"] as const) expect(opensInThisTab({ ...plain, [key]: true }, link()), key).toBe(false);
    expect(opensInThisTab({ ...plain, button: 1 }, link())).toBe(false);
    expect(opensInThisTab(plain, link({ target: "_blank" }))).toBe(false);
    expect(opensInThisTab(plain, link({ download: "" }))).toBe(false);
    expect(opensInThisTab(plain, null)).toBe(false);
  });
});

describe("a link inside the panel closes it", () => {
  it("closes on a plain primary click of a link that opens in the same tab", () => {
    expect(closesOnLinkClick(plain, link())).toBe(true);
    expect(closesOnLinkClick(plain, link({ target: "_self" }))).toBe(true);
  });

  it("stays open for a click that opens another tab or window", () => {
    for (const key of ["metaKey", "ctrlKey", "shiftKey", "altKey"] as const) expect(closesOnLinkClick({ ...plain, [key]: true }, link())).toBe(false);
    expect(closesOnLinkClick({ ...plain, button: 1 }, link())).toBe(false);
    expect(closesOnLinkClick(plain, link({ target: "_blank" }))).toBe(false);
  });

  it("stays open for a download, a link to a place in the page, a mail or a phone link", () => {
    expect(closesOnLinkClick(plain, link({ download: "" }))).toBe(false);
    expect(closesOnLinkClick(plain, link({ download: "answer.txt" }))).toBe(false);
    expect(closesOnLinkClick(plain, link({ href: "#top" }))).toBe(false);
    expect(closesOnLinkClick(plain, link({ href: "mailto:help@example.com" }))).toBe(false);
    expect(closesOnLinkClick(plain, link({ href: "TEL:+6621234567" }))).toBe(false);
  });

  it("stays open for a click outside a link", () => {
    expect(closesOnLinkClick(plain, null)).toBe(false);
  });
});

describe("a composition in progress", () => {
  it("is one whose key event says so, or Safari's keyCode 229", () => {
    expect(isComposing({ isComposing: true, keyCode: 13 })).toBe(true);
    expect(isComposing({ isComposing: false, keyCode: 229 })).toBe(true);
    expect(isComposing({ isComposing: false, keyCode: 13 })).toBe(false);
  });
});

describe("Tab inside the full-screen panel", () => {
  it("goes from the last element to the first, and with Shift from the first to the last", () => {
    expect(tabCycle(4, 3, false)).toBe(0);
    expect(tabCycle(4, 0, true)).toBe(3);
  });

  it("brings a focus that is outside the panel back into it", () => {
    expect(tabCycle(4, -1, false)).toBe(0);
    expect(tabCycle(4, -1, true)).toBe(3);
  });

  it("leaves every other move to the browser", () => {
    expect(tabCycle(4, 1, false)).toBeNull();
    expect(tabCycle(4, 2, true)).toBeNull();
    expect(tabCycle(0, -1, false)).toBeNull();
  });
});

describe("the button that starts a new conversation", () => {
  const ready: ChatState = { ...initialChatState, phase: "ready" };
  const turn = { id: "t", question: "q", outcome: "ANSWERED" as const, answer: "a", sources: [], feedback: null, createdAt: "2026-12-15T03:00:00.000Z" };

  it("is there once the conversation has a turn and nothing is being sent", () => {
    expect(canStartOver({ ...ready, turns: [turn] })).toBe(true);
    expect(canStartOver({ ...ready, turns: [turn], problem: { kind: "budget" } })).toBe(true);
  });

  it("is not there without a turn, while sending or loading, nor when the full notice already offers it", () => {
    expect(canStartOver(ready)).toBe(false);
    expect(canStartOver({ ...ready, turns: [turn], phase: "sending", pending: "x" })).toBe(false);
    expect(canStartOver({ ...initialChatState, turns: [turn] })).toBe(false);
    expect(canStartOver({ ...ready, turns: [turn], full: true })).toBe(false);
  });
});
