import { describe, expect, it } from "vitest";
import { parseQuestionRef, questionRef } from "./question-link";

const SECRET = "test-only-secret-0123456789abcdef0123";
const ID = "0b0f6f0e-0000-4000-8000-000000000001";

describe("the question link", () => {
  it("is the id, a dot and 43 URL-safe characters, the same every time", () => {
    const ref = questionRef(ID, SECRET);
    expect(ref).toMatch(new RegExp(`^${ID}\\.[A-Za-z0-9_-]{43}$`));
    expect(questionRef(ID, SECRET)).toBe(ref);
  });

  it("gives the id back for a link it made", () => {
    expect(parseQuestionRef(questionRef(ID, SECRET), SECRET)).toBe(ID);
  });

  it("refuses a wrong signature, another id, another secret, a cut link and anything that is not a link", () => {
    const ref = questionRef(ID, SECRET);
    const other = "0b0f6f0e-0000-4000-8000-000000000002";
    const signature = ref.split(".")[1];
    const flipped = `${signature.slice(0, 10)}${signature[10] === "A" ? "B" : "A"}${signature.slice(11)}`;
    expect(parseQuestionRef(`${ID}.${flipped}`, SECRET)).toBeNull();
    expect(parseQuestionRef(`${other}.${ref.split(".")[1]}`, SECRET)).toBeNull();
    expect(parseQuestionRef(ref, `${SECRET}x`)).toBeNull();
    expect(parseQuestionRef(ref.slice(0, -5), SECRET)).toBeNull();
    for (const bad of ["", ID, `${ID}.`, "warmup", `not-a-uuid.${ref.split(".")[1]}`, `${ref}.extra`]) {
      expect(parseQuestionRef(bad, SECRET), bad).toBeNull();
    }
  });

  it("refuses every other spelling of the signature that decodes to the same bytes", () => {
    const ref = questionRef(ID, SECRET);
    const last = ref.at(-1)!;
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    const same = Buffer.from(ref.split(".")[1], "base64url");
    const aliases = Array.from(alphabet)
      .filter((char) => char !== last)
      .map((char) => `${ref.slice(0, -1)}${char}`)
      .filter((alias) => Buffer.from(alias.split(".")[1], "base64url").equals(same));
    expect(aliases.length).toBeGreaterThan(0);
    for (const alias of aliases) expect(parseQuestionRef(alias, SECRET), alias).toBeNull();
  });
});
