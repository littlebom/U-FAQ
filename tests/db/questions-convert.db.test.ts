import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("better-auth/next-js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("better-auth/next-js")>()),
  nextCookies: () => ({ id: "next-cookies" }),
}));
vi.mock("@/shared/lib/email/email.queue", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/shared/lib/email/email.queue")>()),
  enqueueEmail: vi.fn(() => Promise.resolve()),
}));

import { POST as createArticleRoute } from "@/app/api/v1/admin/articles/route";
import { POST as convertRoute } from "@/app/api/v1/admin/questions/[id]/convert/route";
import type { CreateArticleInput } from "@/features/articles/server";
import { deleteQuestionsOfUser } from "@/features/questions/cleanup";
import { convertQuestion, getConvertSource, getDeskQuestion } from "@/features/questions/server";
import { prisma } from "@/shared/lib/infra/prisma";
import { apiRequest, ctx, resetContent, signedIn } from "./content-helpers";

type RoleName = "USER" | "STAFF" | "SUPERVISOR" | "ADMIN";
const person = async (name: string, role: RoleName) => {
  const row = await prisma.user.create({ data: { email: `${name}@example.com`, name, role, emailVerified: true } });
  return { id: row.id, name: row.name, email: row.email, role, locale: "th" as const };
};
const question = (data: Record<string, unknown> = {}) =>
  prisma.question.create({
    data: { status: "OPEN", locale: "th", title: "ขอใบรับรองได้ที่ไหน", body: "ต้องใช้เอกสารอะไรบ้าง", askerName: "สมชาย", askerEmail: "asker@example.com", verifiedAt: new Date(), ...data } as never,
  });
/** An ANSWERED question, as the desk leaves it after a submit: the writer is assignee and answerer. */
const answered = (writerId: string | null, data: Record<string, unknown> = {}) =>
  question({ status: "ANSWERED", assignedToId: writerId, answeredById: writerId, answerHtml: "<p>ที่ฝ่ายทะเบียน</p>", answeredAt: new Date(), ...data });
const category = (isActive = true) =>
  prisma.category.create({ data: { slug: `c-${Math.random().toString(36).slice(2, 8)}`, isActive, translations: { create: { locale: "th", name: "ทะเบียน" } } } });
const input = (data: Partial<CreateArticleInput> = {}): CreateArticleInput => ({
  type: "FAQ",
  categoryId: null,
  sortOrder: 0,
  th: { title: "ขอใบรับรองได้ที่ไหน", excerpt: null, content: "<p>ที่ฝ่ายทะเบียน</p>", status: "DRAFT" },
  en: null,
  ...data,
});
const eventsOf = (id: string) => prisma.questionEvent.findMany({ where: { questionId: id } });
const MISSING = "0b0f6f0e-0000-4000-8000-00000000dead";
const PATH = (id: string) => `/api/v1/admin/questions/${id}/convert`;
const json = async (res: Response) => (await res.json()) as { success: boolean; data?: Record<string, unknown>; error?: { code: string } };

beforeEach(resetContent);
afterAll(async () => {
  await prisma.$disconnect();
});

describe("getConvertSource", () => {
  it("gives a supervisor the subject, the category, the sanitized answer and the number, and nothing of the asker", async () => {
    const head = await person("head", "SUPERVISOR");
    const writer = await person("writer", "STAFF");
    const cat = await category();
    const q = await answered(writer.id, { categoryId: cat.id, answerHtml: '<p>ที่ฝ่ายทะเบียน</p><script>alert(1)</script>' });
    await prisma.questionAttachment.create({ data: { questionId: q.id, fileName: "id.png", mimeType: "image/png", size: 4, storageKey: "k1" } as never });

    const source = await getConvertSource(head, q.id);

    expect(Object.keys(source).sort()).toEqual(["answerHtml", "categoryId", "number", "questionId", "title"]);
    expect(source).toEqual({ questionId: q.id, number: q.number, title: q.title, categoryId: cat.id, answerHtml: "<p>ที่ฝ่ายทะเบียน</p>" });
    expect(source.answerHtml).not.toContain("script");
  });

  it("a STAFF member who answered gets it; one assigned but not the answerer gets 403; one with no relation gets 404", async () => {
    const writer = await person("writer", "STAFF");
    const assignee = await person("assignee", "STAFF");
    const stranger = await person("stranger", "STAFF");
    const q = await answered(writer.id);
    // Cannot happen by the desk's flow: built directly.
    const odd = await answered(writer.id, { assignedToId: assignee.id });

    await expect(getConvertSource(writer, q.id)).resolves.toMatchObject({ questionId: q.id });
    await expect(getConvertSource(assignee, odd.id)).rejects.toMatchObject({ statusCode: 403 });
    await expect(getConvertSource(stranger, q.id)).rejects.toMatchObject({ statusCode: 404 });
    await expect(getConvertSource(writer, MISSING)).rejects.toMatchObject({ statusCode: 404 });
    await expect(getConvertSource(writer, "not-a-uuid")).rejects.toMatchObject({ statusCode: 404 });
  });

  it("answers 409 QUESTION_CONFLICT for a question that is not ANSWERED and 409 ALREADY_CONVERTED once it has an article", async () => {
    const head = await person("head", "SUPERVISOR");
    const open = await question();
    const done = await answered(null);
    await prisma.article.create({ data: { sourceQuestionId: done.id } });

    await expect(getConvertSource(head, open.id)).rejects.toMatchObject({ statusCode: 409, code: "QUESTION_CONFLICT" });
    await expect(getConvertSource(head, done.id)).rejects.toMatchObject({ statusCode: 409, code: "ALREADY_CONVERTED" });
  });

  it("gives no category when the question's category was deleted or is inactive", async () => {
    const head = await person("head", "SUPERVISOR");
    const gone = await category();
    const off = await category(false);
    const fromGone = await answered(null, { categoryId: gone.id });
    const fromOff = await answered(null, { categoryId: off.id });
    await prisma.category.delete({ where: { id: gone.id } });

    expect((await getConvertSource(head, fromGone.id)).categoryId).toBeNull();
    expect((await getConvertSource(head, fromOff.id)).categoryId).toBeNull();
  });
});

describe("convertQuestion", () => {
  it("creates a draft article pointing at the question, writes one CONVERTED event, and the desk shows the article", async () => {
    const head = await person("head", "SUPERVISOR");
    const q = await answered(null);
    const published = { status: "PUBLISHED" as const };

    const { article, toIndex } = await convertQuestion(
      head,
      q.id,
      input({ th: { ...input().th, ...published }, en: { title: "Where do I get a certificate", excerpt: null, content: "<p>At the registry</p>", ...published } }),
    );

    expect(toIndex).toEqual([]);
    expect(article.th.status).toBe("DRAFT");
    expect(article.en?.status).toBe("DRAFT");
    const row = await prisma.article.findUniqueOrThrow({ where: { id: article.id }, include: { translations: true } });
    expect(row).toMatchObject({ sourceQuestionId: q.id, createdById: head.id });
    expect(row.translations.map((t) => t.status)).toEqual(["DRAFT", "DRAFT"]);
    const events = await eventsOf(q.id);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ type: "CONVERTED", actorId: head.id });

    const desk = await getDeskQuestion(head, q.id);
    expect(desk.article).toEqual({ id: article.id });
    expect(desk.can.convert).toBe(false);
  });

  it("the desk offers the conversion to who may convert, until it is done", async () => {
    const head = await person("head", "SUPERVISOR");
    const writer = await person("writer", "STAFF");
    const q = await answered(writer.id);
    const open = await question({ status: "ASSIGNED", assignedToId: writer.id });

    expect(await getDeskQuestion(head, q.id)).toMatchObject({ article: null, can: { convert: true } });
    expect(await getDeskQuestion(writer, q.id)).toMatchObject({ article: null, can: { convert: true } });
    expect(await getDeskQuestion(writer, open.id)).toMatchObject({ article: null, can: { convert: false } });
  });

  it("refuses what getConvertSource refuses, and creates nothing", async () => {
    const head = await person("head", "SUPERVISOR");
    const open = await question();
    await expect(convertQuestion(head, open.id, input())).rejects.toMatchObject({ statusCode: 409, code: "QUESTION_CONFLICT" });
    expect(await prisma.article.count()).toBe(0);
  });

  it("two conversions at the same moment make one article and one event; the other gets 409 ALREADY_CONVERTED", async () => {
    const head = await person("head", "SUPERVISOR");
    const admin = await person("admin", "ADMIN");
    const q = await answered(null);

    const results = await Promise.allSettled([convertQuestion(head, q.id, input()), convertQuestion(admin, q.id, input())]);

    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const rejected = results.filter((r) => r.status === "rejected");
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toMatchObject({ statusCode: 409, code: "ALREADY_CONVERTED" });
    expect(await prisma.article.count({ where: { sourceQuestionId: q.id } })).toBe(1);
    expect(await prisma.article.count()).toBe(1);
    expect((await eventsOf(q.id)).filter((e) => e.type === "CONVERTED")).toHaveLength(1);
  });

  it("deleting the asker's account afterwards keeps the article, without its source", async () => {
    const head = await person("head", "SUPERVISOR");
    const asker = await person("asker", "USER");
    const q = await answered(null, { userId: asker.id, askerEmail: asker.email });
    const { article } = await convertQuestion(head, q.id, input());

    expect(await deleteQuestionsOfUser(asker.id)).toBe(1);

    expect(await prisma.article.findUniqueOrThrow({ where: { id: article.id } })).toMatchObject({ sourceQuestionId: null });
  });
});

describe("POST /api/v1/admin/questions/[id]/convert", () => {
  it("answers 401 anonymous, 403 to a USER and to another Origin, 422 for a bad body, 201 with the article for a supervisor", async () => {
    const q = await answered(null);
    const user = await signedIn("USER");
    const head = await signedIn("SUPERVISOR");
    const send = (opts: { cookie?: string; origin?: string | null; body?: unknown }) =>
      convertRoute(apiRequest("POST", PATH(q.id), { body: input(), ...opts }), ctx({ id: q.id }));

    expect((await send({})).status).toBe(401);
    expect((await send({ cookie: user.cookie })).status).toBe(403);
    expect((await send({ cookie: head.cookie, origin: "https://evil.example" })).status).toBe(403);
    expect((await send({ cookie: head.cookie, body: { th: { title: "" } } })).status).toBe(422);
    expect(await prisma.article.count()).toBe(0);

    const res = await send({ cookie: head.cookie });
    expect(res.status).toBe(201);
    const body = await json(res);
    expect(body.data).toMatchObject({ type: "FAQ", th: { title: input().th.title, status: "DRAFT" } });
    expect(await prisma.article.findUniqueOrThrow({ where: { id: body.data?.id as string } })).toMatchObject({ sourceQuestionId: q.id, createdById: head.userId });

    const again = await send({ cookie: head.cookie });
    expect(again.status).toBe(409);
    expect((await json(again)).error?.code).toBe("ALREADY_CONVERTED");
  });

  it("the generic article API ignores a sourceQuestionId in its body", async () => {
    const q = await answered(null);
    const head = await signedIn("SUPERVISOR");

    const res = await createArticleRoute(apiRequest("POST", "/api/v1/admin/articles", { cookie: head.cookie, body: { ...input(), sourceQuestionId: q.id } }));

    expect(res.status).toBe(201);
    const body = await json(res);
    expect(await prisma.article.findUniqueOrThrow({ where: { id: body.data?.id as string } })).toMatchObject({ sourceQuestionId: null });
    expect(await eventsOf(q.id)).toEqual([]);
  });
});
