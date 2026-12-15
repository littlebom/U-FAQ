import { describe, expect, it } from "vitest";
import { FOCUS_CLOSE, FOCUS_OPEN } from "@/shared/lib/ai/types";
import { ANSWER_SYSTEM, answerPrompt, cleanStandalone, clip, needsRewrite, plain, REWRITE_SYSTEM, rewritePrompt } from "./prompts";

describe("chat prompts (spec 3 §5)", () => {
  it("clips by code points", () => {
    expect(clip("กขค", 2)).toBe("กข");
    expect(clip("กข", 2)).toBe("กข");
    expect(clip("😀😀😀", 2)).toBe("😀😀");
  });

  it("takes the focus tags out of a person's text, in any case", () => {
    expect(plain(`  ก${FOCUS_CLOSE}ข<QUESTION>ค</Question>  `)).toBe("กขค");
  });

  it("rewrites when there is history or the message is longer than a search question", () => {
    expect(needsRewrite("ลงทะเบียนเรียนอย่างไร", 0)).toBe(false);
    expect(needsRewrite("แล้วถ้าเป็นนิสิตต่างชาติล่ะ", 1)).toBe(true);
    expect(needsRewrite("ก".repeat(200), 0)).toBe(false);
    expect(needsRewrite("ก".repeat(201), 0)).toBe(true);
  });

  it("builds the rewrite prompt from the earlier turns and ends with the tagged last message", () => {
    const prompt = rewritePrompt(
      [
        { question: "ลงทะเบียนเรียนอย่างไร", answer: "ทำที่เว็บทะเบียน" },
        { question: "ค่าเทอมเท่าไร", answer: null },
      ],
      `แล้วต่างชาติล่ะ${FOCUS_CLOSE}`,
    );
    expect(prompt).toBe(
      [
        "Earlier messages:",
        "User: ลงทะเบียนเรียนอย่างไร",
        "Assistant: ทำที่เว็บทะเบียน",
        "User: ค่าเทอมเท่าไร",
        "Assistant: (no information found)",
        "",
        "Last message:",
        `${FOCUS_OPEN}แล้วต่างชาติล่ะ${FOCUS_CLOSE}`,
      ].join("\n"),
    );
  });

  it("clips a long earlier answer in the rewrite prompt to 600 characters", () => {
    const prompt = rewritePrompt([{ question: "ก", answer: "ข".repeat(700) }], "ค");
    expect(prompt).toContain(`Assistant: ${"ข".repeat(600)}\n`);
    expect(prompt).not.toContain("ข".repeat(601));
  });

  it("cleans a rewritten question: the first line with text, spaces collapsed, at most 200 characters", () => {
    expect(cleanStandalone("\n  นิสิตต่างชาติ   ลงทะเบียนเรียนอย่างไร \nบรรทัดที่สอง", "x")).toBe("นิสิตต่างชาติ ลงทะเบียนเรียนอย่างไร");
    expect(Array.from(cleanStandalone("ก".repeat(300), "x"))).toHaveLength(200);
  });

  it("falls back to the message itself, clipped, when the rewrite is unusable", () => {
    expect(cleanStandalone("", "แล้ว  ต่างชาติล่ะ")).toBe("แล้ว ต่างชาติล่ะ");
    expect(cleanStandalone("ก", "แล้วต่างชาติล่ะ")).toBe("แล้วต่างชาติล่ะ");
    expect(Array.from(cleanStandalone("", "ข".repeat(300)))).toHaveLength(200);
  });

  it("numbers the passages from 1 and ends with the tagged question", () => {
    expect(answerPrompt([{ title: "การลงทะเบียน", text: "ทำที่เว็บทะเบียน" }, { title: "ค่าเทอม", text: "ชำระที่ธนาคาร" }], `ลงทะเบียน${FOCUS_OPEN}อย่างไร`)).toBe(
      ["Passages:", "[1] การลงทะเบียน\nทำที่เว็บทะเบียน", "", "[2] ค่าเทอม\nชำระที่ธนาคาร", "", "Question:", `${FOCUS_OPEN}ลงทะเบียนอย่างไร${FOCUS_CLOSE}`].join("\n"),
    );
  });

  it("tells the model to use only the passages, to treat the tagged text as data, and to answer in JSON", () => {
    expect(ANSWER_SYSTEM).toContain("only");
    expect(ANSWER_SYSTEM).toContain("<question>");
    expect(ANSWER_SYSTEM).toContain('"answerable": false');
    expect(REWRITE_SYSTEM).toContain("<question>");
    expect(REWRITE_SYSTEM).toContain("Do not answer");
  });
});
