import "server-only";
import { sanitizeHtml, toPlainText } from "@/features/articles/draft";
import { STAFF_ROLES, type Role } from "@/features/auth/roles";
import type { CurrentUser } from "@/features/auth/server";
import { getQuestionSettings } from "@/features/settings/server";
import type { Prisma } from "@/generated/prisma";
import { logger } from "@/shared/lib/infra/logger";
import { prisma } from "@/shared/lib/infra/prisma";
import { AppError, errors } from "@/shared/lib/utils/errors";
import { openAttachment, refOfQuestion } from "./ask.service";
import { EMAIL_PENDING_STALE_MS } from "./constants";
import type { DeskCounts, DeskListItem, DeskQuestion } from "./desk.types";
import { conflict } from "./errors";
import { DESK_PAGE_SIZE, type CloseInput, type DeskListQuery } from "./desk.validation";
import { recordAnswerEmail, registerAnswerEmailStatus } from "./email-status";
import { notifyAssignee, notifyDesk, sendAskerResult } from "./notify";
import { assignable, transition, type QuestionAction, type QuestionStatus } from "./transitions";
import { canConvert, canSeeQuestion, defaultDeskTab, deskTabsFor, deskTabWhere, isQuestionManager, type DeskTab } from "./visibility";

// The web process hears the outcome of the asker emails it queues inline (no worker) too.
registerAnswerEmailStatus();

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const answerRequired = () => new AppError("ANSWER_REQUIRED", "กรุณาเขียนคำตอบก่อนส่ง", 422);
const writerGone = () => new AppError("ASSIGNEE_INVALID", "ผู้เขียนคำตอบไม่อยู่แล้ว กรุณามอบหมายใหม่หรืออนุมัติ", 422);
/** Before this moment, an email still PENDING is taken as lost and may be sent again. */
const staleBefore = () => new Date(Date.now() - EMAIL_PENDING_STALE_MS);
const errName = (err: unknown) => (err instanceof Error ? err.name : typeof err);

/** The row every action starts from. 404 when it does not exist or this person may not see it. */
async function load(user: CurrentUser, id: string) {
  if (!UUID.test(id)) throw errors.notFound();
  const row = await prisma.question.findUnique({
    where: { id },
    select: {
      id: true,
      number: true,
      title: true,
      locale: true,
      askerEmail: true,
      status: true,
      assignedToId: true,
      answeredById: true,
      answerHtml: true,
      answerEmailStatus: true,
      closedNote: true,
      updatedAt: true,
    },
  });
  if (!row || !canSeeQuestion(user, row)) throw errors.notFound();
  return row;
}

/**
 * Approve and return act on the answer the reviewer read: `seen` is the page's `updatedAt`. A page older than the row
 * (the answer was returned and sent again since, same status, same assignee) is a conflict, not a silent overwrite.
 */
function assertSeen(row: { updatedAt: Date }, seen: string): void {
  if (row.updatedAt.toISOString() !== seen) throw conflict();
}

/** transition() decides; a refusal becomes 403 or 409. */
function next(row: { status: QuestionStatus; assignedToId: string | null }, action: QuestionAction, user: CurrentUser, answerReview: boolean): QuestionStatus {
  const result = transition(row, action, { id: user.id, role: user.role }, { answerReview });
  if (result.ok) return result.next;
  throw result.reason === "forbidden" ? errors.forbidden() : conflict();
}

/**
 * One conditional update and, when it changed the row, its event, in one transaction. `where` repeats what the action
 * was checked against, so a request that got there first turns this one into a conflict (spec 2 §5).
 */
async function write(
  id: string,
  where: Prisma.QuestionWhereInput,
  data: Prisma.QuestionUncheckedUpdateManyInput,
  event: { type: Prisma.QuestionEventUncheckedCreateInput["type"]; actorId: string; note?: string | null } | null,
): Promise<void> {
  const changed = await prisma.$transaction(async (tx) => {
    const { count } = await tx.question.updateMany({ where: { ...where, id }, data });
    if (count !== 1) return false;
    if (event) await tx.questionEvent.create({ data: { questionId: id, type: event.type, actorId: event.actorId, note: event.note ?? null } });
    return true;
  });
  if (!changed) throw conflict();
}

const done = (action: string, questionId: string, actorId: string) => logger.info(`question ${action}`, { component: "questions", questionId, actorId });

/**
 * Queue the email owed to the asker, after the answer or the closing is stored. Never throws: the question keeps its
 * new state whatever the mail queue does; a job that could not be queued marks it FAILED (spec 2 §10, §11).
 */
async function deliver(id: string): Promise<void> {
  try {
    const row = await prisma.question.findUniqueOrThrow({
      where: { id },
      select: { id: true, number: true, title: true, locale: true, askerEmail: true, status: true, answerHtml: true, closedNote: true },
    });
    // Moved on before the email was queued: nothing to send, but the PENDING must not stay (spec 2 §10).
    if (row.status !== "ANSWERED" && row.status !== "CLOSED") {
      await recordAnswerEmail(id, "failed");
      return;
    }
    await sendAskerResult({ ...row, status: row.status }, refOfQuestion(id));
  } catch (err) {
    try {
      await recordAnswerEmail(id, "failed");
    } catch {
      // the status stays PENDING; the error below is the one worth reading
    }
    logger.error("asker email not queued", { component: "questions", questionId: id, err: errName(err) });
  }
}

/** Hand a question to an active member of staff (a supervisor or admin may take it themself). */
export async function assignQuestion(user: CurrentUser, id: string, assigneeId: string): Promise<void> {
  const row = await load(user, id);
  const settings = await getQuestionSettings();
  const to = next(row, "assign", user, settings.answerReview);
  const assignee = UUID.test(assigneeId)
    ? await prisma.user.findUnique({ where: { id: assigneeId }, select: { id: true, role: true, isActive: true } })
    : null;
  if (!assignee || !assignable(assignee)) throw new AppError("ASSIGNEE_INVALID", "ผู้ตอบที่เลือกไม่พร้อมรับงาน", 422);
  await write(
    id,
    { status: row.status, assignedToId: row.assignedToId },
    { status: to, assignedToId: assignee.id, assignedById: user.id, assignedAt: new Date() },
    { type: "ASSIGNED", actorId: user.id },
  );
  await notifyAssignee(row, assignee.id, null, user.id);
  done("assigned", id, user.id);
}

/**
 * The assignee keeps a draft of the answer. No event, no email. Answers the answer as stored (sanitized), so the editor
 * knows it as its own when the refreshed question brings it (plan 2D decision 11).
 */
export async function saveDraft(user: CurrentUser, id: string, answerHtml: string): Promise<{ answerHtml: string }> {
  const row = await load(user, id);
  const settings = await getQuestionSettings();
  next(row, "saveDraft", user, settings.answerReview);
  const stored = sanitizeHtml(answerHtml);
  await write(id, { status: row.status, assignedToId: row.assignedToId }, { answerHtml: stored }, null);
  done("draft saved", id, user.id);
  return { answerHtml: stored };
}

/** The assignee sends the answer: to the asker at once, or to a supervisor first when review is on for STAFF. */
export async function submitAnswer(user: CurrentUser, id: string, answerHtml: string): Promise<{ status: "ANSWERED" | "IN_REVIEW" }> {
  const row = await load(user, id);
  const settings = await getQuestionSettings();
  const to = next(row, "submit", user, settings.answerReview);
  const html = sanitizeHtml(answerHtml);
  if (toPlainText(html).trim() === "") throw answerRequired();
  const guard = { status: row.status, assignedToId: row.assignedToId };
  if (to === "ANSWERED") {
    await write(
      id,
      guard,
      { status: "ANSWERED", answerHtml: html, answeredById: user.id, answeredAt: new Date(), answerEmailStatus: "PENDING" },
      { type: "ANSWERED", actorId: user.id },
    );
    await deliver(id);
    done("answered", id, user.id);
    return { status: "ANSWERED" };
  }
  await write(id, guard, { status: "IN_REVIEW", answerHtml: html, answeredById: user.id }, { type: "SUBMITTED", actorId: user.id });
  await notifyDesk("question-review", row);
  done("submitted", id, user.id);
  return { status: "IN_REVIEW" };
}

/** A supervisor sends an answer in review to the asker, corrected or as it stands. The writer stays the writer. */
export async function approveAnswer(user: CurrentUser, id: string, seen: string, answerHtml?: string): Promise<void> {
  const row = await load(user, id);
  const settings = await getQuestionSettings();
  next(row, "approve", user, settings.answerReview);
  assertSeen(row, seen);
  const html = sanitizeHtml(answerHtml ?? row.answerHtml ?? "");
  if (toPlainText(html).trim() === "") throw answerRequired();
  await write(
    id,
    { status: row.status, assignedToId: row.assignedToId },
    { status: "ANSWERED", answerHtml: html, answeredAt: new Date(), answerEmailStatus: "PENDING" },
    { type: "ANSWERED", actorId: user.id },
  );
  await deliver(id);
  done("approved", id, user.id);
}

/** The assignee of a question in review can still take it back: they exist, are active and are staff. */
async function writerPresent(assignedToId: string | null): Promise<boolean> {
  if (!assignedToId) return false;
  const writer = await prisma.user.findUnique({ where: { id: assignedToId }, select: { id: true, role: true, isActive: true } });
  return writer !== null && assignable(writer);
}

/**
 * A supervisor sends an answer in review back to its writer with a note. Not when the writer has left the desk: it
 * would wait, ASSIGNED, for no one (422); the supervisor assigns someone else or approves.
 */
export async function returnAnswer(user: CurrentUser, id: string, seen: string, note: string): Promise<void> {
  const row = await load(user, id);
  const settings = await getQuestionSettings();
  const to = next(row, "return", user, settings.answerReview);
  assertSeen(row, seen);
  if (!(await writerPresent(row.assignedToId))) throw writerGone();
  await write(id, { status: row.status, assignedToId: row.assignedToId }, { status: to, reviewNote: note }, { type: "RETURNED", actorId: user.id, note });
  if (row.assignedToId) await notifyAssignee(row, row.assignedToId, note, null);
  done("returned", id, user.id);
}

/** Close a question that has not been answered; the asker is told only when asked for and the address was confirmed. */
export async function closeQuestion(user: CurrentUser, id: string, input: CloseInput): Promise<void> {
  const row = await load(user, id);
  const settings = await getQuestionSettings();
  const to = next(row, "close", user, settings.answerReview);
  const tell = input.notify && row.status !== "PENDING_VERIFY";
  await write(
    id,
    { status: row.status },
    {
      status: to,
      closedReason: input.reason,
      closedNote: input.note ?? null,
      closedById: user.id,
      closedAt: new Date(),
      answerEmailStatus: tell ? "PENDING" : "NONE",
    },
    { type: "CLOSED", actorId: user.id, note: input.reason },
  );
  if (tell) await deliver(id);
  done("closed", id, user.id);
}

/** Queue again the asker's email that failed, or that has been "sending" for too long. Managers only. */
export async function resendAnswerEmail(user: CurrentUser, id: string): Promise<void> {
  await load(user, id);
  if (!isQuestionManager(user.role)) throw errors.forbidden();
  await write(
    id,
    {
      status: { in: ["ANSWERED", "CLOSED"] },
      OR: [{ answerEmailStatus: "FAILED" }, { answerEmailStatus: "PENDING", updatedAt: { lt: staleBefore() } }],
    },
    { answerEmailStatus: "PENDING" },
    { type: "EMAIL_RESENT", actorId: user.id },
  );
  await deliver(id);
  done("email resent", id, user.id);
}

const thaiName = (category: { translations: Array<{ name: string }> } | null): string | null => category?.translations[0]?.name ?? null;
const thaiCategory = { select: { translations: { where: { locale: "th" as const }, select: { name: true } } } };
const iso = (date: Date | null): string | null => (date ? date.toISOString() : null);

type SinceRow = { status: QuestionStatus; createdAt: Date; assignedAt: Date | null; answeredAt: Date | null; closedAt: Date | null };

/** When the question started waiting in its present state. */
function sinceOf(row: SinceRow): string {
  switch (row.status) {
    case "ASSIGNED":
    case "IN_REVIEW":
      return (row.assignedAt ?? row.createdAt).toISOString();
    case "ANSWERED":
      return (row.answeredAt ?? row.createdAt).toISOString();
    case "CLOSED":
      return (row.closedAt ?? row.createdAt).toISOString();
    default:
      return row.createdAt.toISOString();
  }
}

const listSelect = {
  id: true,
  number: true,
  title: true,
  status: true,
  createdAt: true,
  assignedAt: true,
  answeredAt: true,
  closedAt: true,
  answerEmailStatus: true,
  updatedAt: true,
  category: thaiCategory,
  assignedTo: { select: { id: true, name: true } },
} as const;

type ListRow = Prisma.QuestionGetPayload<{ select: typeof listSelect }>;

/** The asker's email has been PENDING so long that it is taken as lost. */
const emailStale = (row: { answerEmailStatus: string; updatedAt: Date }): boolean => row.answerEmailStatus === "PENDING" && row.updatedAt < staleBefore();
/** The asker's email failed, or is stale: either way it may be sent again. */
const emailLost = (row: { answerEmailStatus: string; updatedAt: Date }): boolean => row.answerEmailStatus === "FAILED" || emailStale(row);

function listItem(row: ListRow): DeskListItem {
  return {
    id: row.id,
    number: row.number,
    title: row.title,
    status: row.status,
    categoryName: thaiName(row.category),
    assignedTo: row.assignedTo ? { id: row.assignedTo.id, name: row.assignedTo.name } : null,
    createdAt: row.createdAt.toISOString(),
    since: sinceOf(row),
    emailFailed: row.answerEmailStatus === "FAILED",
    emailStale: emailStale(row),
  };
}

/** One question at the desk, with what this viewer may do with it now. 404 when it is not theirs to see. */
export async function getDeskQuestion(user: CurrentUser, id: string): Promise<DeskQuestion> {
  if (!UUID.test(id)) throw errors.notFound();
  const row = await prisma.question.findUnique({
    where: { id },
    select: {
      ...listSelect,
      assignedTo: { select: { id: true, name: true, role: true, isActive: true } },
      locale: true,
      body: true,
      askerName: true,
      askerEmail: true,
      verifiedAt: true,
      assignedToId: true,
      answeredById: true,
      answerHtml: true,
      reviewNote: true,
      closedReason: true,
      closedNote: true,
      answeredBy: { select: { id: true, name: true } },
      attachments: { select: { id: true, fileName: true, size: true }, orderBy: { createdAt: "asc" } },
      articles: { select: { id: true }, take: 1 },
      events: {
        select: { id: true, type: true, note: true, createdAt: true, actor: { select: { name: true } } },
        orderBy: { createdAt: "asc" },
      },
    },
  });
  if (!row || !canSeeQuestion(user, row)) throw errors.notFound();
  const settings = await getQuestionSettings();
  const actor = { id: user.id, role: user.role };
  const may = (action: QuestionAction) => transition(row, action, actor, settings).ok;
  const submit = transition(row, "submit", actor, settings);
  const goesToReview = submit.ok ? submit.next === "IN_REVIEW" : settings.answerReview && user.role === "STAFF";
  const writerAway = !row.assignedTo || !assignable(row.assignedTo);
  const gone = row.status === "IN_REVIEW" && may("approve") && writerAway;
  const article = row.articles[0] ? { id: row.articles[0].id } : null;
  return {
    ...listItem(row),
    locale: row.locale,
    body: row.body,
    askerName: row.askerName,
    askerEmail: row.askerEmail,
    verifiedAt: iso(row.verifiedAt),
    attachments: row.attachments,
    answerHtml: row.answerHtml ? sanitizeHtml(row.answerHtml) : null,
    answeredBy: row.answeredBy,
    answeredAt: iso(row.answeredAt),
    reviewNote: row.reviewNote,
    closedReason: row.closedReason,
    closedNote: row.closedNote,
    closedAt: iso(row.closedAt),
    answerEmailStatus: row.answerEmailStatus,
    updatedAt: row.updatedAt.toISOString(),
    writerGone: gone,
    article,
    events: row.events.map((event) => ({
      id: event.id,
      type: event.type,
      note: event.note,
      actorName: event.actor?.name ?? null,
      createdAt: event.createdAt.toISOString(),
    })),
    can: {
      assign: may("assign"),
      saveDraft: may("saveDraft"),
      submit: submit.ok,
      approve: may("approve"),
      return: may("return") && !writerAway,
      close: may("close"),
      resend: isQuestionManager(user.role) && (row.status === "ANSWERED" || row.status === "CLOSED") && emailLost(row),
      convert: canConvert(user, row) && !article,
    },
    submitGoesTo: goesToReview ? "review" : "asker",
  };
}

const ORDER: Record<DeskTab, Prisma.QuestionOrderByWithRelationInput> = {
  open: { createdAt: "asc" },
  answering: { createdAt: "asc" },
  review: { createdAt: "asc" },
  mine: { createdAt: "asc" },
  answered: { answeredAt: "desc" },
  mineAnswered: { answeredAt: "desc" },
  closed: { closedAt: "desc" },
};

/** `q`: a part of the title, or a question number with or without "#". */
function searchWhere(q: string | undefined): Prisma.QuestionWhereInput {
  const text = (q ?? "").replace(/^#/, "").trim();
  if (text === "") return {};
  const title: Prisma.QuestionWhereInput = { title: { contains: text, mode: "insensitive" } };
  if (/^\d+$/.test(text) && Number(text) <= 2_147_483_647) return { OR: [{ number: Number(text) }, title] };
  return title;
}

/** A page of one desk tab. A tab this role does not have falls back to the role's first tab. */
export async function listDeskQuestions(
  user: CurrentUser,
  query: DeskListQuery,
): Promise<{ tab: DeskTab; data: DeskListItem[]; meta: { page: number; pageSize: number; total: number; totalPages: number } }> {
  if (deskTabsFor(user.role).length === 0) throw errors.forbidden();
  const tab = query.tab && deskTabWhere(query.tab, user, query.unverified) ? query.tab : defaultDeskTab(user.role);
  const where: Prisma.QuestionWhereInput = { AND: [deskTabWhere(tab, user, query.unverified) as Prisma.QuestionWhereInput, searchWhere(query.q)] };
  const pageSize = DESK_PAGE_SIZE;
  const [total, rows] = await Promise.all([
    prisma.question.count({ where }),
    prisma.question.findMany({
      where,
      select: listSelect,
      orderBy: [ORDER[tab], { number: "asc" }],
      skip: (query.page - 1) * pageSize,
      take: pageSize,
    }),
  ]);
  return { tab, data: rows.map(listItem), meta: { page: query.page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) } };
}

/** The number on the desk's menu badge: what waits for this person. Never throws: 0 when it cannot be read. */
export async function countDeskWork(user: { id: string; role: Role }): Promise<number> {
  try {
    if (isQuestionManager(user.role)) {
      return await prisma.question.count({
        where: { OR: [{ status: { in: ["OPEN", "IN_REVIEW"] } }, { status: "ASSIGNED", assignedToId: user.id }] },
      });
    }
    if (STAFF_ROLES.includes(user.role)) return await prisma.question.count({ where: { status: "ASSIGNED", assignedToId: user.id } });
    return 0;
  } catch (err) {
    logger.warn("desk work count not read", { component: "questions", err: errName(err) });
    return 0;
  }
}

/**
 * The numbers of the "คำถาม" card on the admin home (plan 2D decision 9), with the same filters as the desk's tabs. A
 * member of staff sees only "mine" (the other three stay 0); anyone else gets zeros. Never throws: null when the
 * numbers cannot be read.
 */
export async function getDeskCounts(user: { id: string; role: Role }): Promise<DeskCounts | null> {
  try {
    const manager = isQuestionManager(user.role);
    const count = (tab: DeskTab) => {
      // null for a tab this role does not have (a member of staff has only "mine", anyone else none): counted as 0
      const where = deskTabWhere(tab, user, false);
      return where ? prisma.question.count({ where: where as Prisma.QuestionWhereInput }) : Promise.resolve(0);
    };
    const [open, answering, review, mine] = await Promise.all([count("open"), count("answering"), count("review"), count("mine")]);
    return { manager, open, answering, review, mine };
  } catch (err) {
    logger.warn("desk counts not read", { component: "questions", err: errName(err) });
    return null;
  }
}

/** Who a question can be handed to, with how many questions each is answering now, least busy first. Managers only. */
export async function listAssignees(user: CurrentUser): Promise<Array<{ id: string; name: string; role: Role; open: number }>> {
  if (!isQuestionManager(user.role)) throw errors.forbidden();
  const [people, counts] = await Promise.all([
    prisma.user.findMany({ where: { isActive: true, role: { in: [...STAFF_ROLES] } }, select: { id: true, name: true, role: true } }),
    prisma.question.groupBy({ by: ["assignedToId"], where: { status: "ASSIGNED" }, _count: true }),
  ]);
  const open = new Map(counts.map((row) => [row.assignedToId, row._count]));
  return people
    .map((person) => ({ id: person.id, name: person.name, role: person.role as Role, open: open.get(person.id) ?? 0 }))
    .sort((a, b) => a.open - b.open || a.name.localeCompare(b.name));
}

/** An attachment for the desk: null unless this person may see the question and the file is of that question. */
export async function openDeskAttachment(
  user: CurrentUser,
  questionId: string,
  attachmentId: string,
): Promise<{ fileName: string; mimeType: string; size: number; stream: ReadableStream<Uint8Array> } | null> {
  if (!UUID.test(questionId) || !UUID.test(attachmentId)) return null;
  const question = await prisma.question.findUnique({ where: { id: questionId }, select: { assignedToId: true, answeredById: true } });
  if (!question || !canSeeQuestion(user, question)) return null;
  return openAttachment(questionId, attachmentId);
}
