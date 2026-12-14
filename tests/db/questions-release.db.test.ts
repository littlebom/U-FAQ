import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("better-auth/next-js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("better-auth/next-js")>()),
  nextCookies: () => ({ id: "next-cookies" }),
}));
vi.mock("@/shared/lib/email/email.queue", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/shared/lib/email/email.queue")>()),
  enqueueEmail: vi.fn(() => Promise.resolve()),
}));

import { PATCH as patchUser } from "@/app/api/v1/admin/users/[id]/route";
import { auth } from "@/features/auth/server";
import { releaseQuestionsOf } from "@/features/questions/staff-exit";
import { saveQuestionSettings } from "@/features/settings/server";
import { enqueueEmail } from "@/shared/lib/email/email.queue";
import { prisma } from "@/shared/lib/infra/prisma";
import { authRequest } from "./auth-helpers";
import { apiRequest, ctx, resetContent, signedIn } from "./content-helpers";

const sent = vi.mocked(enqueueEmail);
const ASKER = "asker@example.com";
const person = async (name: string, role: "STAFF" | "SUPERVISOR" | "ADMIN") =>
  prisma.user.create({ data: { email: `${name}@example.com`, name, role, emailVerified: true } });
const question = (data: Record<string, unknown> = {}) =>
  prisma.question.create({
    data: { status: "OPEN", locale: "th", title: "ขอใบรับรองได้ที่ไหน", body: "ต้องใช้เอกสารอะไรบ้าง", askerName: "สมชาย", askerEmail: ASKER, verifiedAt: new Date(), ...data } as never,
  });
const assignedTo = (userId: string, extra: Record<string, unknown> = {}) =>
  question({ status: "ASSIGNED", assignedToId: userId, assignedById: userId, assignedAt: new Date(), ...extra });
const rowOf = (id: string) => prisma.question.findUniqueOrThrow({ where: { id } });
const templates = () => sent.mock.calls.map(([job]) => job.template);
const patch = (id: string, cookie: string, body: unknown) => patchUser(apiRequest("PATCH", `/api/v1/admin/users/${id}`, { cookie, body }), ctx({ id }));

beforeEach(async () => {
  await resetContent();
  await prisma.setting.deleteMany();
  await saveQuestionSettings({ questionMode: "OPEN", answerReview: false });
  sent.mockReset();
  sent.mockImplementation(() => Promise.resolve());
});
afterAll(async () => {
  await prisma.setting.deleteMany();
  await prisma.$disconnect();
});

describe("releaseQuestionsOf", () => {
  it("returns the member's ASSIGNED questions to OPEN, keeps the draft, leaves the rest, and tells the desk only", async () => {
    const head = await person("head", "SUPERVISOR");
    const writer = await person("writer", "STAFF");
    const one = await assignedTo(writer.id, { answerHtml: "<p>ร่าง</p>" });
    const two = await assignedTo(writer.id);
    const inReview = await assignedTo(writer.id, { status: "IN_REVIEW", answeredById: writer.id, answerHtml: "<p>รอตรวจ</p>" });
    const answered = await assignedTo(writer.id, { status: "ANSWERED", answeredById: writer.id, answeredAt: new Date(), answerHtml: "<p>ตอบแล้ว</p>" });
    const closed = await assignedTo(writer.id, { status: "CLOSED", closedReason: "SPAM", closedById: head.id, closedAt: new Date() });
    const others = await assignedTo(head.id);

    expect(await releaseQuestionsOf(writer.id)).toBe(2);

    for (const id of [one.id, two.id]) {
      expect(await rowOf(id)).toMatchObject({ status: "OPEN", assignedToId: null, assignedById: null, assignedAt: null });
      const events = await prisma.questionEvent.findMany({ where: { questionId: id } });
      expect(events.map((event) => [event.type, event.actorId])).toEqual([["UNASSIGNED", null]]);
    }
    expect((await rowOf(one.id)).answerHtml).toBe("<p>ร่าง</p>");
    expect(await rowOf(inReview.id)).toMatchObject({ status: "IN_REVIEW", assignedToId: writer.id });
    expect(await rowOf(answered.id)).toMatchObject({ status: "ANSWERED", assignedToId: writer.id });
    expect(await rowOf(closed.id)).toMatchObject({ status: "CLOSED", assignedToId: writer.id });
    expect(await rowOf(others.id)).toMatchObject({ status: "ASSIGNED", assignedToId: head.id });
    expect(await prisma.questionEvent.count({ where: { questionId: { in: [inReview.id, answered.id, closed.id, others.id] } } })).toBe(0);

    expect(templates()).toEqual(["question-new", "question-new"]);
    expect(sent.mock.calls.every(([job]) => job.to === head.email)).toBe(true);
    expect(sent.mock.calls.map(([job]) => (job.vars as { number?: number }).number).sort()).toEqual([one.number, two.number].sort());
    expect(sent.mock.calls.some(([job]) => job.to === ASKER)).toBe(false);
  });

  it("releases nothing and sends nothing the second time", async () => {
    await person("head", "SUPERVISOR");
    const writer = await person("writer", "STAFF");
    await assignedTo(writer.id);
    expect(await releaseQuestionsOf(writer.id)).toBe(1);
    sent.mockReset();

    expect(await releaseQuestionsOf(writer.id)).toBe(0);
    expect(sent).not.toHaveBeenCalled();
  });
});

describe("staff who leave through the admin users API", () => {
  it("closing the account or lowering to USER releases; raising or reopening does not", async () => {
    const admin = await signedIn("ADMIN");
    const closing = await person("closing", "STAFF");
    const lowered = await person("lowered", "STAFF");
    const raised = await person("raised", "STAFF");
    const reopened = await person("reopened", "STAFF");
    await prisma.user.update({ where: { id: reopened.id }, data: { isActive: false } });
    const qClosing = await assignedTo(closing.id);
    const qLowered = await assignedTo(lowered.id);
    const qRaised = await assignedTo(raised.id);
    const qReopened = await assignedTo(reopened.id);

    expect((await patch(closing.id, admin.cookie, { isActive: false })).status).toBe(200);
    expect((await patch(lowered.id, admin.cookie, { role: "USER" })).status).toBe(200);
    expect((await patch(raised.id, admin.cookie, { role: "SUPERVISOR" })).status).toBe(200);
    expect((await patch(reopened.id, admin.cookie, { isActive: true })).status).toBe(200);

    expect(await rowOf(qClosing.id)).toMatchObject({ status: "OPEN", assignedToId: null });
    expect(await rowOf(qLowered.id)).toMatchObject({ status: "OPEN", assignedToId: null });
    expect(await rowOf(qRaised.id)).toMatchObject({ status: "ASSIGNED", assignedToId: raised.id });
    expect(await rowOf(qReopened.id)).toMatchObject({ status: "ASSIGNED", assignedToId: reopened.id });
    for (const q of [qClosing, qLowered]) {
      const events = await prisma.questionEvent.findMany({ where: { questionId: q.id } });
      expect(events.map((event) => [event.type, event.actorId])).toEqual([["UNASSIGNED", null]]);
    }
    expect(await prisma.questionEvent.count({ where: { questionId: { in: [qRaised.id, qReopened.id] } } })).toBe(0);
    // one question-new to the desk (the admin: there is no supervisor) for each question released, none for the others
    const desk = sent.mock.calls.filter(([job]) => job.template === "question-new");
    expect(desk.every(([job]) => job.to === "admin@example.com")).toBe(true);
    expect(desk.map(([job]) => (job.vars as { number?: number }).number).sort()).toEqual([qClosing.number, qLowered.number].sort());
  });
});

describe("a member of staff who deletes their own account", () => {
  it("leaves their ASSIGNED questions OPEN with an UNASSIGNED event", async () => {
    await person("head", "SUPERVISOR");
    const { cookie, userId } = await signedIn("STAFF");
    const q = await assignedTo(userId);

    const res = await auth.handler(authRequest("/delete-user", { body: {}, cookie }));

    expect(res.status).toBe(200);
    expect(await prisma.user.count({ where: { id: userId } })).toBe(0);
    expect(await rowOf(q.id)).toMatchObject({ status: "OPEN", assignedToId: null, assignedById: null, assignedAt: null });
    const events = await prisma.questionEvent.findMany({ where: { questionId: q.id } });
    expect(events.map((event) => event.type)).toEqual(["UNASSIGNED"]);
  });

  it("deletes their own question before releasing: the desk is not told of a question that is about to go", async () => {
    await person("head", "SUPERVISOR");
    const { cookie, userId } = await signedIn("STAFF");
    const theirs = await assignedTo(userId);
    const own = await assignedTo(userId, { userId, askerEmail: "staff@example.com" });

    const res = await auth.handler(authRequest("/delete-user", { body: {}, cookie }));

    expect(res.status).toBe(200);
    expect(await prisma.question.count({ where: { id: own.id } })).toBe(0);
    expect(await rowOf(theirs.id)).toMatchObject({ status: "OPEN", assignedToId: null });
    const desk = sent.mock.calls.filter(([job]) => job.template === "question-new").map(([job]) => (job.vars as { number?: number }).number);
    expect(desk).toEqual([theirs.number]);
  });
});
