import { createHmac, timingSafeEqual } from "node:crypto";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const sign = (id: string, secret: string): Buffer => createHmac("sha256", secret).update(`question-link:${id}`).digest();

/**
 * `<id>.<signature>`: the last path segment of a question's own link (spec 2 §6). The signature is the HMAC-SHA256
 * (32 bytes, base64url) of the id under the app secret, so the same link can be made again for every email and no
 * token is stored. Changing the secret voids every link.
 */
export function questionRef(id: string, secret: string): string {
  return `${id}.${sign(id, secret).toString("base64url")}`;
}

/** The question id of a link this app made, or null. The signatures are compared in constant time. */
export function parseQuestionRef(ref: string, secret: string): string | null {
  const parts = ref.split(".");
  if (parts.length !== 2) return null;
  const [id, signature] = parts;
  if (!UUID.test(id) || !/^[A-Za-z0-9_-]{43}$/.test(signature)) return null;
  const given = Buffer.from(signature, "base64url");
  // Only the canonical spelling: the unused low bits of the last character would let four strings mean one signature.
  if (given.toString("base64url") !== signature) return null;
  const expected = sign(id, secret);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  return id;
}
