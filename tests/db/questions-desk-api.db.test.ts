import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("better-auth/next-js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("better-auth/next-js")>()),
  nextCookies: () => ({ id: "next-cookies" }),
}));
vi.mock("@/shared/lib/email/email.queue", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/shared/lib/email/email.queue")>()),
  enqueueEmail: vi.fn(() => Promise.resolve()),
}));

import { GET as getOne } from "@/app/api/v1/admin/questions/[id]/route";
import { POST as approveRoute } from "@/app/api/v1/admin/questions/[id]/approve/route";
import { POST as assignRoute } from "@/app/api/v1/admin/questions/[id]/assign/route";
import { GET as attachmentRoute } from "@/app/api/v1/admin/questions/[id]/attachments/[attachmentId]/route";
import { POST as closeRoute } from "@/app/api/v1/admin/questions/[id]/close/route";
import { PUT as draftRoute } from "@/app/api/v1/admin/questions/[id]/draft/route";
import { POST as resendRoute } from "@/app/api/v1/admin/questions/[id]/resend-email/route";
import { POST as returnRoute } from "@/app/api/v1/admin/questions/[id]/return/route";
import { POST as submitRoute } from "@/app/api/v1/admin/questions/[id]/submit/route";
import { GET as assigneesRoute } from "@/app/api/v1/admin/questions/assignees/route";
import { GET as listRoute } from "@/app/api/v1/admin/questions/route";
import { createQuestion } from "@/features/questions/server";
import { saveQuestionSettings } from "@/features/settings/server";
import { enqueueEmail } from "@/shared/lib/email/email.queue";
import { prisma } from "@/shared/lib/infra/prisma";
import { apiRequest, ctx, resetContent, signedIn } from "./content-helpers";

const sent = vi.mocked(enqueueEmail);
const PATH = "/api/v1/admin/questions";
const MISSING = "0b0f6f0e-0000-4000-8000-00000000dead";
const SEEN = "2026-12-15T08:00:00.000Z";
/** The version token the question page sends with approve and return. */
const seenOf = async (id: string) => (await prisma.question.findUniqueOrThrow({ where: { id } })).updatedAt.toISOString();
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
const review = (answerReview: boolean) => saveQuestionSettings({ questionMode: "OPEN", answerReview });
const question = (data: Record<string, unknown> = {}) =>
  prisma.question.create({
    data: { status: "OPEN", locale: "th", title: "ขอใบรับรองได้ที่ไหน", body: "ต้องใช้เอกสารอะไรบ้าง", askerName: "สมชาย", askerEmail: "asker@example.com", verifiedAt: new Date(), ...data } as never,
  });
const staffMember = (name: string) =>
  prisma.user.create({ data: { email: `${name}@example.com`, name, role: "STAFF", emailVerified: true } });

type Method = "GET" | "POST" | "PUT";
type Route = { name: string; method: Method; path: (id: string) => string; body?: unknown; call: (request: Request, id: string) => Promise<Response> };

/** Every `[id]` route, with a body that passes validation. */
const ID_ROUTES: Route[] = [
  { name: "GET one", method: "GET", path: (id) => `${PATH}/${id}`, call: (r, id) => getOne(r, ctx({ id })) },
  { name: "assign", method: "POST", path: (id) => `${PATH}/${id}/assign`, body: { assigneeId: MISSING }, call: (r, id) => assignRoute(r, ctx({ id })) },
  { name: "draft", method: "PUT", path: (id) => `${PATH}/${id}/draft`, body: { answerHtml: "<p>ร่าง</p>" }, call: (r, id) => draftRoute(r, ctx({ id })) },
  { name: "submit", method: "POST", path: (id) => `${PATH}/${id}/submit`, body: { answerHtml: "<p>คำตอบ</p>" }, call: (r, id) => submitRoute(r, ctx({ id })) },
  { name: "approve", method: "POST", path: (id) => `${PATH}/${id}/approve`, body: { seen: SEEN }, call: (r, id) => approveRoute(r, ctx({ id })) },
  { name: "return", method: "POST", path: (id) => `${PATH}/${id}/return`, body: { seen: SEEN, note: "เพิ่มรายละเอียด" }, call: (r, id) => returnRoute(r, ctx({ id })) },
  { name: "close", method: "POST", path: (id) => `${PATH}/${id}/close`, body: { reason: "SPAM", notify: false }, call: (r, id) => closeRoute(r, ctx({ id })) },
  { name: "resend-email", method: "POST", path: (id) => `${PATH}/${id}/resend-email`, call: (r, id) => resendRoute(r, ctx({ id })) },
  {
    name: "attachment",
    method: "GET",
    path: (id) => `${PATH}/${id}/attachments/${MISSING}`,
    call: (r, id) => attachmentRoute(r, ctx({ id, attachmentId: MISSING })),
  },
];
const ROUTES: Route[] = [
  { name: "GET list", method: "GET", path: () => PATH, call: (r) => listRoute(r) },
  { name: "assignees", method: "GET", path: () => `${PATH}/assignees`, call: (r) => assigneesRoute(r) },
  ...ID_ROUTES,
];
const MUTATING = ID_ROUTES.filter((route) => route.method !== "GET");

const send = (route: Route, id: string, opts: { cookie?: string; origin?: string | null } = {}) =>
  route.call(apiRequest(route.method, route.path(id), { ...opts, body: route.body }), id);
const post = (call: (r: Request, c: { params: Promise<{ id: string }> }) => Promise<Response>, path: string, id: string, cookie: string, body?: unknown) =>
  call(apiRequest("POST", path, { cookie, body }), ctx({ id }));
const json = async (res: Response) => (await res.json()) as { success: boolean; data?: Record<string, unknown>; meta?: Record<string, unknown>; error?: { code: string } };

beforeEach(async () => {
  await resetContent();
  await prisma.setting.deleteMany();
  await review(false);
  sent.mockReset();
  sent.mockImplementation(() => Promise.resolve());
});
afterAll(async () => {
  await prisma.setting.deleteMany();
  await prisma.$disconnect();
});

describe("/api/v1/admin/questions", () => {
  it("every route answers 401 without a session and 403 to a signed-in USER", async () => {
    const q = await question();
    for (const route of ROUTES) {
      expect([route.name, (await send(route, q.id)).status]).toEqual([route.name, 401]);
    }
    const { cookie } = await signedIn("USER");
    for (const route of ROUTES) {
      expect([route.name, (await send(route, q.id, { cookie })).status]).toEqual([route.name, 403]);
    }
  });

  it("every mutating route answers 403 for another Origin and for none", async () => {
    const { cookie } = await signedIn("SUPERVISOR");
    const q = await question();
    for (const route of MUTATING) {
      for (const origin of ["https://evil.example", null]) {
        expect([route.name, origin, (await send(route, q.id, { cookie, origin })).status]).toEqual([route.name, origin, 403]);
      }
    }
    expect((await prisma.question.findUniqueOrThrow({ where: { id: q.id } })).status).toBe("OPEN");
  });

  it("a STAFF member sees and works only on their own questions", async () => {
    const { cookie, userId } = await signedIn("STAFF");
    const other = await staffMember("other");
    const mine = await question({ status: "ASSIGNED", assignedToId: userId, assignedAt: new Date() });
    const theirs = await question({ status: "ASSIGNED", assignedToId: other.id, assignedAt: new Date() });
    await question();

    const list = await listRoute(apiRequest("GET", PATH, { cookie }));
    expect(list.status).toBe(200);
    const body = await json(list);
    expect((body.data as unknown as Array<{ id: string }>).map((item) => item.id)).toEqual([mine.id]);
    expect(body.meta).toMatchObject({ tab: "mine", page: 1, perPage: 20, total: 1, totalPages: 1 });

    expect((await getOne(apiRequest("GET", `${PATH}/${theirs.id}`, { cookie }), ctx({ id: theirs.id }))).status).toBe(404);
    expect((await post(assignRoute, `${PATH}/${mine.id}/assign`, mine.id, cookie, { assigneeId: userId })).status).toBe(403);
    expect((await post(closeRoute, `${PATH}/${mine.id}/close`, mine.id, cookie, { reason: "SPAM", notify: false })).status).toBe(403);
    expect((await assigneesRoute(apiRequest("GET", `${PATH}/assignees`, { cookie }))).status).toBe(403);

    const draft = await draftRoute(apiRequest("PUT", `${PATH}/${mine.id}/draft`, { cookie, body: { answerHtml: "<p>ร่าง</p>" } }), ctx({ id: mine.id }));
    expect(draft.status).toBe(200);
    const submit = await post(submitRoute, `${PATH}/${mine.id}/submit`, mine.id, cookie, { answerHtml: "<p>คำตอบ</p>" });
    expect(submit.status).toBe(200);
    expect((await json(submit)).data).toEqual({ status: "ANSWERED" });
  });

  it("a supervisor walks one question through review and approval", async () => {
    await review(true);
    const head = await signedIn("SUPERVISOR");
    const writer = await signedIn("STAFF");
    const q = await question();
    const at = (suffix: string) => `${PATH}/${q.id}${suffix}`;

    const assignees = await assigneesRoute(apiRequest("GET", `${PATH}/assignees`, { cookie: head.cookie }));
    expect(assignees.status).toBe(200);
    expect(((await json(assignees)).data as { assignees: Array<{ id: string }> }).assignees.map((a) => a.id)).toContain(writer.userId);

    expect((await post(assignRoute, at("/assign"), q.id, head.cookie, { assigneeId: writer.userId })).status).toBe(200);
    const draft = await draftRoute(apiRequest("PUT", at("/draft"), { cookie: writer.cookie, body: { answerHtml: "<p>ร่าง</p>" } }), ctx({ id: q.id }));
    expect(draft.status).toBe(200);
    const first = await post(submitRoute, at("/submit"), q.id, writer.cookie, { answerHtml: "<p>คำตอบแรก</p>" });
    expect((await json(first)).data).toEqual({ status: "IN_REVIEW" });
    expect((await post(returnRoute, at("/return"), q.id, head.cookie, { seen: await seenOf(q.id), note: "เพิ่มรายละเอียด" })).status).toBe(200);
    const second = await post(submitRoute, at("/submit"), q.id, writer.cookie, { answerHtml: "<p>คำตอบที่สอง</p>" });
    expect((await json(second)).data).toEqual({ status: "IN_REVIEW" });
    const page = (await json(await getOne(apiRequest("GET", at(""), { cookie: head.cookie }), ctx({ id: q.id })))).data as { updatedAt: string };
    expect(page.updatedAt).toBe(await seenOf(q.id));
    expect((await post(approveRoute, at("/approve"), q.id, head.cookie, { seen: page.updatedAt })).status).toBe(200);

    const seen = await getOne(apiRequest("GET", at(""), { cookie: head.cookie }), ctx({ id: q.id }));
    expect(seen.status).toBe(200);
    const data = (await json(seen)).data as { status: string; events: Array<{ type: string }> };
    expect(data.status).toBe("ANSWERED");
    expect(data.events.map((event) => event.type)).toEqual(["ASSIGNED", "SUBMITTED", "RETURNED", "SUBMITTED", "ANSWERED"]);
  });

  it("a STAFF member who calls approve, return or resend-email gets 403 on their own question and 404 on another's", async () => {
    await review(true);
    const { cookie, userId } = await signedIn("STAFF");
    const other = await staffMember("other");
    const own = await question({ status: "IN_REVIEW", assignedToId: userId, answeredById: userId, answerHtml: "<p>คำตอบ</p>" });
    const ownSent = await question({ status: "ANSWERED", answeredById: userId, answerHtml: "<p>คำตอบ</p>", answerEmailStatus: "FAILED" });
    const theirs = await question({ status: "IN_REVIEW", assignedToId: other.id, answeredById: other.id, answerHtml: "<p>คำตอบ</p>" });
    const theirsSent = await question({ status: "ANSWERED", answeredById: other.id, answerHtml: "<p>คำตอบ</p>", answerEmailStatus: "FAILED" });
    const calls = async (review: string, sentOne: string) => [
      (await post(approveRoute, `${PATH}/${review}/approve`, review, cookie, { seen: await seenOf(review) })).status,
      (await post(returnRoute, `${PATH}/${review}/return`, review, cookie, { seen: await seenOf(review), note: "แก้" })).status,
      (await post(resendRoute, `${PATH}/${sentOne}/resend-email`, sentOne, cookie)).status,
    ];

    expect(await calls(own.id, ownSent.id)).toEqual([403, 403, 403]);
    expect(await calls(theirs.id, theirsSent.id)).toEqual([404, 404, 404]);
    expect((await prisma.question.findUniqueOrThrow({ where: { id: own.id } })).status).toBe("IN_REVIEW");
    expect((await prisma.question.findUniqueOrThrow({ where: { id: ownSent.id } })).answerEmailStatus).toBe("FAILED");
    expect(sent).not.toHaveBeenCalled();
  });

  it("bad bodies answer 422, malformed JSON 400", async () => {
    const head = await signedIn("SUPERVISOR");
    const q = await question({ status: "ASSIGNED", assignedToId: head.userId, assignedAt: new Date() });
    const at = (suffix: string) => `${PATH}/${q.id}${suffix}`;

    expect((await post(assignRoute, at("/assign"), q.id, head.cookie, {})).status).toBe(422);
    expect((await post(returnRoute, at("/return"), q.id, head.cookie, { seen: SEEN, note: "   " })).status).toBe(422);
    expect((await post(returnRoute, at("/return"), q.id, head.cookie, { note: "แก้" })).status).toBe(422);
    expect((await post(approveRoute, at("/approve"), q.id, head.cookie, {})).status).toBe(422);
    expect((await post(closeRoute, at("/close"), q.id, head.cookie, { reason: "BORED", notify: false })).status).toBe(422);
    const long = await post(submitRoute, at("/submit"), q.id, head.cookie, { answerHtml: "a".repeat(100_001) });
    expect(long.status).toBe(422);
    expect((await json(long)).error?.code).toBe("VALIDATION_ERROR");
    const malformed = await submitRoute(apiRequest("POST", at("/submit"), { cookie: head.cookie, rawBody: "{not json" }), ctx({ id: q.id }));
    expect(malformed.status).toBe(400);
    expect((await prisma.question.findUniqueOrThrow({ where: { id: q.id } })).status).toBe("ASSIGNED");
  });

  it("the second of two submits answers 409 QUESTION_CONFLICT", async () => {
    const { cookie, userId } = await signedIn("STAFF");
    const q = await question({ status: "ASSIGNED", assignedToId: userId, assignedAt: new Date() });
    const body = { answerHtml: "<p>คำตอบ</p>" };
    expect((await post(submitRoute, `${PATH}/${q.id}/submit`, q.id, cookie, body)).status).toBe(200);
    const again = await post(submitRoute, `${PATH}/${q.id}/submit`, q.id, cookie, body);
    expect(again.status).toBe(409);
    expect((await json(again)).error?.code).toBe("QUESTION_CONFLICT");
  });

  it("serves an attachment as a download to a supervisor, 404 to a STAFF member not on it, 401 to no one", async () => {
    const head = await signedIn("SUPERVISOR");
    const stranger = await signedIn("STAFF");
    const made = await createQuestion(
      { title: "ขอใบรับรองได้ที่ไหน", body: "ต้องใช้เอกสารอะไรบ้าง", locale: "th", name: "สมชาย", email: "asker@example.com" },
      [{ fileName: "photo.png", mimeType: "image/png", size: PNG.length, bytes: PNG }],
      null,
    );
    const file = await prisma.questionAttachment.findFirstOrThrow({ where: { questionId: made.id } });
    const path = `${PATH}/${made.id}/attachments/${file.id}`;
    const params = ctx({ id: made.id, attachmentId: file.id });

    const res = await attachmentRoute(apiRequest("GET", path, { cookie: head.cookie }), params);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-disposition")).toMatch(/^attachment;/);
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(PNG);

    expect((await attachmentRoute(apiRequest("GET", path, { cookie: stranger.cookie }), params)).status).toBe(404);
    expect((await attachmentRoute(apiRequest("GET", path), params)).status).toBe(401);
  });

  it("an unknown id and a malformed id answer 404 on every [id] route", async () => {
    const { cookie } = await signedIn("ADMIN");
    for (const route of ID_ROUTES) {
      for (const id of [MISSING, "not-a-uuid"]) {
        expect([route.name, id, (await send(route, id, { cookie })).status]).toEqual([route.name, id, 404]);
      }
    }
  });
});
