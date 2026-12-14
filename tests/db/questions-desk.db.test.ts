import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("better-auth/next-js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("better-auth/next-js")>()),
  nextCookies: () => ({ id: "next-cookies" }),
}));
vi.mock("@/shared/lib/email/email.queue", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/shared/lib/email/email.queue")>()),
  enqueueEmail: vi.fn(() => Promise.resolve()),
}));

import { toPlainText } from "@/features/articles/draft";
import {
  approveAnswer,
  assignQuestion,
  closeQuestion,
  countDeskWork,
  createQuestion,
  getDeskCounts,
  getAskerQuestion,
  getDeskQuestion,
  listAssignees,
  listDeskQuestions,
  openDeskAttachment,
  recordAnswerEmail,
  refOfQuestion,
  resendAnswerEmail,
  returnAnswer,
  saveDraft,
  submitAnswer,
  type DeskTab,
} from "@/features/questions/server";
import { saveQuestionSettings } from "@/features/settings/server";
import { enqueueEmail } from "@/shared/lib/email/email.queue";
import { prisma } from "@/shared/lib/infra/prisma";
import { resetContent } from "./content-helpers";

const sent = vi.mocked(enqueueEmail);
type RoleName = "USER" | "STAFF" | "SUPERVISOR" | "ADMIN";
const person = async (name: string, role: RoleName, extra: { isActive?: boolean; locale?: "th" | "en" } = {}) => {
  const row = await prisma.user.create({ data: { email: `${name}@example.com`, name, role, emailVerified: true, ...extra } });
  return { id: row.id, name: row.name, email: row.email, role, locale: (extra.locale ?? "th") as "th" | "en" };
};
const question = (data: Partial<Parameters<typeof prisma.question.create>[0]["data"]> = {}) =>
  prisma.question.create({
    data: { status: "OPEN", locale: "th", title: "ขอใบรับรองได้ที่ไหน", body: "ต้องใช้เอกสารอะไรบ้าง", askerName: "สมชาย", askerEmail: "asker@example.com", verifiedAt: new Date(), ...data } as never,
  });
const rowOf = (id: string) => prisma.question.findUniqueOrThrow({ where: { id } });
const statusOf = async (id: string) => (await rowOf(id)).status;
/** The version token the question page sends with approve and return (`DeskQuestion.updatedAt`). */
const seenOf = async (id: string) => (await rowOf(id)).updatedAt.toISOString();
const ageBy = (id: string, minutes: number) =>
  prisma.$executeRaw`UPDATE questions SET updated_at = now() - make_interval(mins => ${minutes}) WHERE id = ${id}::uuid`;
const eventsOf = async (id: string) => (await prisma.questionEvent.findMany({ where: { questionId: id }, orderBy: { createdAt: "asc" } })).map((e) => e.type);
const templatesTo = (address: string) => sent.mock.calls.filter(([job]) => job.to === address).map(([job]) => job.template);
const jobTo = (address: string) => sent.mock.calls.find(([job]) => job.to === address)?.[0];
const review = (answerReview: boolean) => saveQuestionSettings({ questionMode: "OPEN", answerReview });
const ASKER = "asker@example.com";
const MISSING = "0b0f6f0e-0000-4000-8000-00000000dead";
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);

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

describe("assign", () => {
  it("a supervisor assigns an OPEN question; the assignee is told in their own language", async () => {
    const head = await person("head", "SUPERVISOR");
    const writer = await person("writer", "STAFF", { locale: "en" });
    const q = await question();

    await assignQuestion(head, q.id, writer.id);

    const row = await rowOf(q.id);
    expect(row).toMatchObject({ status: "ASSIGNED", assignedToId: writer.id, assignedById: head.id });
    expect(row.assignedAt).not.toBeNull();
    const events = await prisma.questionEvent.findMany({ where: { questionId: q.id } });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ type: "ASSIGNED", actorId: head.id });
    expect(templatesTo(writer.email)).toEqual(["question-assigned"]);
    expect(jobTo(writer.email)).toMatchObject({
      locale: "en",
      vars: { number: q.number, title: q.title, url: `${process.env.APP_URL}/admin/questions/${q.id}`, note: null },
    });
  });

  it("a supervisor who assigns to themself gets no email", async () => {
    const head = await person("head", "SUPERVISOR");
    const q = await question();
    await assignQuestion(head, q.id, head.id);
    expect(await statusOf(q.id)).toBe("ASSIGNED");
    expect(sent).not.toHaveBeenCalled();
  });

  it("reassigning an IN_REVIEW question keeps answerHtml, answeredById and reviewNote, and sets ASSIGNED", async () => {
    const head = await person("head", "SUPERVISOR");
    const first = await person("first", "STAFF");
    const second = await person("second", "STAFF");
    const q = await question({ status: "IN_REVIEW", assignedToId: first.id, answeredById: first.id, answerHtml: "<p>ร่าง</p>", reviewNote: "เพิ่มรายละเอียด" });

    await assignQuestion(head, q.id, second.id);

    expect(await rowOf(q.id)).toMatchObject({
      status: "ASSIGNED",
      assignedToId: second.id,
      answerHtml: "<p>ร่าง</p>",
      answeredById: first.id,
      reviewNote: "เพิ่มรายละเอียด",
    });
  });

  it("refuses an assignee who is a USER, is inactive, or does not exist: 422 ASSIGNEE_INVALID, nothing changes", async () => {
    const head = await person("head", "SUPERVISOR");
    const user = await person("user", "USER");
    const gone = await person("gone", "STAFF", { isActive: false });
    const q = await question();

    for (const id of [user.id, gone.id, MISSING]) {
      await expect(assignQuestion(head, q.id, id)).rejects.toMatchObject({ statusCode: 422, code: "ASSIGNEE_INVALID" });
    }
    expect(await rowOf(q.id)).toMatchObject({ status: "OPEN", assignedToId: null, assignedById: null, assignedAt: null });
    expect(await eventsOf(q.id)).toEqual([]);
    expect(sent).not.toHaveBeenCalled();
  });

  it("a STAFF member cannot assign: 404 for a question that is not theirs, 403 for one assigned to them", async () => {
    const staff = await person("writer", "STAFF");
    const other = await person("other", "STAFF");
    const notTheirs = await question();
    const theirs = await question({ status: "ASSIGNED", assignedToId: staff.id });

    await expect(assignQuestion(staff, notTheirs.id, other.id)).rejects.toMatchObject({ statusCode: 404 });
    await expect(assignQuestion(staff, theirs.id, other.id)).rejects.toMatchObject({ statusCode: 403 });
    expect(await rowOf(theirs.id)).toMatchObject({ status: "ASSIGNED", assignedToId: staff.id });
  });

  it("refuses to assign an ANSWERED or CLOSED question: 409 QUESTION_CONFLICT", async () => {
    const head = await person("head", "SUPERVISOR");
    const staff = await person("writer", "STAFF");
    for (const status of ["ANSWERED", "CLOSED"] as const) {
      const q = await question({ status });
      await expect(assignQuestion(head, q.id, staff.id)).rejects.toMatchObject({ statusCode: 409, code: "QUESTION_CONFLICT" });
      expect(await statusOf(q.id)).toBe(status);
    }
  });

  it("of two assignments at the same moment to different people, the row ends consistent with the last ASSIGNED event", async () => {
    const headA = await person("head-a", "SUPERVISOR");
    const headB = await person("head-b", "SUPERVISOR");
    const one = await person("one", "STAFF");
    const two = await person("two", "STAFF");
    const choice = new Map([
      [headA.id, one.id],
      [headB.id, two.id],
    ]);
    const q = await question();

    const results = await Promise.allSettled([assignQuestion(headA, q.id, one.id), assignQuestion(headB, q.id, two.id)]);

    for (const result of results) {
      if (result.status === "rejected") expect(result.reason).toMatchObject({ code: "QUESTION_CONFLICT", statusCode: 409 });
    }
    const fulfilled = results.filter((result) => result.status === "fulfilled").length;
    expect(fulfilled).toBeGreaterThanOrEqual(1);
    const events = await prisma.questionEvent.findMany({ where: { questionId: q.id, type: "ASSIGNED" }, orderBy: { createdAt: "asc" } });
    expect(events).toHaveLength(fulfilled);
    const row = await rowOf(q.id);
    expect(row.status).toBe("ASSIGNED");
    expect(row.assignedToId).toBe(choice.get(events.at(-1)!.actorId!));
    expect(row.assignedToId).toBe(choice.get(row.assignedById!));
  });

  it("of two reassignments of an ASSIGNED question at the same moment, exactly one succeeds and the other gets 409", async () => {
    const headA = await person("head-a", "SUPERVISOR");
    const headB = await person("head-b", "SUPERVISOR");
    const first = await person("first", "STAFF");
    const one = await person("one", "STAFF");
    const two = await person("two", "STAFF");
    const q = await question({ status: "ASSIGNED", assignedToId: first.id, assignedAt: new Date() });
    // A barrier: the assignee lookup sits between load() and the write, so both calls have read the row before either writes.
    const findUser = prisma.user.findUnique.bind(prisma.user);
    let arrived = 0;
    let release = () => {};
    const both = new Promise<void>((resolve) => (release = resolve));
    const barrier = vi.spyOn(prisma.user, "findUnique").mockImplementation((async (args: Parameters<typeof findUser>[0]) => {
      if (arrived < 2) {
        arrived += 1;
        if (arrived === 2) release();
        await both;
      }
      return findUser(args);
    }) as never);

    const results = await Promise.allSettled([assignQuestion(headA, q.id, one.id), assignQuestion(headB, q.id, two.id)]).finally(() => barrier.mockRestore());
    expect(arrived).toBe(2);

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const rejected = results.filter((result) => result.status === "rejected");
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toMatchObject({ statusCode: 409, code: "QUESTION_CONFLICT" });
    expect(await eventsOf(q.id)).toEqual(["ASSIGNED"]);
  });
});

describe("draft and submit", () => {
  it("the assignee saves a draft: stored sanitized, status stays, no event, no email", async () => {
    const staff = await person("writer", "STAFF");
    const q = await question({ status: "ASSIGNED", assignedToId: staff.id });

    // The stored (sanitized) answer comes back: the editor knows it as its own when the refresh brings it (plan 2D decision 11).
    expect(await saveDraft(staff, q.id, '<p onclick="x()">a</p><script>1</script>')).toEqual({ answerHtml: "<p>a</p>" });

    expect(await rowOf(q.id)).toMatchObject({ status: "ASSIGNED", answerHtml: "<p>a</p>" });
    expect(await eventsOf(q.id)).toEqual([]);
    expect(sent).not.toHaveBeenCalled();
  });

  it("nobody else saves a draft: another STAFF gets 404, a supervisor who is not the assignee gets 403", async () => {
    const staff = await person("writer", "STAFF");
    const other = await person("other", "STAFF");
    const head = await person("head", "SUPERVISOR");
    const q = await question({ status: "ASSIGNED", assignedToId: staff.id });

    await expect(saveDraft(other, q.id, "<p>x</p>")).rejects.toMatchObject({ statusCode: 404 });
    await expect(saveDraft(head, q.id, "<p>x</p>")).rejects.toMatchObject({ statusCode: 403 });
    expect((await rowOf(q.id)).answerHtml).toBeNull();
  });

  it("with review off, a STAFF assignee's submit answers the asker in the question's language", async () => {
    const staff = await person("writer", "STAFF", { locale: "en" });
    const q = await question({ status: "ASSIGNED", assignedToId: staff.id });

    const result = await submitAnswer(staff, q.id, '<p onclick="x()">ไปที่ <strong>ชั้น 2</strong></p><script>1</script>');

    expect(result).toEqual({ status: "ANSWERED" });
    const row = await rowOf(q.id);
    expect(row).toMatchObject({ status: "ANSWERED", answeredById: staff.id, answerEmailStatus: "PENDING", answerHtml: "<p>ไปที่ <strong>ชั้น 2</strong></p>" });
    expect(row.answeredAt).not.toBeNull();
    expect(await eventsOf(q.id)).toEqual(["ANSWERED"]);
    expect(templatesTo(ASKER)).toEqual(["question-answered"]);
    expect(jobTo(ASKER)).toMatchObject({
      locale: "th",
      questionId: q.id,
      vars: {
        number: q.number,
        title: q.title,
        answerHtml: "<p>ไปที่ <strong>ชั้น 2</strong></p>",
        answerText: toPlainText("<p>ไปที่ <strong>ชั้น 2</strong></p>"),
        url: `${process.env.APP_URL}/th/questions/${refOfQuestion(q.id)}`,
      },
    });
    expect(templatesTo(staff.email)).toEqual([]);
  });

  it("with review on, a STAFF assignee's submit goes to every active supervisor, and the asker gets nothing", async () => {
    await review(true);
    const staff = await person("writer", "STAFF");
    const headA = await person("head-a", "SUPERVISOR");
    const headB = await person("head-b", "SUPERVISOR", { locale: "en" });
    const away = await person("away", "SUPERVISOR", { isActive: false });
    const q = await question({ status: "ASSIGNED", assignedToId: staff.id });

    const result = await submitAnswer(staff, q.id, "<p>คำตอบ</p>");

    expect(result).toEqual({ status: "IN_REVIEW" });
    expect(await rowOf(q.id)).toMatchObject({ status: "IN_REVIEW", answeredById: staff.id, answeredAt: null, answerEmailStatus: "NONE", answerHtml: "<p>คำตอบ</p>" });
    expect(await eventsOf(q.id)).toEqual(["SUBMITTED"]);
    expect(templatesTo(headA.email)).toEqual(["question-review"]);
    expect(templatesTo(headB.email)).toEqual(["question-review"]);
    expect(jobTo(headB.email)).toMatchObject({ locale: "en", vars: { number: q.number, url: `${process.env.APP_URL}/admin/questions/${q.id}` } });
    expect(templatesTo(away.email)).toEqual([]);
    expect(templatesTo(ASKER)).toEqual([]);
  });

  it("with review on, a SUPERVISOR assignee's submit goes straight to ANSWERED", async () => {
    await review(true);
    const head = await person("head", "SUPERVISOR");
    const q = await question({ status: "ASSIGNED", assignedToId: head.id });

    expect(await submitAnswer(head, q.id, "<p>คำตอบ</p>")).toEqual({ status: "ANSWERED" });
    expect(await statusOf(q.id)).toBe("ANSWERED");
    expect(templatesTo(ASKER)).toEqual(["question-answered"]);
  });

  it("refuses an answer without text: 422 ANSWER_REQUIRED, status unchanged", async () => {
    const staff = await person("writer", "STAFF");
    const q = await question({ status: "ASSIGNED", assignedToId: staff.id });

    for (const html of ["<p> </p>", ""]) {
      await expect(submitAnswer(staff, q.id, html)).rejects.toMatchObject({ statusCode: 422, code: "ANSWER_REQUIRED" });
    }
    expect(await statusOf(q.id)).toBe("ASSIGNED");
    expect(await eventsOf(q.id)).toEqual([]);
  });

  it("checks who may submit before what was submitted: a supervisor who is not the assignee gets 403 for an empty answer", async () => {
    const staff = await person("writer", "STAFF");
    const head = await person("head", "SUPERVISOR");
    const q = await question({ status: "ASSIGNED", assignedToId: staff.id });
    await expect(submitAnswer(head, q.id, "<p> </p>")).rejects.toMatchObject({ statusCode: 403 });
    expect(await statusOf(q.id)).toBe("ASSIGNED");
  });

  it("of two submits at the same moment, one succeeds and one gets 409; one ANSWERED event and one email", async () => {
    const staff = await person("writer", "STAFF");
    const q = await question({ status: "ASSIGNED", assignedToId: staff.id });

    const results = await Promise.allSettled([submitAnswer(staff, q.id, "<p>หนึ่ง</p>"), submitAnswer(staff, q.id, "<p>สอง</p>")]);

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const rejected = results.filter((result) => result.status === "rejected");
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toMatchObject({ statusCode: 409, code: "QUESTION_CONFLICT" });
    expect(await eventsOf(q.id)).toEqual(["ANSWERED"]);
    expect(templatesTo(ASKER)).toEqual(["question-answered"]);
  });

  it("when the answer email cannot be queued, the question is still ANSWERED, FAILED, with an EMAIL_FAILED event", async () => {
    const staff = await person("writer", "STAFF");
    const q = await question({ status: "ASSIGNED", assignedToId: staff.id });
    sent.mockRejectedValueOnce(new Error("redis down"));

    await expect(submitAnswer(staff, q.id, "<p>คำตอบ</p>")).resolves.toEqual({ status: "ANSWERED" });

    expect(await rowOf(q.id)).toMatchObject({ status: "ANSWERED", answerEmailStatus: "FAILED", answerHtml: "<p>คำตอบ</p>" });
    expect(await eventsOf(q.id)).toEqual(["ANSWERED", "EMAIL_FAILED"]);
  });
});

describe("review", () => {
  it("approve: ANSWERED, the writer stays the writer, the asker is answered; a correction is stored sanitized", async () => {
    await review(true);
    const head = await person("head", "SUPERVISOR");
    const staff = await person("writer", "STAFF");
    const q = await question({ status: "IN_REVIEW", assignedToId: staff.id, answeredById: staff.id, answerHtml: "<p>ร่าง</p>" });

    await approveAnswer(head, q.id, await seenOf(q.id));

    const row = await rowOf(q.id);
    expect(row).toMatchObject({ status: "ANSWERED", answeredById: staff.id, answerHtml: "<p>ร่าง</p>", answerEmailStatus: "PENDING" });
    expect(row.answeredAt).not.toBeNull();
    const events = await prisma.questionEvent.findMany({ where: { questionId: q.id } });
    expect(events.map((event) => [event.type, event.actorId])).toEqual([["ANSWERED", head.id]]);
    expect(templatesTo(ASKER)).toEqual(["question-answered"]);
    expect(jobTo(ASKER)).toMatchObject({ questionId: q.id, vars: { answerHtml: "<p>ร่าง</p>" } });

    const corrected = await question({ status: "IN_REVIEW", assignedToId: staff.id, answeredById: staff.id, answerHtml: "<p>ร่าง</p>" });
    await approveAnswer(head, corrected.id, await seenOf(corrected.id), '<p onclick="x()">แก้แล้ว</p><script>1</script>');
    expect(await rowOf(corrected.id)).toMatchObject({ status: "ANSWERED", answerHtml: "<p>แก้แล้ว</p>", answeredById: staff.id });
  });

  it("return: ASSIGNED with the note, the assignee is told with the note, the asker gets nothing", async () => {
    await review(true);
    const head = await person("head", "SUPERVISOR");
    const staff = await person("writer", "STAFF");
    const q = await question({ status: "IN_REVIEW", assignedToId: staff.id, answeredById: staff.id, answerHtml: "<p>ร่าง</p>" });

    await returnAnswer(head, q.id, await seenOf(q.id), "เพิ่มเวลาทำการ");

    expect(await rowOf(q.id)).toMatchObject({ status: "ASSIGNED", reviewNote: "เพิ่มเวลาทำการ", assignedToId: staff.id });
    const events = await prisma.questionEvent.findMany({ where: { questionId: q.id } });
    expect(events.map((event) => [event.type, event.note, event.actorId])).toEqual([["RETURNED", "เพิ่มเวลาทำการ", head.id]]);
    expect(templatesTo(staff.email)).toEqual(["question-assigned"]);
    expect(jobTo(staff.email)).toMatchObject({ vars: { note: "เพิ่มเวลาทำการ", number: q.number } });
    expect(templatesTo(ASKER)).toEqual([]);
  });

  it("a STAFF member cannot approve or return their own question in review: 403", async () => {
    await review(true);
    const staff = await person("writer", "STAFF");
    const q = await question({ status: "IN_REVIEW", assignedToId: staff.id, answeredById: staff.id, answerHtml: "<p>ร่าง</p>" });

    const seen = await seenOf(q.id);
    await expect(approveAnswer(staff, q.id, seen)).rejects.toMatchObject({ statusCode: 403 });
    await expect(returnAnswer(staff, q.id, seen, "ไม่")).rejects.toMatchObject({ statusCode: 403 });
    expect(await statusOf(q.id)).toBe("IN_REVIEW");
  });

  it("approve and return at the same moment: one wins, the other gets 409", async () => {
    await review(true);
    const headA = await person("head-a", "SUPERVISOR");
    const headB = await person("head-b", "SUPERVISOR");
    const staff = await person("writer", "STAFF");
    const q = await question({ status: "IN_REVIEW", assignedToId: staff.id, answeredById: staff.id, answerHtml: "<p>ร่าง</p>" });

    const seen = await seenOf(q.id);
    const results = await Promise.allSettled([approveAnswer(headA, q.id, seen), returnAnswer(headB, q.id, seen, "แก้")]);

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const rejected = results.filter((result) => result.status === "rejected");
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toMatchObject({ statusCode: 409, code: "QUESTION_CONFLICT" });
    const events = await eventsOf(q.id);
    expect(events).toHaveLength(1);
    expect(await statusOf(q.id)).toBe(events[0] === "ANSWERED" ? "ANSWERED" : "ASSIGNED");
  });

  it("approve or return from a page older than the answer (returned and sent again since): 409, nothing changes, no email", async () => {
    await review(true);
    const headA = await person("head-a", "SUPERVISOR");
    const headB = await person("head-b", "SUPERVISOR");
    const staff = await person("writer", "STAFF");
    const q = await question({ status: "IN_REVIEW", assignedToId: staff.id, answeredById: staff.id, answerHtml: "<p>v1</p>" });
    const stale = await seenOf(q.id);
    await returnAnswer(headB, q.id, stale, "แก้");
    await submitAnswer(staff, q.id, "<p>v2</p>");
    const before = await eventsOf(q.id);
    sent.mockClear();

    await expect(approveAnswer(headA, q.id, stale)).rejects.toMatchObject({ statusCode: 409, code: "QUESTION_CONFLICT" });
    await expect(approveAnswer(headA, q.id, stale, "<p>v1 แก้แล้ว</p>")).rejects.toMatchObject({ statusCode: 409, code: "QUESTION_CONFLICT" });
    await expect(returnAnswer(headA, q.id, stale, "อีกที")).rejects.toMatchObject({ statusCode: 409, code: "QUESTION_CONFLICT" });

    expect(await rowOf(q.id)).toMatchObject({ status: "IN_REVIEW", answerHtml: "<p>v2</p>", answerEmailStatus: "NONE" });
    expect(await eventsOf(q.id)).toEqual(before);
    expect(sent).not.toHaveBeenCalled();

    const fresh = (await getDeskQuestion(headA, q.id)).updatedAt;
    expect(fresh).toBe(await seenOf(q.id));
    await approveAnswer(headA, q.id, fresh);
    expect(await rowOf(q.id)).toMatchObject({ status: "ANSWERED", answerHtml: "<p>v2</p>" });
    expect(templatesTo(ASKER)).toEqual(["question-answered"]);
  });

  it("return with a fresh page works after a stale one was refused", async () => {
    await review(true);
    const head = await person("head", "SUPERVISOR");
    const staff = await person("writer", "STAFF");
    const q = await question({ status: "IN_REVIEW", assignedToId: staff.id, answeredById: staff.id, answerHtml: "<p>v1</p>" });
    const stale = await seenOf(q.id);
    await returnAnswer(head, q.id, stale, "แก้");
    await submitAnswer(staff, q.id, "<p>v2</p>");

    await expect(returnAnswer(head, q.id, stale, "อีกที")).rejects.toMatchObject({ statusCode: 409 });
    await returnAnswer(head, q.id, await seenOf(q.id), "อีกที");
    expect(await rowOf(q.id)).toMatchObject({ status: "ASSIGNED", reviewNote: "อีกที" });
  });

  it("return refuses an answer whose writer has left (inactive, or no assignee): 422, nothing changes; approve still works", async () => {
    await review(true);
    const head = await person("head", "SUPERVISOR");
    const gone = await person("gone", "STAFF", { isActive: false });
    const writer = await person("writer", "STAFF");
    const inactive = await question({ status: "IN_REVIEW", assignedToId: gone.id, answeredById: gone.id, answerHtml: "<p>คำตอบ</p>" });
    const nobody = await question({ status: "IN_REVIEW", assignedToId: null, answeredById: null, answerHtml: "<p>คำตอบ</p>" });
    const present = await question({ status: "IN_REVIEW", assignedToId: writer.id, answeredById: writer.id, answerHtml: "<p>คำตอบ</p>" });

    for (const q of [inactive, nobody]) {
      await expect(returnAnswer(head, q.id, await seenOf(q.id), "แก้")).rejects.toMatchObject({ statusCode: 422, code: "ASSIGNEE_INVALID" });
      expect(await rowOf(q.id)).toMatchObject({ status: "IN_REVIEW", reviewNote: null });
      expect(await eventsOf(q.id)).toEqual([]);
      const view = await getDeskQuestion(head, q.id);
      expect(view.writerGone).toBe(true);
      expect(view.can).toMatchObject({ approve: true, return: false });
    }
    expect(sent).not.toHaveBeenCalled();
    const view = await getDeskQuestion(head, present.id);
    expect(view.writerGone).toBe(false);
    expect(view.can).toMatchObject({ approve: true, return: true });

    for (const q of [inactive, nobody]) {
      await approveAnswer(head, q.id, await seenOf(q.id));
      expect(await statusOf(q.id)).toBe("ANSWERED");
    }
    expect(templatesTo(ASKER)).toEqual(["question-answered", "question-answered"]);
  });
});

describe("close", () => {
  it("close an OPEN question with notify and a note: CLOSED, PENDING, the asker gets question-closed with the note", async () => {
    const head = await person("head", "SUPERVISOR");
    const q = await question();

    await closeQuestion(head, q.id, { reason: "OUT_OF_SCOPE", note: "โปรดติดต่อฝ่ายทะเบียน", notify: true });

    const row = await rowOf(q.id);
    expect(row).toMatchObject({ status: "CLOSED", closedReason: "OUT_OF_SCOPE", closedNote: "โปรดติดต่อฝ่ายทะเบียน", closedById: head.id, answerEmailStatus: "PENDING" });
    expect(row.closedAt).not.toBeNull();
    const events = await prisma.questionEvent.findMany({ where: { questionId: q.id } });
    expect(events.map((event) => [event.type, event.actorId])).toEqual([["CLOSED", head.id]]);
    expect(templatesTo(ASKER)).toEqual(["question-closed"]);
    expect(jobTo(ASKER)).toMatchObject({ locale: "th", questionId: q.id, vars: { number: q.number, title: q.title, note: "โปรดติดต่อฝ่ายทะเบียน" } });
  });

  it("close with notify false: no email, answerEmailStatus NONE", async () => {
    const head = await person("head", "SUPERVISOR");
    const q = await question();

    await closeQuestion(head, q.id, { reason: "SPAM", notify: false });

    expect(await rowOf(q.id)).toMatchObject({ status: "CLOSED", closedReason: "SPAM", closedNote: null, answerEmailStatus: "NONE" });
    expect(sent).not.toHaveBeenCalled();
  });

  it("closing a PENDING_VERIFY question never emails, even with notify", async () => {
    const head = await person("head", "SUPERVISOR");
    const q = await question({ status: "PENDING_VERIFY", verifiedAt: null });

    await closeQuestion(head, q.id, { reason: "SPAM", note: "ไม่", notify: true });

    expect(await rowOf(q.id)).toMatchObject({ status: "CLOSED", answerEmailStatus: "NONE" });
    expect(sent).not.toHaveBeenCalled();
  });

  it("an ANSWERED question cannot be closed: 409; a STAFF member cannot close: 403 on their own, 404 on another", async () => {
    const head = await person("head", "SUPERVISOR");
    const staff = await person("writer", "STAFF");
    const answered = await question({ status: "ANSWERED" });
    const own = await question({ status: "ASSIGNED", assignedToId: staff.id });
    const another = await question();
    const input = { reason: "OTHER" as const, notify: false };

    await expect(closeQuestion(head, answered.id, input)).rejects.toMatchObject({ statusCode: 409, code: "QUESTION_CONFLICT" });
    await expect(closeQuestion(staff, own.id, input)).rejects.toMatchObject({ statusCode: 403 });
    await expect(closeQuestion(staff, another.id, input)).rejects.toMatchObject({ statusCode: 404 });
    expect(await statusOf(answered.id)).toBe("ANSWERED");
    expect(await statusOf(own.id)).toBe("ASSIGNED");
    expect(await statusOf(another.id)).toBe("OPEN");
  });

  it("the asker's page shows closedNote only when the asker was told", async () => {
    const head = await person("head", "SUPERVISOR");
    const told = await question();
    const silent = await question();

    await closeQuestion(head, told.id, { reason: "OTHER", note: "ตอบทางโทรศัพท์แล้ว", notify: true });
    await closeQuestion(head, silent.id, { reason: "OTHER", note: "ภายใน", notify: false });

    expect((await getAskerQuestion(told.id))?.closedNote).toBe("ตอบทางโทรศัพท์แล้ว");
    expect((await getAskerQuestion(silent.id))?.closedNote).toBeNull();
  });
});

describe("email status", () => {
  it("recordAnswerEmail moves only a PENDING status: sent to SENT, failed to FAILED with EMAIL_FAILED", async () => {
    const toSend = await question({ status: "ANSWERED", answerEmailStatus: "PENDING" });
    const toFail = await question({ status: "ANSWERED", answerEmailStatus: "PENDING" });
    const none = await question({ status: "CLOSED", answerEmailStatus: "NONE" });
    const done = await question({ status: "ANSWERED", answerEmailStatus: "SENT" });
    const lateSent = await question({ status: "ANSWERED", answerEmailStatus: "FAILED" });

    await recordAnswerEmail(toSend.id, "sent");
    // a send that succeeded after its failure was reported (a resend's job, or a stalled one) is true news
    await recordAnswerEmail(lateSent.id, "sent");
    await recordAnswerEmail(toFail.id, "failed");
    for (const id of [none.id, done.id]) {
      await recordAnswerEmail(id, "sent");
      await recordAnswerEmail(id, "failed");
    }

    expect((await rowOf(toSend.id)).answerEmailStatus).toBe("SENT");
    expect(await eventsOf(toSend.id)).toEqual([]);
    expect((await rowOf(toFail.id)).answerEmailStatus).toBe("FAILED");
    expect(await eventsOf(toFail.id)).toEqual(["EMAIL_FAILED"]);
    expect((await rowOf(none.id)).answerEmailStatus).toBe("NONE");
    expect((await rowOf(done.id)).answerEmailStatus).toBe("SENT");
    expect(await eventsOf(none.id)).toEqual([]);
    expect(await eventsOf(done.id)).toEqual([]);
    expect((await rowOf(lateSent.id)).answerEmailStatus).toBe("SENT");
    expect(await eventsOf(lateSent.id)).toEqual([]);
    // a late "failed" does not undo a FAILED → SENT
    await recordAnswerEmail(lateSent.id, "failed");
    expect((await rowOf(lateSent.id)).answerEmailStatus).toBe("SENT");
  });

  it("resend: only when FAILED, only a manager, sets PENDING, writes EMAIL_RESENT, queues the email the status owes", async () => {
    const head = await person("head", "SUPERVISOR");
    const staff = await person("writer", "STAFF");
    const sentAlready = await question({ status: "ANSWERED", answerEmailStatus: "SENT", answeredById: staff.id, answerHtml: "<p>ก</p>" });
    const answered = await question({ status: "ANSWERED", answerEmailStatus: "FAILED", answeredById: staff.id, answerHtml: "<p>คำตอบ</p>" });
    const closed = await question({ status: "CLOSED", answerEmailStatus: "FAILED", closedReason: "OTHER", closedNote: "ปิดแล้ว", askerEmail: "closed@example.com" });

    await expect(resendAnswerEmail(head, sentAlready.id)).rejects.toMatchObject({ statusCode: 409, code: "QUESTION_CONFLICT" });
    await expect(resendAnswerEmail(staff, answered.id)).rejects.toMatchObject({ statusCode: 403 });
    expect(sent).not.toHaveBeenCalled();

    await resendAnswerEmail(head, answered.id);
    expect((await rowOf(answered.id)).answerEmailStatus).toBe("PENDING");
    const events = await prisma.questionEvent.findMany({ where: { questionId: answered.id } });
    expect(events.map((event) => [event.type, event.actorId])).toEqual([["EMAIL_RESENT", head.id]]);
    expect(templatesTo(ASKER)).toEqual(["question-answered"]);
    expect(jobTo(ASKER)).toMatchObject({ questionId: answered.id, vars: { answerHtml: "<p>คำตอบ</p>" } });

    await resendAnswerEmail(head, closed.id);
    expect((await rowOf(closed.id)).answerEmailStatus).toBe("PENDING");
    expect(await eventsOf(closed.id)).toEqual(["EMAIL_RESENT"]);
    expect(templatesTo("closed@example.com")).toEqual(["question-closed"]);
    expect(jobTo("closed@example.com")).toMatchObject({ questionId: closed.id, vars: { note: "ปิดแล้ว" } });
  });

  it("a PENDING left for more than 10 minutes can be sent again; a fresh PENDING cannot", async () => {
    const head = await person("head", "SUPERVISOR");
    const staff = await person("writer", "STAFF");
    const stuck = await question({ status: "ANSWERED", answerEmailStatus: "PENDING", answeredById: staff.id, answerHtml: "<p>คำตอบ</p>" });
    const fresh = await question({ status: "ANSWERED", answerEmailStatus: "PENDING", answeredById: staff.id, answerHtml: "<p>คำตอบ</p>", askerEmail: "fresh@example.com" });
    await ageBy(stuck.id, 11);

    const stuckView = await getDeskQuestion(head, stuck.id);
    expect(stuckView.can.resend).toBe(true);
    expect(stuckView).toMatchObject({ emailFailed: false, emailStale: true });
    const freshView = await getDeskQuestion(head, fresh.id);
    expect(freshView.can.resend).toBe(false);
    expect(freshView).toMatchObject({ emailFailed: false, emailStale: false });
    const answered = await listDeskQuestions(head, { tab: "answered", page: 1, unverified: false });
    expect(answered.data.find((item) => item.id === stuck.id)).toMatchObject({ emailFailed: false, emailStale: true });
    expect(answered.data.find((item) => item.id === fresh.id)).toMatchObject({ emailFailed: false, emailStale: false });
    const failed = await question({ status: "ANSWERED", answerEmailStatus: "FAILED", answeredById: staff.id });
    await ageBy(failed.id, 11);
    expect(await getDeskQuestion(head, failed.id)).toMatchObject({ emailFailed: true, emailStale: false });
    expect((await getDeskQuestion(staff, stuck.id)).can.resend).toBe(false);

    await expect(resendAnswerEmail(head, fresh.id)).rejects.toMatchObject({ statusCode: 409, code: "QUESTION_CONFLICT" });
    expect(templatesTo("fresh@example.com")).toEqual([]);

    await resendAnswerEmail(head, stuck.id);
    expect((await rowOf(stuck.id)).answerEmailStatus).toBe("PENDING");
    expect(await eventsOf(stuck.id)).toEqual(["EMAIL_RESENT"]);
    expect(templatesTo(ASKER)).toEqual(["question-answered"]);
    // the resend made it fresh again
    expect((await getDeskQuestion(head, stuck.id)).can.resend).toBe(false);
  });

  it("the resent email carries the stored answer sanitized, whatever the stored html holds", async () => {
    const head = await person("head", "SUPERVISOR");
    const q = await question({ status: "ANSWERED", answerEmailStatus: "FAILED", answerHtml: '<p onclick="steal()">ไปที่ชั้น 2</p><script>alert(1)</script>' });
    await resendAnswerEmail(head, q.id);
    const html = (jobTo(ASKER)?.vars as { answerHtml: string }).answerHtml;
    expect(html).toBe("<p>ไปที่ชั้น 2</p>");
  });

  it("the answer email makes the answer's site-relative links absolute", async () => {
    const staff = await person("writer", "STAFF");
    const q = await question({ status: "ASSIGNED", assignedToId: staff.id });
    await submitAnswer(staff, q.id, '<p>ดู <a href="/th/a/fees">ค่าธรรมเนียม</a> และ <a href="https://other.example/x">ที่อื่น</a></p>');
    const html = (jobTo(ASKER)?.vars as { answerHtml: string }).answerHtml;
    expect(html).toContain(`href="${process.env.APP_URL}/th/a/fees"`);
    expect(html).toContain('href="https://other.example/x"');
    // the stored answer keeps the link as written
    expect((await rowOf(q.id)).answerHtml).toContain('href="/th/a/fees"');
  });
});

describe("reading", () => {
  it("getDeskQuestion shows a supervisor everything, hides other questions from STAFF, and says where a submit goes", async () => {
    const head = await person("head", "SUPERVISOR");
    const staff = await person("writer", "STAFF");
    const category = await prisma.category.create({
      data: { slug: "docs", translations: { create: [{ locale: "th", name: "เอกสาร" }, { locale: "en", name: "Documents" }] } },
    });
    const q = await question({ categoryId: category.id });
    const file = await prisma.questionAttachment.create({ data: { questionId: q.id, fileName: "photo.png", mimeType: "image/png", size: 12, storageKey: "desk-test-key" } });
    await prisma.questionEvent.create({ data: { questionId: q.id, type: "CREATED" } });
    await prisma.questionEvent.create({ data: { questionId: q.id, type: "CLOSED", actorId: head.id, note: "SPAM", createdAt: new Date(Date.now() + 1000) } });

    const seen = await getDeskQuestion(head, q.id);

    expect(seen).toMatchObject({
      id: q.id,
      number: q.number,
      status: "OPEN",
      categoryName: "เอกสาร",
      askerName: "สมชาย",
      askerEmail: ASKER,
      body: "ต้องใช้เอกสารอะไรบ้าง",
      locale: "th",
      assignedTo: null,
      answerHtml: null,
      emailFailed: false,
      emailStale: false,
      answerEmailStatus: "NONE",
      attachments: [{ id: file.id, fileName: "photo.png", size: 12 }],
    });
    expect(seen.events.map((event) => [event.type, event.actorName, event.note])).toEqual([
      ["CREATED", null, null],
      ["CLOSED", "head", "SPAM"],
    ]);
    expect(seen.can).toEqual({ assign: true, saveDraft: false, submit: false, approve: false, return: false, close: true, resend: false, convert: false });
    expect(seen.writerGone).toBe(false);
    expect(seen.updatedAt).toBe((await rowOf(q.id)).updatedAt.toISOString());

    await expect(getDeskQuestion(staff, q.id)).rejects.toMatchObject({ statusCode: 404 });
    await expect(getDeskQuestion(staff, MISSING)).rejects.toMatchObject({ statusCode: 404 });
    await expect(getDeskQuestion(staff, "not-a-uuid")).rejects.toMatchObject({ statusCode: 404 });

    await review(true);
    const mine = await question({ status: "ASSIGNED", assignedToId: staff.id, assignedAt: new Date() });
    const view = await getDeskQuestion(staff, mine.id);
    expect(view.submitGoesTo).toBe("review");
    expect(view.can).toEqual({ assign: false, saveDraft: true, submit: true, approve: false, return: false, close: false, resend: false, convert: false });
    expect((await getDeskQuestion(head, mine.id)).submitGoesTo).toBe("asker");
  });

  it("getDeskQuestion gives a stored answer back sanitized", async () => {
    const head = await person("head", "SUPERVISOR");
    const q = await question({ status: "ANSWERED", answerHtml: '<p onclick="steal()">ไปที่ <strong>ชั้น 2</strong></p><script>alert(1)</script>' });
    expect((await getDeskQuestion(head, q.id)).answerHtml).toBe("<p>ไปที่ <strong>ชั้น 2</strong></p>");
  });

  it("listDeskQuestions: tabs, search, pages and order", async () => {
    const head = await person("head", "SUPERVISOR");
    const staff = await person("writer", "STAFF");
    const at = (minutes: number) => new Date(Date.UTC(2026, 11, 1, 8, minutes));
    const pending = await question({ status: "PENDING_VERIFY", verifiedAt: null, createdAt: at(0) });
    const open2 = await question({ title: "Second Open", createdAt: at(2) });
    const open1 = await question({ title: "Certificate Renewal", createdAt: at(1) });
    const assignedHead = await question({ status: "ASSIGNED", assignedToId: head.id, assignedAt: at(10), createdAt: at(3) });
    const reviewHead = await question({ status: "IN_REVIEW", assignedToId: head.id, assignedAt: at(11), answeredById: head.id, createdAt: at(4) });
    const assignedStaff = await question({ status: "ASSIGNED", assignedToId: staff.id, assignedAt: at(12), createdAt: at(5) });
    const answeredOld = await question({ status: "ANSWERED", answeredById: staff.id, answeredAt: at(20), createdAt: at(6) });
    const answeredNew = await question({ status: "ANSWERED", answeredById: staff.id, answeredAt: at(30), createdAt: at(7) });
    const closedOld = await question({ status: "CLOSED", closedAt: at(40), createdAt: at(8) });
    const closedNew = await question({ status: "CLOSED", closedAt: at(50), createdAt: at(9) });
    const ids = async (tab: DeskTab | undefined, user = head, extra: { q?: string; unverified?: boolean; page?: number } = {}) => {
      const result = await listDeskQuestions(user, { tab, page: extra.page ?? 1, unverified: extra.unverified ?? false, q: extra.q });
      return result.data.map((item) => item.id);
    };

    expect(await ids("open")).toEqual([open1.id, open2.id]);
    expect(await ids("answering")).toEqual([assignedHead.id, assignedStaff.id]);
    expect(await ids("review")).toEqual([reviewHead.id]);
    expect(await ids("answered")).toEqual([answeredNew.id, answeredOld.id]);
    expect(await ids("closed")).toEqual([closedNew.id, closedOld.id]);
    expect(await ids("mine")).toEqual([assignedHead.id, reviewHead.id]);
    expect(await ids("open", head, { unverified: true })).toEqual([pending.id]);

    const staffOpen = await listDeskQuestions(staff, { tab: "open", page: 1, unverified: false });
    expect(staffOpen.tab).toBe("mine");
    expect(staffOpen.data.map((item) => item.id)).toEqual([assignedStaff.id]);
    expect(await ids("mineAnswered", staff)).toEqual([answeredNew.id, answeredOld.id]);

    const list = await listDeskQuestions(head, { tab: "answered", page: 1, unverified: false });
    expect(list.data[0]).toMatchObject({ status: "ANSWERED", since: at(30).toISOString(), emailFailed: false, assignedTo: null });
    const answering = await listDeskQuestions(head, { tab: "answering", page: 1, unverified: false });
    expect(answering.data[0]).toMatchObject({ since: at(10).toISOString(), assignedTo: { id: head.id, name: "head" } });
    expect((await listDeskQuestions(head, { tab: "open", page: 1, unverified: false })).data[0].since).toBe(at(1).toISOString());

    expect(await ids("open", head, { q: "renewal" })).toEqual([open1.id]);
    expect(await ids("open", head, { q: "CERTIFICATE" })).toEqual([open1.id]);
    expect(await ids("open", head, { q: `#${open2.number}` })).toEqual([open2.id]);
    expect(await ids("open", head, { q: String(open2.number) })).toEqual([open2.id]);
    expect(await ids("answered", head, { q: `#${open2.number}` })).toEqual([]);

    const everyTab: DeskTab[] = ["open", "answering", "review", "answered", "closed", "mine"];
    for (const tab of everyTab) expect(await ids(tab)).not.toContain(pending.id);
    for (const tab of ["mine", "mineAnswered"] as const) expect(await ids(tab, staff)).not.toContain(pending.id);

    for (let n = 0; n < 21; n += 1) await question({ title: `Extra ${n}`, createdAt: at(100 + n) });
    const first = await listDeskQuestions(head, { tab: "open", page: 1, unverified: false });
    expect(first.data).toHaveLength(20);
    expect(first.meta).toEqual({ page: 1, pageSize: 20, total: 23, totalPages: 2 });
    expect(first.data[0].id).toBe(open1.id);
    const second = await listDeskQuestions(head, { tab: "open", page: 2, unverified: false });
    expect(second.data).toHaveLength(3);
    expect(second.meta.page).toBe(2);
  });

  it("countDeskWork: supervisor = OPEN + IN_REVIEW + ASSIGNED to self; STAFF = ASSIGNED to self; USER = 0", async () => {
    const head = await person("head", "SUPERVISOR");
    const staff = await person("writer", "STAFF");
    const user = await person("user", "USER");
    await question();
    await question();
    await question({ status: "IN_REVIEW", assignedToId: staff.id });
    await question({ status: "ASSIGNED", assignedToId: head.id });
    await question({ status: "ASSIGNED", assignedToId: staff.id });
    await question({ status: "ASSIGNED", assignedToId: staff.id });
    await question({ status: "ANSWERED", answeredById: staff.id });
    await question({ status: "PENDING_VERIFY", verifiedAt: null });
    await question({ status: "CLOSED" });

    expect(await countDeskWork(head)).toBe(4);
    expect(await countDeskWork(staff)).toBe(2);
    expect(await countDeskWork(user)).toBe(0);
  });

  it("getDeskCounts: the numbers of the desk's tabs, the same as each tab's list total", async () => {
    const head = await person("head", "SUPERVISOR");
    const staff = await person("writer", "STAFF");
    const user = await person("user", "USER");
    await question();
    await question();
    await question({ status: "PENDING_VERIFY", verifiedAt: null });
    await question({ status: "ASSIGNED", assignedToId: head.id });
    await question({ status: "ASSIGNED", assignedToId: staff.id });
    await question({ status: "ASSIGNED", assignedToId: staff.id });
    await question({ status: "IN_REVIEW", assignedToId: staff.id, answeredById: staff.id });
    await question({ status: "IN_REVIEW", assignedToId: head.id, answeredById: head.id });
    await question({ status: "IN_REVIEW", assignedToId: head.id, answeredById: head.id });
    await question({ status: "ANSWERED", answeredById: staff.id });
    await question({ status: "CLOSED" });

    const totalOf = async (who: typeof head, tab: DeskTab) => (await listDeskQuestions(who, { tab, page: 1, unverified: false })).meta.total;

    const forHead = await getDeskCounts(head);
    expect(forHead).toEqual({ manager: true, open: 2, answering: 3, review: 3, mine: 3 });
    expect(forHead).toEqual({
      manager: true,
      open: await totalOf(head, "open"),
      answering: await totalOf(head, "answering"),
      review: await totalOf(head, "review"),
      mine: await totalOf(head, "mine"),
    });

    const forStaff = await getDeskCounts(staff);
    expect(forStaff).toEqual({ manager: false, open: 0, answering: 0, review: 0, mine: 3 });
    expect(forStaff?.mine).toBe(await totalOf(staff, "mine"));

    expect(await getDeskCounts(user)).toEqual({ manager: false, open: 0, answering: 0, review: 0, mine: 0 });
  });

  it("getDeskCounts answers null, without throwing, when the numbers cannot be read", async () => {
    const head = await person("head", "SUPERVISOR");
    const failing = vi.spyOn(prisma.question, "count").mockRejectedValueOnce(new Error("down"));
    try {
      expect(await getDeskCounts(head)).toBeNull();
    } finally {
      failing.mockRestore();
    }
  });

  it("listAssignees: active staff, supervisors and admins with their ASSIGNED count, sorted; STAFF gets 403", async () => {
    const anna = await person("anna", "ADMIN");
    const ben = await person("ben", "STAFF");
    const cara = await person("cara", "SUPERVISOR");
    const dan = await person("dan", "STAFF");
    await person("eve", "STAFF", { isActive: false });
    await person("fay", "USER");
    await question({ status: "ASSIGNED", assignedToId: dan.id });
    await question({ status: "ASSIGNED", assignedToId: dan.id });
    await question({ status: "ASSIGNED", assignedToId: cara.id });
    await question({ status: "IN_REVIEW", assignedToId: ben.id });
    await question({ status: "ANSWERED", answeredById: anna.id });

    expect(await listAssignees(cara)).toEqual([
      { id: anna.id, name: "anna", role: "ADMIN", open: 0 },
      { id: ben.id, name: "ben", role: "STAFF", open: 0 },
      { id: cara.id, name: "cara", role: "SUPERVISOR", open: 1 },
      { id: dan.id, name: "dan", role: "STAFF", open: 2 },
    ]);
    await expect(listAssignees(ben)).rejects.toMatchObject({ statusCode: 403 });
  });

  it("openDeskAttachment: a supervisor gets the file, a STAFF member not on the question and another question's file get null", async () => {
    const head = await person("head", "SUPERVISOR");
    const writer = await person("writer", "STAFF");
    const stranger = await person("stranger", "STAFF");
    const upload = { fileName: "photo.png", mimeType: "image/png", size: PNG.length, bytes: PNG };
    const ask = { title: "ขอใบรับรองได้ที่ไหน", body: "ต้องใช้เอกสารอะไรบ้าง", locale: "th" as const, name: "สมชาย", email: ASKER };
    const one = await createQuestion(ask, [upload], null);
    const two = await createQuestion(ask, [upload], null);
    await prisma.question.update({ where: { id: one.id }, data: { status: "ASSIGNED", assignedToId: writer.id, verifiedAt: new Date() } });
    const fileOne = await prisma.questionAttachment.findFirstOrThrow({ where: { questionId: one.id } });
    const fileTwo = await prisma.questionAttachment.findFirstOrThrow({ where: { questionId: two.id } });

    const opened = await openDeskAttachment(head, one.id, fileOne.id);
    expect(opened).toMatchObject({ fileName: "photo.png", mimeType: "image/png", size: PNG.length });
    expect(new Uint8Array(await new Response(opened!.stream).arrayBuffer())).toEqual(PNG);
    const own = await openDeskAttachment(writer, one.id, fileOne.id);
    expect(own).not.toBeNull();
    await own!.stream.cancel();

    expect(await openDeskAttachment(stranger, one.id, fileOne.id)).toBeNull();
    expect(await openDeskAttachment(head, one.id, fileTwo.id)).toBeNull();
    expect(await openDeskAttachment(head, "not-a-uuid", fileOne.id)).toBeNull();
  });
});
