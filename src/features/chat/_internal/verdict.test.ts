import { describe, expect, it } from "vitest";
import { judge } from "./verdict";

const reply = (value: unknown) => JSON.stringify(value);

describe("judge (spec 3 §5 step 6)", () => {
  it("shows an answer that cites a passage it was given", () => {
    expect(judge(reply({ answerable: true, answer: "  ทำที่เว็บทะเบียน  ", sources: [1, 3] }), 6)).toEqual({ outcome: "ANSWERED", answer: "ทำที่เว็บทะเบียน", sources: [1, 3] });
  });

  it("takes NUL characters out of an answer: the database cannot store them", () => {
    expect(judge(reply({ answerable: true, answer: "ก\u0000ข", sources: [1] }), 6)).toEqual({ outcome: "ANSWERED", answer: "กข", sources: [1] });
    expect(judge(reply({ answerable: true, answer: "\u0000 \u0000", sources: [1] }), 6)).toEqual({ outcome: "ERROR" });
  });

  it("drops numbers that are not passages, and repeats, and keeps the rest", () => {
    expect(judge(reply({ answerable: true, answer: "ก", sources: [3, 0, 7, 3, 1.5, -1, 1] }), 6)).toEqual({ outcome: "ANSWERED", answer: "ก", sources: [3, 1] });
  });

  it("is NO_ANSWER when the model says it cannot answer, whatever else it wrote", () => {
    expect(judge(reply({ answerable: false, answer: "", sources: [] }), 6)).toEqual({ outcome: "NO_ANSWER" });
    expect(judge(reply({ answerable: false, answer: "ลองถามเจ้าหน้าที่", sources: [1] }), 6)).toEqual({ outcome: "NO_ANSWER" });
    expect(judge(reply({ answerable: false }), 6)).toEqual({ outcome: "NO_ANSWER" });
  });

  it("is NO_ANSWER when an answer cites nothing it was given", () => {
    expect(judge(reply({ answerable: true, answer: "ตอบเอง", sources: [] }), 6)).toEqual({ outcome: "NO_ANSWER" });
    expect(judge(reply({ answerable: true, answer: "ตอบเอง" }), 6)).toEqual({ outcome: "NO_ANSWER" });
    expect(judge(reply({ answerable: true, answer: "ตอบเอง", sources: [7, 9] }), 6)).toEqual({ outcome: "NO_ANSWER" });
    expect(judge(reply({ answerable: true, answer: "", sources: [] }), 6)).toEqual({ outcome: "NO_ANSWER" });
  });

  it("is ERROR for an empty or over-long answer that does cite a passage", () => {
    expect(judge(reply({ answerable: true, answer: "   ", sources: [1] }), 6)).toEqual({ outcome: "ERROR" });
    expect(judge(reply({ answerable: true, sources: [1] }), 6)).toEqual({ outcome: "ERROR" });
    expect(judge(reply({ answerable: true, answer: "ก".repeat(4001), sources: [1] }), 6)).toEqual({ outcome: "ERROR" });
    expect(judge(reply({ answerable: true, answer: "ก".repeat(4000), sources: [1] }), 6).outcome).toBe("ANSWERED");
  });

  it("is ERROR for text that is not the JSON object asked for", () => {
    for (const raw of ["", "ทำที่เว็บทะเบียน", "[1,2]", "null", '{"answer":"ก","sources":[1]}', '{"answerable":"yes","answer":"ก","sources":[1]}', '{"answerable":true,"answer":5,"sources":[1]}', '{"answerable":true,"answer":"ก","sources":"1"}']) {
      expect(judge(raw, 6), raw).toEqual({ outcome: "ERROR" });
    }
  });

  it("reads a JSON object inside a code fence", () => {
    expect(judge('```json\n{"answerable":true,"answer":"ก","sources":[2]}\n```', 6)).toEqual({ outcome: "ANSWERED", answer: "ก", sources: [2] });
  });
});
