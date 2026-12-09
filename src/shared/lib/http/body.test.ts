import { describe, expect, it } from "vitest";
import { readJson } from "./body";

const post = (body: string) =>
  new Request("http://localhost/x", { method: "POST", body, headers: { "content-type": "application/json" } });

describe("readJson", () => {
  it("returns the parsed body", async () => {
    expect(await readJson(post('{"a":1}'))).toEqual({ a: 1 });
  });

  it("throws 400 BAD_REQUEST for a malformed or an empty body", async () => {
    await expect(readJson(post("{nope"))).rejects.toMatchObject({ statusCode: 400, code: "BAD_REQUEST" });
    await expect(readJson(post(""))).rejects.toMatchObject({ statusCode: 400, code: "BAD_REQUEST" });
  });
});
