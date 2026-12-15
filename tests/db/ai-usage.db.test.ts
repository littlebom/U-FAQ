import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { getAi } from "@/shared/lib/ai/provider";
import { prisma } from "@/shared/lib/infra/prisma";

beforeEach(async () => {
  await prisma.$executeRawUnsafe(`TRUNCATE "ai_usage"`);
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("AI usage (spec §8)", () => {
  it("writes one ai_usage row per call with the feature, the model and the tokens", async () => {
    await getAi().embed(["หนึ่ง", "สอง"], "document");
    await getAi().embed(["คำค้น"], "query");
    await getAi().generateText({ system: "s", prompt: "p" });
    await getAi().generateText({ system: "s", prompt: "p", feature: "CHAT" });
    const rows = await prisma.aiUsage.findMany({ orderBy: { feature: "asc" }, select: { feature: true, model: true, inputTokens: true, outputTokens: true } });
    expect(rows).toEqual([
      { feature: "EMBED_DOCUMENT", model: "fake-embedding", inputTokens: 0, outputTokens: 0 },
      { feature: "EMBED_QUERY", model: "fake-embedding", inputTokens: 0, outputTokens: 0 },
      { feature: "TRANSLATE", model: "fake-text", inputTokens: 2, outputTokens: 8 },
      { feature: "CHAT", model: "fake-text", inputTokens: 2, outputTokens: 8 },
    ]);
  });
});
