import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

/** SHA-256 of a conversation token, as 64 hex characters: the only form the database holds. */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** A new conversation token (32 random bytes) and its hash. The token goes to the browser once and is never stored. */
export function newToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: hashToken(token) };
}

function tokenMatches(token: string | null, hash: string | null): boolean {
  if (!token || !hash) return false;
  const given = Buffer.from(hashToken(token), "hex");
  const stored = Buffer.from(hash, "hex");
  return given.length === stored.length && timingSafeEqual(given, stored);
}

/**
 * Spec 3 §6: an account's conversation belongs to that account and to no token; a conversation of nobody belongs to
 * the holder of its token, and only while they are not signed in.
 */
export function ownsConversation(conversation: { userId: string | null; tokenHash: string | null }, caller: { userId: string | null; token: string | null }): boolean {
  if (conversation.userId !== null) return caller.userId === conversation.userId;
  return caller.userId === null && tokenMatches(caller.token, conversation.tokenHash);
}
