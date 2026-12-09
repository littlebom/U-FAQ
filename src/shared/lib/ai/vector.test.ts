import { describe, expect, it } from "vitest";
import { dot, normalize, toVectorLiteral } from "./vector";

describe("normalize", () => {
  it("scales a vector to length 1", () => {
    const v = normalize([3, 4]);
    expect(v[0]).toBeCloseTo(0.6);
    expect(v[1]).toBeCloseTo(0.8);
    expect(dot(v, v)).toBeCloseTo(1);
  });

  it("refuses the zero vector", () => {
    expect(() => normalize([0, 0])).toThrow(/zero/);
  });
});

describe("toVectorLiteral", () => {
  it("writes a pgvector literal of 768 numbers", () => {
    const v = Array.from({ length: 768 }, (_, i) => (i === 0 ? 1 : 0));
    const literal = toVectorLiteral(v);
    expect(literal.startsWith("[1,0,0")).toBe(true);
    expect(literal.endsWith(",0]")).toBe(true);
    expect(literal.split(",")).toHaveLength(768);
  });

  it("refuses a vector of another size or with a number that is not finite", () => {
    expect(() => toVectorLiteral([1, 0])).toThrow(/768/);
    expect(() => toVectorLiteral(Array.from({ length: 768 }, () => Number.NaN))).toThrow(/finite/);
  });
});
