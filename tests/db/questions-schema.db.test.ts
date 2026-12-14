import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/shared/lib/infra/prisma";
import { resetContent } from "./content-helpers";

beforeEach(resetContent);

afterAll(async () => {
  await prisma.$disconnect();
});

const person = (email: string, role: "USER" | "STAFF" | "SUPERVISOR" = "USER") =>
  prisma.user.create({ data: { email, name: email.split("@")[0], role, emailVerified: true } });

const ask = (data: { userId?: string; assignedToId?: string; assignedById?: string; answeredById?: string; closedById?: string } = {}) =>
  prisma.question.create({
    data: { status: "OPEN", locale: "th", title: "ขอใบรับรองได้ที่ไหน", body: "ต้องใช้เอกสารอะไรบ้าง", askerName: "สมชาย", askerEmail: "asker@example.com", ...data },
  });

describe("question tables (spec 2 §4)", () => {
  it("numbers questions one after another and starts with no email sent", async () => {
    const first = await ask();
    const second = await ask();
    expect(second.number).toBe(first.number + 1);
    expect(first).toMatchObject({ answerEmailStatus: "NONE", userId: null, answerHtml: null, verifiedAt: null });
  });

  it("deletes a question, its attachments and its events with the asker's account", async () => {
    const asker = await person("asker@example.com");
    const question = await ask({ userId: asker.id });
    await prisma.questionAttachment.create({
      data: { questionId: question.id, fileName: "a.pdf", mimeType: "application/pdf", size: 10, storageKey: "0b0f6f0e-0000-4000-8000-000000000001" },
    });
    await prisma.questionEvent.create({ data: { questionId: question.id, type: "CREATED" } });

    await prisma.user.delete({ where: { id: asker.id } });

    expect(await prisma.question.count()).toBe(0);
    expect(await prisma.questionAttachment.count()).toBe(0);
    expect(await prisma.questionEvent.count()).toBe(0);
  });

  it("keeps a question when a staff account is deleted, with the columns that named it emptied", async () => {
    const staff = await person("staff@example.com", "STAFF");
    const head = await person("head@example.com", "SUPERVISOR");
    const question = await ask({ assignedToId: staff.id, assignedById: head.id, answeredById: staff.id, closedById: head.id });
    await prisma.questionEvent.create({ data: { questionId: question.id, type: "ASSIGNED", actorId: head.id } });

    await prisma.user.deleteMany({ where: { id: { in: [staff.id, head.id] } } });

    expect(await prisma.question.findUniqueOrThrow({ where: { id: question.id } })).toMatchObject({
      assignedToId: null,
      assignedById: null,
      answeredById: null,
      closedById: null,
    });
    expect(await prisma.questionEvent.findFirstOrThrow()).toMatchObject({ type: "ASSIGNED", actorId: null });
  });

  it("refuses two attachments with one storage key", async () => {
    const question = await ask();
    const file = { questionId: question.id, fileName: "a.png", mimeType: "image/png", size: 1, storageKey: "0b0f6f0e-0000-4000-8000-000000000002" };
    await prisma.questionAttachment.create({ data: file });
    await expect(prisma.questionAttachment.create({ data: file })).rejects.toMatchObject({ code: "P2002" });
  });

  it("keeps the FAQ made from a question when the question is deleted", async () => {
    const question = await ask();
    const article = await prisma.article.create({ data: { type: "FAQ", sourceQuestionId: question.id } });
    expect((await prisma.question.findUniqueOrThrow({ where: { id: question.id }, include: { articles: true } })).articles).toHaveLength(1);

    await prisma.question.delete({ where: { id: question.id } });

    expect(await prisma.article.findUniqueOrThrow({ where: { id: article.id } })).toMatchObject({ sourceQuestionId: null });
  });

  it("keeps a question when its category is deleted", async () => {
    const category = await prisma.category.create({ data: { slug: "q-schema" } });
    const question = await prisma.question.create({
      data: { status: "OPEN", locale: "en", title: "Title here", body: "Body of the question", askerName: "A", askerEmail: "a@example.com", categoryId: category.id },
    });
    await prisma.category.delete({ where: { id: category.id } });
    expect(await prisma.question.findUniqueOrThrow({ where: { id: question.id } })).toMatchObject({ categoryId: null });
  });
});
