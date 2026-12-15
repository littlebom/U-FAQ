import { describe, expect, it } from "vitest";
import { hashToken, newToken, ownsConversation } from "./ownership";

describe("conversation ownership (spec 3 §6)", () => {
  it("makes a fresh 32-byte token each time and stores only its SHA-256", () => {
    const a = newToken();
    const b = newToken();
    expect(a.token).not.toBe(b.token);
    expect(Buffer.from(a.token, "base64url")).toHaveLength(32);
    expect(a.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(a.hash).toBe(hashToken(a.token));
    expect(a.hash).not.toContain(a.token);
  });

  it("gives an account's conversation to that account only, whatever token comes with the request", () => {
    const conversation = { userId: "u1", tokenHash: null };
    expect(ownsConversation(conversation, { userId: "u1", token: null })).toBe(true);
    expect(ownsConversation(conversation, { userId: "u2", token: null })).toBe(false);
    expect(ownsConversation(conversation, { userId: null, token: "anything" })).toBe(false);
  });

  it("gives a conversation of nobody to the holder of its token who is not signed in", () => {
    const { token, hash } = newToken();
    const conversation = { userId: null, tokenHash: hash };
    expect(ownsConversation(conversation, { userId: null, token })).toBe(true);
    expect(ownsConversation(conversation, { userId: null, token: newToken().token })).toBe(false);
    expect(ownsConversation(conversation, { userId: null, token: "" })).toBe(false);
    expect(ownsConversation(conversation, { userId: null, token: null })).toBe(false);
    expect(ownsConversation(conversation, { userId: "u1", token })).toBe(false);
  });

  it("gives a conversation without an owner and without a token to no one", () => {
    expect(ownsConversation({ userId: null, tokenHash: null }, { userId: null, token: null })).toBe(false);
    expect(ownsConversation({ userId: null, tokenHash: null }, { userId: null, token: "x" })).toBe(false);
  });
});
