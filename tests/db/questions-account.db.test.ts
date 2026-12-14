import { existsSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("better-auth/next-js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("better-auth/next-js")>()),
  nextCookies: () => ({ id: "next-cookies" }),
}));
// Emails are asserted as queued jobs. The rest of the queue module stays: the desk service registers its outcome listener.
vi.mock("@/shared/lib/email/email.queue", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/shared/lib/email/email.queue")>()),
  enqueueEmail: vi.fn(() => Promise.resolve()),
}));

import { GET as myAttachmentRoute } from "@/app/api/v1/account/questions/[id]/attachments/[attachmentId]/route";
import { POST as askRoute } from "@/app/api/v1/public/questions/route";
import { auth } from "@/features/auth/server";
import { deleteQuestionsOfUser } from "@/features/questions/cleanup";
import {
  approveAnswer,
  claimQuestions,
  createQuestion,
  getMyQuestion,
  getMyQuestionRef,
  listMyQuestions,
  MY_QUESTIONS_PAGE_SIZE,
  openMyAttachment,
  questionIdOfRef,
  refOfQuestion,
  verifyQuestion,
} from "@/features/questions/server";
import { saveQuestionSettings } from "@/features/settings/server";
import { enqueueEmail } from "@/shared/lib/email/email.queue";
import { prisma } from "@/shared/lib/infra/prisma";
import { RATE_LIMIT_KEY_PREFIX } from "@/shared/lib/infra/rate-limit";
import { redis } from "@/shared/lib/infra/redis";
import { authRequest } from "./auth-helpers";
import { apiRequest, ctx, resetContent, signedIn } from "./content-helpers";

const sent = vi.mocked(enqueueEmail);
const APP = process.env.APP_URL!.replace(/\/$/, "");
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
const upload = (fileName = "photo.png") => ({ fileName, mimeType: "image/png", size: PNG.length, bytes: PNG });
const input = { title: "ขอใบรับรองได้ที่ไหน", body: "ต้องใช้เอกสารอะไรบ้างครับ", locale: "th" as const };
const stored = (key: string) => existsSync(path.join(process.env.UPLOAD_DIR!, key));
const MISSING = "0b0f6f0e-0000-4000-8000-00000000dead";

const person = (email: string, role: "USER" | "STAFF" | "SUPERVISOR" | "ADMIN" = "USER", extra: { emailVerified?: boolean } = {}) =>
  prisma.user.create({ data: { email, name: email.split("@")[0], role, emailVerified: true, ...extra } });
const asUser = (user: { id: string; name: string; email: string }) => ({ id: user.id, name: user.name, email: user.email, role: "USER" as const, locale: "th" as const });
const question = (data: Record<string, unknown> = {}) =>
  prisma.question.create({
    data: { status: "OPEN", locale: "th", title: "ขอใบรับรองได้ที่ไหน", body: "ต้องใช้เอกสารอะไรบ้าง", askerName: "สมชาย", askerEmail: "user@example.com", verifiedAt: new Date(), ...data } as never,
  });
const rowOf = (id: string) => prisma.question.findUniqueOrThrow({ where: { id } });
const eventsOf = (id: string) => prisma.questionEvent.findMany({ where: { questionId: id } });
const templatesTo = (address: string) => sent.mock.calls.filter(([job]) => job.to === address).map(([job]) => job.template);
const accountPage = (locale: string, id: string) => `${APP}/${locale}/account/questions/${id}`;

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

describe("claimQuestions", () => {
  it("binds the unbound questions of the account's address (any case), and nothing else", async () => {
    const user = await person("User@Example.com");
    const other = await person("other@example.com");
    const a = await question({ status: "OPEN" });
    const b = await question({ status: "ANSWERED", answerHtml: "<p>ตอบ</p>", answeredAt: new Date() });
    const strange = await question({ askerEmail: "stranger@example.com" });
    const theirs = await question({ userId: other.id });

    expect(await claimQuestions({ id: user.id })).toEqual({ bound: 2 });

    expect((await rowOf(a.id)).userId).toBe(user.id);
    expect((await rowOf(b.id)).userId).toBe(user.id);
    expect((await rowOf(strange.id)).userId).toBeNull();
    expect((await rowOf(theirs.id)).userId).toBe(other.id);
  });

  it("leaves updatedAt as it was, so a supervisor's approve with the token read before the claim still succeeds", async () => {
    await saveQuestionSettings({ questionMode: "OPEN", answerReview: true });
    const user = await person("user@example.com");
    const head = await person("head@example.com", "SUPERVISOR");
    const writer = await person("writer@example.com", "STAFF");
    const review = await question({ status: "IN_REVIEW", assignedToId: writer.id, answeredById: writer.id, answerHtml: "<p>ร่าง</p>" });
    const answered = await question({ status: "ANSWERED", answerHtml: "<p>ตอบ</p>", answeredAt: new Date() });
    const seen = (await rowOf(review.id)).updatedAt.toISOString();
    const answeredAt = (await rowOf(answered.id)).updatedAt.toISOString();
    await new Promise((resolve) => setTimeout(resolve, 5));

    expect(await claimQuestions({ id: user.id })).toEqual({ bound: 2 });

    expect((await rowOf(review.id)).updatedAt.toISOString()).toBe(seen);
    expect((await rowOf(answered.id)).updatedAt.toISOString()).toBe(answeredAt);
    expect((await rowOf(review.id)).userId).toBe(user.id);
    await approveAnswer({ id: head.id, name: head.name, email: head.email, role: "SUPERVISOR", locale: "th" }, review.id, seen);
    expect((await rowOf(review.id)).status).toBe("ANSWERED");
  });

  it("binds a PENDING_VERIFY question without confirming it: no event, no email; the list shows it waiting", async () => {
    const user = await person("user@example.com");
    await person("head@example.com", "SUPERVISOR");
    const q = await question({ status: "PENDING_VERIFY", verifiedAt: null, locale: "en" });

    expect(await claimQuestions({ id: user.id })).toEqual({ bound: 1 });

    expect(await rowOf(q.id)).toMatchObject({ status: "PENDING_VERIFY", userId: user.id, verifiedAt: null });
    expect(await eventsOf(q.id)).toHaveLength(0);
    expect(sent).not.toHaveBeenCalled();
    expect((await listMyQuestions(user.id, 1)).data).toEqual([expect.objectContaining({ id: q.id, status: "PENDING_VERIFY" })]);
  });

  it("the owner then confirms it: OPEN, a VERIFIED event, the desk is told, and the asker with the account page", async () => {
    const user = await person("user@example.com");
    await person("head@example.com", "SUPERVISOR");
    const q = await question({ status: "PENDING_VERIFY", verifiedAt: null, locale: "en" });
    await claimQuestions({ id: user.id });

    expect(await verifyQuestion(q.id)).toBe("verified");

    const row = await rowOf(q.id);
    expect(row).toMatchObject({ status: "OPEN", userId: user.id });
    expect(row.verifiedAt).not.toBeNull();
    const events = await eventsOf(q.id);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ type: "VERIFIED", actorId: null });
    expect(templatesTo("head@example.com")).toEqual(["question-new"]);
    expect(templatesTo("user@example.com")).toEqual(["question-received"]);
    const received = sent.mock.calls.find(([job]) => job.to === "user@example.com")![0];
    expect(received).toMatchObject({ locale: "en", vars: { number: q.number, url: accountPage("en", q.id) } });
  });

  it("an unbound question confirmed by its link still gets the signed link in its email", async () => {
    await person("head@example.com", "SUPERVISOR");
    const q = await question({ status: "PENDING_VERIFY", verifiedAt: null, askerEmail: "loose@example.com" });

    expect(await verifyQuestion(q.id)).toBe("verified");

    const received = sent.mock.calls.find(([job]) => job.to === "loose@example.com")![0];
    expect(received).toMatchObject({ template: "question-received", vars: { url: `${APP}/th/questions/${refOfQuestion(q.id)}` } });
  });

  it("keeps the status of every claimed question: no event, no email", async () => {
    const user = await person("user@example.com");
    await person("head@example.com", "SUPERVISOR");
    const open = await question({ status: "OPEN" });
    const review = await question({ status: "IN_REVIEW" });

    expect(await claimQuestions({ id: user.id })).toEqual({ bound: 2 });

    expect((await rowOf(open.id)).status).toBe("OPEN");
    expect((await rowOf(review.id)).status).toBe("IN_REVIEW");
    expect(await prisma.questionEvent.count()).toBe(0);
    expect(sent).not.toHaveBeenCalled();
  });

  it("changes nothing the second time", async () => {
    const user = await person("user@example.com");
    await question({ status: "PENDING_VERIFY", verifiedAt: null });
    expect(await claimQuestions({ id: user.id })).toEqual({ bound: 1 });

    expect(await claimQuestions({ id: user.id })).toEqual({ bound: 0 });
    expect(await prisma.questionEvent.count()).toBe(0);
    expect(sent).not.toHaveBeenCalled();
  });

  it("claims nothing for an account whose address is not proven", async () => {
    const user = await person("user@example.com", "USER", { emailVerified: false });
    const q = await question({ status: "PENDING_VERIFY", verifiedAt: null });

    expect(await claimQuestions({ id: user.id })).toEqual({ bound: 0 });
    expect(await rowOf(q.id)).toMatchObject({ userId: null, status: "PENDING_VERIFY" });
    expect(sent).not.toHaveBeenCalled();
  });

  it("binds an unconfirmed question a supervisor closed, without reopening it", async () => {
    const user = await person("user@example.com");
    const q = await question({ status: "CLOSED", verifiedAt: null, closedAt: new Date() });

    expect(await claimQuestions({ id: user.id })).toEqual({ bound: 1 });
    expect(await rowOf(q.id)).toMatchObject({ userId: user.id, status: "CLOSED", verifiedAt: null });
    expect(await prisma.questionEvent.count()).toBe(0);
    expect(sent).not.toHaveBeenCalled();
  });

  it("two claims at the same moment bind each question once", async () => {
    const user = await person("user@example.com");
    const first = await question({ status: "PENDING_VERIFY", verifiedAt: null });
    const second = await question({ status: "OPEN" });

    const results = await Promise.all([claimQuestions({ id: user.id }), claimQuestions({ id: user.id })]);

    expect(results.reduce((sum, r) => sum + r.bound, 0)).toBe(2);
    for (const q of [first, second]) expect((await rowOf(q.id)).userId).toBe(user.id);
    expect(await prisma.questionEvent.count()).toBe(0);
    expect(sent).not.toHaveBeenCalled();
  });
});

describe("getMyQuestionRef", () => {
  it("gives the owner a ref that resolves to the question; null to another account, an unknown id or a malformed one", async () => {
    const user = await person("user@example.com");
    const other = await person("other@example.com");
    const q = await question({ userId: user.id, status: "PENDING_VERIFY", verifiedAt: null });

    const ref = await getMyQuestionRef(user.id, q.id);
    expect(ref).not.toBeNull();
    expect(questionIdOfRef(ref!)).toBe(q.id);
    expect(await getMyQuestionRef(other.id, q.id)).toBeNull();
    expect(await getMyQuestionRef(user.id, MISSING)).toBeNull();
    expect(await getMyQuestionRef(user.id, "not-a-uuid")).toBeNull();
  });
});

describe("listMyQuestions and getMyQuestion", () => {
  it("lists only the account's questions, newest first, 20 a page, with the asker's statuses", async () => {
    const user = await person("user@example.com");
    const other = await person("other@example.com");
    await question({ userId: other.id });
    const base = Date.now() - 60 * 60_000;
    const made: Array<{ id: string }> = [];
    for (let i = 0; i < 21; i++) {
      made.push(await question({ userId: user.id, createdAt: new Date(base + i * 1000), status: i === 20 ? "IN_REVIEW" : i === 19 ? "ANSWERED" : "OPEN", answeredAt: i === 19 ? new Date() : null }));
    }

    const first = await listMyQuestions(user.id, 1);
    expect(MY_QUESTIONS_PAGE_SIZE).toBe(20);
    expect(first.meta).toEqual({ page: 1, perPage: 20, total: 21, totalPages: 2 });
    expect(first.data).toHaveLength(20);
    expect(first.data[0]).toMatchObject({ id: made[20].id, status: "RECEIVED", answeredAt: null });
    expect(first.data[1]).toMatchObject({ id: made[19].id, status: "ANSWERED" });
    expect(first.data[1].answeredAt).not.toBeNull();
    expect(typeof first.data[0].createdAt).toBe("string");
    const second = await listMyQuestions(user.id, 2);
    expect(second.data.map((row) => row.id)).toEqual([made[0].id]);

    const nobody = await person("nobody@example.com");
    expect(await listMyQuestions(nobody.id, 1)).toEqual({ data: [], meta: { page: 1, perPage: 20, total: 0, totalPages: 1 } });
  });

  it("gives the owner their question (the answer only once ANSWERED), and null to anyone else, an unknown id or a malformed one", async () => {
    const user = await person("user@example.com");
    const other = await person("other@example.com");
    const q = await question({ userId: user.id, status: "IN_REVIEW", answerHtml: "<p>ร่าง</p>" });

    expect(await getMyQuestion(user.id, q.id)).toMatchObject({ id: q.id, status: "RECEIVED", answerHtml: null });
    await prisma.question.update({ where: { id: q.id }, data: { status: "ANSWERED", answeredAt: new Date() } });
    expect(await getMyQuestion(user.id, q.id)).toMatchObject({ status: "ANSWERED", answerHtml: "<p>ร่าง</p>" });
    expect(await getMyQuestion(other.id, q.id)).toBeNull();
    expect(await getMyQuestion(user.id, MISSING)).toBeNull();
    expect(await getMyQuestion(user.id, "not-a-uuid")).toBeNull();
  });

  it("opens an attachment for the owner only, and only of that question", async () => {
    const user = await person("user@example.com");
    const other = await person("other@example.com");
    const mine = await createQuestion(input, [upload()], asUser(user));
    const second = await createQuestion(input, [], asUser(user));
    const file = await prisma.questionAttachment.findFirstOrThrow({ where: { questionId: mine.id } });

    const opened = await openMyAttachment(user.id, mine.id, file.id);
    expect(opened).toMatchObject({ fileName: "photo.png", mimeType: "image/png", size: PNG.length });
    expect(new Uint8Array(await new Response(opened!.stream).arrayBuffer())).toEqual(PNG);
    expect(await openMyAttachment(other.id, mine.id, file.id)).toBeNull();
    expect(await openMyAttachment(user.id, second.id, file.id)).toBeNull();
    expect(await openMyAttachment(user.id, "not-a-uuid", file.id)).toBeNull();
    expect(await openMyAttachment(user.id, mine.id, "not-a-uuid")).toBeNull();
  });
});

describe("asking while signed in", () => {
  it("links the question-received email to the account page", async () => {
    const user = await person("user@example.com");
    const made = await createQuestion({ ...input, locale: "en" }, [], asUser(user));
    const received = sent.mock.calls.find(([job]) => job.template === "question-received")![0];
    expect((received.vars as { url: string }).url).toBe(accountPage("en", made.id));
  });

  it("the API answers a signed-in caller { status: OPEN, id } without a link, and an anonymous one PENDING_VERIFY only", async () => {
    const keys = await redis!.keys(`${RATE_LIMIT_KEY_PREFIX}*user@example.com*`);
    if (keys.length > 0) await redis!.del(...keys);
    const { cookie } = await signedIn("USER");
    const post = async (data: Record<string, string>, withCookie?: string) => {
      const form = new FormData();
      for (const [key, value] of Object.entries(data)) form.set(key, value);
      const encoded = new Response(form);
      const body = await encoded.arrayBuffer();
      const headers: Record<string, string> = {
        "x-forwarded-for": `198.18.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`,
        "content-type": encoded.headers.get("content-type")!,
        "content-length": String(body.byteLength),
        origin: process.env.APP_URL!,
      };
      if (withCookie) headers.cookie = withCookie;
      return askRoute(new Request(`${process.env.APP_URL}/api/v1/public/questions`, { method: "POST", headers, body }));
    };

    const mine = await post(input, cookie);
    expect(mine.status).toBe(201);
    const row = await prisma.question.findFirstOrThrow();
    expect(await mine.json()).toEqual({ success: true, data: { status: "OPEN", id: row.id } });

    const theirs = await post({ ...input, name: "สมชาย", email: `asker-${Math.random().toString(36).slice(2, 10)}@example.com` });
    expect(theirs.status).toBe(201);
    expect(await theirs.json()).toEqual({ success: true, data: { status: "PENDING_VERIFY" } });
  });
});

describe("deleting an account", () => {
  it("deletes the bound questions with files and events, and the unbound ones of a proven address only", async () => {
    const user = await person("user@example.com");
    const unproven = await person("unproven@example.com", "USER", { emailVerified: false });
    const bound = await createQuestion(input, [upload()], asUser(user));
    const loose = await createQuestion({ ...input, name: "สมชาย", email: "USER@example.com" }, [upload()], null);
    const kept = await createQuestion({ ...input, name: "สมชาย", email: "unproven@example.com" }, [], null);
    await createQuestion(input, [], asUser(unproven));
    const stranger = await createQuestion({ ...input, name: "สมชาย", email: "stranger@example.com" }, [], null);
    const keys = (await prisma.questionAttachment.findMany()).map((file) => file.storageKey);
    expect(keys.every(stored)).toBe(true);

    expect(await deleteQuestionsOfUser(user.id)).toBe(2);
    expect(await prisma.question.count({ where: { id: { in: [bound.id, loose.id] } } })).toBe(0);
    expect(await prisma.questionEvent.count({ where: { questionId: { in: [bound.id, loose.id] } } })).toBe(0);
    expect(keys.some(stored)).toBe(false);

    expect(await deleteQuestionsOfUser(unproven.id)).toBe(1);
    expect((await prisma.question.findMany({ select: { id: true } })).map((row) => row.id).sort()).toEqual([kept.id, stranger.id].sort());
  });

  it("the account deletion flow takes the bound and the unbound questions of the address; an article made from one stays", async () => {
    const { cookie, userId } = await signedIn("USER");
    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const bound = await createQuestion(input, [], asUser(user));
    const loose = await createQuestion({ ...input, name: "สมชาย", email: "user@example.com" }, [], null);
    const article = await prisma.article.create({ data: { sourceQuestionId: loose.id } });

    const res = await auth.handler(authRequest("/delete-user", { body: {}, cookie }));

    expect(res.status).toBe(200);
    expect(await prisma.question.count({ where: { id: { in: [bound.id, loose.id] } } })).toBe(0);
    expect(await prisma.article.findUniqueOrThrow({ where: { id: article.id } })).toMatchObject({ sourceQuestionId: null });
  });
});

describe("GET /api/v1/account/questions/[id]/attachments/[attachmentId]", () => {
  it("answers 401 anonymous, 404 for another account's question, and the file as a download for its owner", async () => {
    const owner = await signedIn("USER");
    const other = await signedIn("STAFF");
    const user = await prisma.user.findUniqueOrThrow({ where: { id: owner.userId } });
    const made = await createQuestion(input, [upload()], asUser(user));
    const file = await prisma.questionAttachment.findFirstOrThrow({ where: { questionId: made.id } });
    const path = `/api/v1/account/questions/${made.id}/attachments/${file.id}`;
    const params = ctx({ id: made.id, attachmentId: file.id });

    expect((await myAttachmentRoute(apiRequest("GET", path), params)).status).toBe(401);
    expect((await myAttachmentRoute(apiRequest("GET", path, { cookie: other.cookie }), params)).status).toBe(404);

    const res = await myAttachmentRoute(apiRequest("GET", path, { cookie: owner.cookie }), params);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-disposition")).toMatch(/^attachment;/);
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(PNG);
  });
});
