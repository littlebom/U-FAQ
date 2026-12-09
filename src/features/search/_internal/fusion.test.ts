import { describe, expect, it } from "vitest";
import { fuseRanks } from "./fusion";

describe("fuseRanks (Reciprocal Rank Fusion, spec §8 step 4)", () => {
  it("adds 1 / (60 + rank) from each list", () => {
    expect(fuseRanks([["a", "b"]])).toEqual([
      { id: "a", score: 1 / 61 },
      { id: "b", score: 1 / 62 },
    ]);
  });

  it("ranks an id found in both lists first", () => {
    expect(fuseRanks([["a", "b"], ["b", "c"]]).map((r) => r.id)).toEqual(["b", "a", "c"]);
    expect(fuseRanks([["a", "b"], ["b", "c"]])[0].score).toBeCloseTo(1 / 62 + 1 / 61);
  });

  it("keeps the order of first appearance for equal scores, and counts an id once per list", () => {
    expect(fuseRanks([["a"], ["b"]]).map((r) => r.id)).toEqual(["a", "b"]);
    expect(fuseRanks([["a", "a"]])).toEqual([{ id: "a", score: 1 / 61 }]);
    expect(fuseRanks([[], []])).toEqual([]);
  });
});
