import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("better-auth/next-js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("better-auth/next-js")>()),
  nextCookies: () => ({ id: "next-cookies" }),
}));
// Emails are asserted as queued jobs: no worker runs here, and nothing is sent.
// The desk service registers the outcome listener when the questions feature loads.
vi.mock("@/shared/lib/email/email.queue", () => ({ enqueueEmail: vi.fn(() => Promise.resolve()), setEmailOutcomeHandler: vi.fn() }));

import {
  createQuestion,
  deleteQuestions,
  getAskerQuestion,
  openAskerAttachment,
  questionIdOfRef,
  refOfQuestion,
  sweepUnverifiedQuestions,
  verifyQuestion,
} from "@/features/questions/server";
import { enqueueEmail } from "@/shared/lib/email/email.queue";
import { logger } from "@/shared/lib/infra/logger";
import { prisma } from "@/shared/lib/infra/prisma";
import { getFileStore } from "@/shared/lib/storage";
import { auth } from "@/features/auth/server";
import { authRequest } from "./auth-helpers";
import { resetContent, signedIn } from "./content-helpers";

const sent = vi.mocked(enqueueEmail);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
const upload = (fileName = "photo.png") => ({ fileName, mimeType: "image/png", size: PNG.length, bytes: PNG });
const input = { title: "ขอใบรับรองได้ที่ไหน", body: "ต้องใช้เอกสารอะไรบ้างครับ\nขอบคุณครับ", locale: "th" as const };
const anonymous = { ...input, name: "สมชาย", email: "asker@example.com" };
const stored = (key: string) => existsSync(path.join(process.env.UPLOAD_DIR!, key));
/** Every file in the test upload directory: compared before and after, since earlier tests leave theirs behind. */
const filesOnDisk = () => (existsSync(process.env.UPLOAD_DIR!) ? readdirSync(process.env.UPLOAD_DIR!).sort() : []);
const person = (email: string, role: "USER" | "STAFF" | "SUPERVISOR" | "ADMIN", extra: { isActive?: boolean; locale?: "th" | "en" } = {}) =>
  prisma.user.create({ data: { email, name: email.split("@")[0], role, emailVerified: true, ...extra } });
const asUser = (user: { id: string; name: string; email: string }) => ({ id: user.id, name: user.name, email: user.email, role: "USER" as const, locale: "th" as const });
const templatesTo = (address: string) => sent.mock.calls.filter(([job]) => job.to === address).map(([job]) => job.template);

beforeEach(async () => {
  await resetContent();
  await prisma.setting.deleteMany();
  sent.mockClear();
  sent.mockImplementation(() => Promise.resolve());
  vi.restoreAllMocks();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("createQuestion", () => {
  it("stores an anonymous question as unverified, with its files, and queues only the confirmation email", async () => {
    await person("head@example.com", "SUPERVISOR");

    const made = await createQuestion(anonymous, [upload(), upload("second.png")], null);

    expect(made.status).toBe("PENDING_VERIFY");
    expect(questionIdOfRef(made.ref)).toBe(made.id);
    const row = await prisma.question.findUniqueOrThrow({ where: { id: made.id }, include: { attachments: true, events: true } });
    expect(row).toMatchObject({ status: "PENDING_VERIFY", userId: null, verifiedAt: null, askerName: "สมชาย", askerEmail: "asker@example.com", locale: "th" });
    expect(row.attachments).toHaveLength(2);
    expect(row.attachments.every((file) => stored(file.storageKey))).toBe(true);
    expect(row.events.map((event) => event.type)).toEqual(["CREATED"]);
    expect(sent).toHaveBeenCalledTimes(1);
    expect(sent.mock.calls[0][0]).toMatchObject({ to: "asker@example.com", locale: "th", template: "question-verify", vars: { title: input.title, days: 7 } });
    expect((sent.mock.calls[0][0].vars as { url: string }).url).toBe(`${process.env.APP_URL}/th/questions/${made.ref}`);
  });

  it("stores a signed-in question as open under the account, and tells the asker and every active supervisor", async () => {
    const user = await person("user@example.com", "USER");
    await person("head@example.com", "SUPERVISOR", { locale: "en" });
    await person("closed-head@example.com", "SUPERVISOR", { isActive: false });
    await person("admin@example.com", "ADMIN");
    await person("staff@example.com", "STAFF");

    const made = await createQuestion({ ...input, name: "ignored", email: "ignored@example.com" }, [], asUser(user));

    expect(made.status).toBe("OPEN");
    const row = await prisma.question.findUniqueOrThrow({ where: { id: made.id } });
    expect(row).toMatchObject({ status: "OPEN", userId: user.id, askerName: "user", askerEmail: "user@example.com" });
    expect(row.verifiedAt).not.toBeNull();
    expect(templatesTo("user@example.com")).toEqual(["question-received"]);
    expect(templatesTo("head@example.com")).toEqual(["question-new"]);
    expect(sent.mock.calls.find(([job]) => job.to === "head@example.com")![0]).toMatchObject({
      locale: "en",
      vars: { number: row.number, url: `${process.env.APP_URL}/admin/questions/${made.id}` },
    });
    expect(sent).toHaveBeenCalledTimes(2);
  });

  it("tells the active admins when there is no active supervisor", async () => {
    const user = await person("user@example.com", "USER");
    await person("admin@example.com", "ADMIN");
    await person("closed-admin@example.com", "ADMIN", { isActive: false });
    await createQuestion(input, [], asUser(user));
    expect(templatesTo("admin@example.com")).toEqual(["question-new"]);
    expect(templatesTo("closed-admin@example.com")).toEqual([]);
  });

  it("refuses a category that does not exist or is hidden, and stores nothing", async () => {
    const hidden = await prisma.category.create({ data: { slug: "hidden", isActive: false } });
    for (const categoryId of [hidden.id, "0b0f6f0e-0000-4000-8000-00000000dead"]) {
      await expect(createQuestion({ ...anonymous, categoryId }, [upload()], null)).rejects.toMatchObject({ code: "CATEGORY_INVALID", statusCode: 422 });
    }
    expect(await prisma.question.count()).toBe(0);
    expect(sent).not.toHaveBeenCalled();
  });

  it("deletes the question and its files again when the confirmation email cannot be queued (503)", async () => {
    sent.mockRejectedValueOnce(new Error("redis down"));
    const logged = vi.spyOn(logger, "error");
    const before = filesOnDisk();
    await expect(createQuestion(anonymous, [upload()], null)).rejects.toMatchObject({ code: "MAIL_UNAVAILABLE", statusCode: 503 });
    expect(await prisma.question.count()).toBe(0);
    expect(await prisma.questionAttachment.count()).toBe(0);
    expect(filesOnDisk()).toEqual(before);
    expect(logged).toHaveBeenCalledWith("question verify email not queued", { component: "questions", questionId: expect.any(String), err: "Error" });
  });

  it("removes the files already written when the question cannot be stored", async () => {
    vi.spyOn(prisma.question, "create").mockRejectedValueOnce(new Error("db"));
    const before = filesOnDisk();
    await expect(createQuestion(anonymous, [upload(), upload("second.png")], null)).rejects.toThrow("db");
    expect(filesOnDisk()).toEqual(before);
    expect(await prisma.question.count()).toBe(0);
    expect(sent).not.toHaveBeenCalled();
  });

  it("fails before storing anything when the app secret is missing", async () => {
    const saved = process.env.BETTER_AUTH_SECRET;
    delete process.env.BETTER_AUTH_SECRET;
    const before = filesOnDisk();
    try {
      await expect(createQuestion(anonymous, [upload()], null)).rejects.toThrow();
    } finally {
      process.env.BETTER_AUTH_SECRET = saved;
    }
    expect(filesOnDisk()).toEqual(before);
    expect(await prisma.question.count()).toBe(0);
    expect(sent).not.toHaveBeenCalled();
  });

  it("cuts a long account name to 100 characters, and falls back to the address when the name is empty", async () => {
    const long = await prisma.user.create({ data: { email: "long@example.com", name: `\u0007${"ก".repeat(150)}`, role: "USER", emailVerified: true } });
    const made = await createQuestion(input, [], asUser(long));
    const row = await prisma.question.findUniqueOrThrow({ where: { id: made.id } });
    expect(Array.from(row.askerName)).toHaveLength(100);
    expect(row.askerName).toBe("ก".repeat(100));

    const blank = await prisma.user.create({ data: { email: "blank.name@example.com", name: " \u0001\u001f\u007f ", role: "USER", emailVerified: true } });
    const second = await createQuestion(input, [], asUser(blank));
    expect((await prisma.question.findUniqueOrThrow({ where: { id: second.id } })).askerName).toBe("blank.name");
  });

  it("writes the CREATED event without an actor, also for a signed-in asker (spec 2 §4)", async () => {
    const user = await person("user@example.com", "USER");
    const made = await createQuestion(input, [], asUser(user));
    expect(await prisma.questionEvent.findMany({ where: { questionId: made.id }, select: { type: true, actorId: true } })).toEqual([{ type: "CREATED", actorId: null }]);
  });

  it("removes the first file again when the second cannot be stored, and stores no row", async () => {
    const store = getFileStore();
    const put = store.put.bind(store);
    let calls = 0;
    vi.spyOn(store, "put").mockImplementation((key, bytes) => {
      calls += 1;
      return calls === 2 ? Promise.reject(new Error("disk full")) : put(key, bytes);
    });
    const before = filesOnDisk();
    await expect(createQuestion(anonymous, [upload(), upload("second.png")], null)).rejects.toThrow("disk full");
    expect(calls).toBe(2);
    expect(filesOnDisk()).toEqual(before);
    expect(await prisma.question.count()).toBe(0);
    expect(await prisma.questionAttachment.count()).toBe(0);
    expect(sent).not.toHaveBeenCalled();
  });

  it("keeps a signed-in question when its emails cannot be queued", async () => {
    const user = await person("user@example.com", "USER");
    sent.mockRejectedValue(new Error("redis down"));
    const made = await createQuestion(input, [], asUser(user));
    expect(await prisma.question.findUniqueOrThrow({ where: { id: made.id } })).toMatchObject({ status: "OPEN" });
  });
});

describe("verifyQuestion", () => {
  it("opens the question once, writes the event, and tells the asker and the supervisors", async () => {
    await person("head@example.com", "SUPERVISOR");
    const made = await createQuestion(anonymous, [], null);
    sent.mockClear();

    expect(await verifyQuestion(made.id)).toBe("verified");

    const row = await prisma.question.findUniqueOrThrow({ where: { id: made.id }, include: { events: { orderBy: { createdAt: "asc" } } } });
    expect(row.status).toBe("OPEN");
    expect(row.verifiedAt).not.toBeNull();
    expect(row.events.map((event) => event.type)).toEqual(["CREATED", "VERIFIED"]);
    expect(templatesTo("asker@example.com")).toEqual(["question-received"]);
    expect(templatesTo("head@example.com")).toEqual(["question-new"]);

    sent.mockClear();
    expect(await verifyQuestion(made.id)).toBe("already");
    expect(sent).not.toHaveBeenCalled();
    expect(await prisma.questionEvent.count({ where: { questionId: made.id } })).toBe(2);
  });

  it("verifies once when two requests race", async () => {
    const made = await createQuestion(anonymous, [], null);
    sent.mockClear();
    const results = await Promise.all([verifyQuestion(made.id), verifyQuestion(made.id)]);
    expect(results.sort()).toEqual(["already", "verified"]);
    expect(await prisma.questionEvent.count({ where: { questionId: made.id, type: "VERIFIED" } })).toBe(1);
    expect(templatesTo("asker@example.com")).toEqual(["question-received"]);
  });

  it("answers not_found for an id with no question", async () => {
    expect(await verifyQuestion("0b0f6f0e-0000-4000-8000-00000000dead")).toBe("not_found");
  });
});

describe("what the asker reads", () => {
  it("shows the question, its files and the four statuses, and never a draft", async () => {
    const category = await prisma.category.create({
      data: { slug: "docs", translations: { create: [{ locale: "th", name: "เอกสาร" }, { locale: "en", name: "Documents" }] } },
    });
    const made = await createQuestion({ ...anonymous, categoryId: category.id }, [upload()], null);

    const pending = await getAskerQuestion(made.id);
    expect(pending).toMatchObject({ status: "PENDING_VERIFY", title: input.title, body: input.body, categoryName: "เอกสาร", answerHtml: null });
    expect(pending!.attachments).toEqual([{ id: expect.any(String), fileName: "photo.png", size: PNG.length }]);

    const staff = await person("staff@example.com", "STAFF");
    await prisma.question.update({
      where: { id: made.id },
      data: { status: "ASSIGNED", assignedToId: staff.id, answerHtml: "<p>ร่าง</p>", reviewNote: "แก้ด้วย" },
    });
    expect(await getAskerQuestion(made.id)).toMatchObject({ status: "RECEIVED", answerHtml: null, answeredAt: null });
    expect(JSON.stringify(await getAskerQuestion(made.id))).not.toMatch(/staff|ร่าง|แก้ด้วย/);

    await prisma.question.update({
      where: { id: made.id },
      data: { status: "ANSWERED", answerHtml: '<p onclick="x()">คำตอบ</p><script>alert(1)</script>', answeredAt: new Date() },
    });
    const answered = await getAskerQuestion(made.id);
    expect(answered).toMatchObject({ status: "ANSWERED", answerHtml: "<p>คำตอบ</p>" });
    expect(answered!.answeredAt).not.toBeNull();
  });

  it("answers null for no question", async () => {
    expect(await getAskerQuestion("0b0f6f0e-0000-4000-8000-00000000dead")).toBeNull();
  });

  it("opens an attachment of the question, and nothing of another question", async () => {
    const first = await createQuestion(anonymous, [upload()], null);
    const second = await createQuestion({ ...anonymous, email: "other@example.com" }, [upload("other.png")], null);
    const file = await prisma.questionAttachment.findFirstOrThrow({ where: { questionId: first.id } });

    const opened = await openAskerAttachment(first.id, file.id);
    expect(opened).toMatchObject({ fileName: "photo.png", mimeType: "image/png", size: PNG.length });
    expect(new Uint8Array(await new Response(opened!.stream).arrayBuffer())).toEqual(PNG);
    expect(await openAskerAttachment(second.id, file.id)).toBeNull();
    expect(await openAskerAttachment(first.id, "0b0f6f0e-0000-4000-8000-00000000dead")).toBeNull();
  });

  it("makes and reads the link of a question", async () => {
    const made = await createQuestion(anonymous, [], null);
    expect(refOfQuestion(made.id)).toBe(made.ref);
    expect(questionIdOfRef(`${made.ref}x`)).toBeNull();
  });
});

describe("deleting", () => {
  it("deletes questions with their rows and their files", async () => {
    const made = await createQuestion(anonymous, [upload()], null);
    const key = (await prisma.questionAttachment.findFirstOrThrow()).storageKey;
    expect(await deleteQuestions([made.id])).toBe(1);
    expect(await prisma.question.count()).toBe(0);
    expect(await prisma.questionEvent.count()).toBe(0);
    expect(stored(key)).toBe(false);
    expect(await deleteQuestions([made.id])).toBe(0);
    expect(await deleteQuestions([])).toBe(0);
  });

  it("deletes a person's own questions with their files when they delete their account, and nobody else's", async () => {
    const { cookie, userId } = await signedIn("USER");
    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const mine = await createQuestion(input, [upload(), upload("second.png")], asUser(user));
    const other = await createQuestion(anonymous, [upload()], null);
    const keys = (await prisma.questionAttachment.findMany({ where: { questionId: mine.id } })).map((file) => file.storageKey);
    const otherKey = (await prisma.questionAttachment.findFirstOrThrow({ where: { questionId: other.id } })).storageKey;
    expect(keys.every(stored)).toBe(true);

    const res = await auth.handler(authRequest("/delete-user", { body: {}, cookie }));

    expect(res.status).toBe(200);
    expect(await prisma.user.count({ where: { id: userId } })).toBe(0);
    expect(await prisma.question.findMany({ select: { id: true } })).toEqual([{ id: other.id }]);
    expect(keys.some(stored)).toBe(false);
    expect(stored(otherKey)).toBe(true);
  });

  it("deletes nothing of a person whose account cannot be deleted (the last active admin)", async () => {
    const { cookie, userId } = await signedIn("ADMIN");
    const admin = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const made = await createQuestion(input, [upload()], { ...asUser(admin), role: "ADMIN" });
    const key = (await prisma.questionAttachment.findFirstOrThrow()).storageKey;

    expect((await auth.handler(authRequest("/delete-user", { body: {}, cookie }))).status).toBe(409);
    expect(await prisma.question.count({ where: { id: made.id } })).toBe(1);
    expect(stored(key)).toBe(true);
  });

  it("sweeps unverified questions older than seven days, and nothing else", async () => {
    const old = await createQuestion(anonymous, [upload()], null);
    const fresh = await createQuestion({ ...anonymous, email: "fresh@example.com" }, [], null);
    const verified = await createQuestion({ ...anonymous, email: "verified@example.com" }, [], null);
    await verifyQuestion(verified.id);
    const eightDaysAgo = new Date(Date.now() - 8 * 24 * 60 * 60_000);
    await prisma.question.updateMany({ where: { id: { in: [old.id, verified.id] } }, data: { createdAt: eightDaysAgo } });
    const key = (await prisma.questionAttachment.findFirstOrThrow({ where: { questionId: old.id } })).storageKey;

    expect(await sweepUnverifiedQuestions()).toBe(1);

    expect((await prisma.question.findMany({ select: { id: true } })).map((row) => row.id).sort()).toEqual([fresh.id, verified.id].sort());
    expect(stored(key)).toBe(false);
  });

  it("never sweeps an old question that was confirmed before the sweep", async () => {
    const made = await createQuestion(anonymous, [upload()], null);
    await prisma.question.update({ where: { id: made.id }, data: { createdAt: new Date(Date.now() - 8 * 24 * 60 * 60_000) } });
    expect(await verifyQuestion(made.id)).toBe("verified");
    expect(await sweepUnverifiedQuestions()).toBe(0);
    expect(await prisma.question.findUniqueOrThrow({ where: { id: made.id } })).toMatchObject({ status: "OPEN" });
  });

  it("never deletes a question confirmed while the sweep runs", async () => {
    const made = await createQuestion(anonymous, [upload()], null);
    await prisma.question.update({ where: { id: made.id }, data: { createdAt: new Date(Date.now() - 8 * 24 * 60 * 60_000) } });
    const key = (await prisma.questionAttachment.findFirstOrThrow({ where: { questionId: made.id } })).storageKey;

    // A confirmation in flight: the row is already OPEN in an uncommitted transaction, which holds its lock while the
    // sweep starts on another connection. Whatever the sweep read before the commit, its delete must re-check the row.
    let swept!: Promise<number>;
    await prisma.$transaction(async (tx) => {
      await tx.question.updateMany({ where: { id: made.id, status: "PENDING_VERIFY" }, data: { status: "OPEN", verifiedAt: new Date() } });
      swept = sweepUnverifiedQuestions();
      await new Promise((resolve) => setTimeout(resolve, 300));
    });

    expect(await swept).toBe(0);
    expect(await prisma.question.findUniqueOrThrow({ where: { id: made.id } })).toMatchObject({ status: "OPEN" });
    expect(stored(key)).toBe(true);
  });

  it("lets a confirmation that meets a swept question answer without throwing", async () => {
    const made = await createQuestion(anonymous, [], null);
    await prisma.question.update({ where: { id: made.id }, data: { createdAt: new Date(Date.now() - 8 * 24 * 60 * 60_000) } });
    const [swept, verified] = await Promise.all([sweepUnverifiedQuestions(), verifyQuestion(made.id)]);
    expect(["verified", "already", "not_found"]).toContain(verified);
    expect(swept + (verified === "verified" ? 1 : 0)).toBe(1);
  });
});
