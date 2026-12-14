import "server-only";
import { sanitizeHtml } from "@/features/articles/server";
import { readAuthEnv } from "@/features/auth/env";
import type { CurrentUser } from "@/features/auth/server";
import type { Locale } from "@/shared/lib/i18n/config";
import { logger } from "@/shared/lib/infra/logger";
import { prisma } from "@/shared/lib/infra/prisma";
import { getFileStore, newStorageKey } from "@/shared/lib/storage";
import { AppError } from "@/shared/lib/utils/errors";
import { askerStatus, type AskerQuestion } from "./asker-view";
import { deleteQuestions, removeFiles } from "./cleanup";
import { NAME_MAX } from "./constants";
import type { CheckedUpload } from "./file-type";
import { accountQuestionUrl, askerUrl, notifyQuestionOpen, sendVerifyEmail } from "./notify";
import { parseQuestionRef, questionRef } from "./question-link";
import { transition } from "./transitions";
import type { AskInput } from "./validation";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const secret = () => readAuthEnv(process.env).secret;

const cutName = (text: string): string =>
  Array.from(text.replace(/[\u0000-\u001f\u007f]/g, "").trim())
    .slice(0, NAME_MAX)
    .join("")
    .trim();

/**
 * The asker's name from an account: User.name may be longer (255) than a question's askerName (100) and is not
 * checked by this feature. Control characters are dropped and the rest cut to NAME_MAX; an empty result falls back
 * to the part of the address before "@".
 */
export const accountAskerName = (account: { name: string; email: string }): string =>
  cutName(account.name ?? "") || cutName(account.email.split("@")[0] ?? "");

/** `<id>.<signature>` of a question, for its link. */
export const refOfQuestion = (id: string): string => questionRef(id, secret());
/** The question id of a link segment, or null when this app did not sign it. */
export const questionIdOfRef = (ref: string): string | null => parseQuestionRef(ref, secret());
/** The asker's full link to a question. */
export const questionUrl = (locale: Locale, id: string): string => askerUrl(locale, refOfQuestion(id));

/**
 * Store a question (spec 2 §6). Signed in: OPEN at once under the account. Anonymous: PENDING_VERIFY until the
 * address is confirmed through the emailed link. Files go to the store first, then every row in one transaction; a
 * failed transaction removes the files again.
 */
export async function createQuestion(
  input: AskInput,
  uploads: CheckedUpload[],
  asker: CurrentUser | null,
): Promise<{ id: string; ref: string; status: "OPEN" | "PENDING_VERIFY" }> {
  if (!asker && (!input.name || !input.email)) throw new AppError("VALIDATION_ERROR", "ข้อมูลไม่ถูกต้อง", 422);
  if (input.categoryId) {
    const category = await prisma.category.findFirst({ where: { id: input.categoryId, isActive: true }, select: { id: true } });
    if (!category) throw new AppError("CATEGORY_INVALID", "ไม่พบหมวดหมู่ที่เลือก", 422);
  }

  // Read before anything is stored: without a secret no link can be made, so nothing may be written.
  const key = secret();
  const askerEmail = (asker ? asker.email : input.email!).toLowerCase();
  const store = getFileStore();
  const files = uploads.map((upload) => ({ ...upload, storageKey: newStorageKey() }));
  const written: string[] = [];
  const status = asker ? ("OPEN" as const) : ("PENDING_VERIFY" as const);
  let question: { id: string; number: number };
  try {
    for (const file of files) {
      await store.put(file.storageKey, file.bytes);
      written.push(file.storageKey);
    }
    question = await prisma.question.create({
      data: {
        status,
        locale: input.locale,
        title: input.title,
        body: input.body,
        categoryId: input.categoryId ?? null,
        askerName: asker ? accountAskerName(asker) : input.name!,
        askerEmail,
        userId: asker?.id ?? null,
        verifiedAt: asker ? new Date() : null,
        attachments: { create: files.map(({ fileName, mimeType, size, storageKey }) => ({ fileName, mimeType, size, storageKey })) },
        // The asker is never an actor of an event, signed in or not (spec 2 §4).
        events: { create: { type: "CREATED", actorId: null } },
      },
      select: { id: true, number: true },
    });
  } catch (error) {
    await removeFiles(written);
    throw error;
  }

  const ref = questionRef(question.id, key);
  const notified = { id: question.id, number: question.number, title: input.title, locale: input.locale, askerEmail };
  if (asker) {
    await notifyQuestionOpen(notified, accountQuestionUrl(input.locale, question.id));
  } else {
    try {
      await sendVerifyEmail(notified, ref);
    } catch (err) {
      logger.error("question verify email not queued", { component: "questions", questionId: question.id, err: err instanceof Error ? err.name : typeof err });
      // Nobody can confirm a question whose email never left: take it back and say so (spec 2 §11).
      await deleteQuestions([question.id]);
      throw new AppError("MAIL_UNAVAILABLE", "ระบบส่งอีเมลไม่ได้ในขณะนี้ กรุณาลองใหม่ภายหลัง", 503);
    }
  }
  logger.info("question created", { component: "questions", questionId: question.id, status, files: files.length });
  return { id: question.id, ref, status };
}

/**
 * The holder of the link confirms the address: PENDING_VERIFY becomes OPEN, once, whoever asks twice. The asker's
 * `question-received` email links to the account page when the question is bound to an account, else to the signed link.
 */
export async function verifyQuestion(id: string): Promise<"verified" | "already" | "not_found"> {
  const question = await prisma.question.findUnique({
    where: { id },
    select: { id: true, number: true, status: true, assignedToId: true, title: true, locale: true, askerEmail: true, userId: true },
  });
  if (!question) return "not_found";
  if (!transition(question, "verify", null, { answerReview: false }).ok) return "already";
  const changed = await prisma.$transaction(async (tx) => {
    // The status is checked again in the UPDATE itself: of two requests, one changes the row (spec 2 §5).
    const { count } = await tx.question.updateMany({ where: { id, status: "PENDING_VERIFY" }, data: { status: "OPEN", verifiedAt: new Date() } });
    if (count === 1) await tx.questionEvent.create({ data: { questionId: id, type: "VERIFIED" } });
    return count === 1;
  });
  if (!changed) return "already";
  const url = question.userId ? accountQuestionUrl(question.locale, id) : askerUrl(question.locale, refOfQuestion(id));
  await notifyQuestionOpen(question, url);
  logger.info("question verified", { component: "questions", questionId: id });
  return "verified";
}

/** A question as its asker sees it, or null. The answer is shown only once it has been sent, sanitized again. */
export async function getAskerQuestion(id: string): Promise<AskerQuestion | null> {
  const row = await prisma.question.findUnique({
    where: { id },
    select: {
      id: true,
      number: true,
      status: true,
      locale: true,
      title: true,
      body: true,
      createdAt: true,
      answerHtml: true,
      answeredAt: true,
      closedNote: true,
      answerEmailStatus: true,
      category: { select: { translations: { select: { locale: true, name: true } } } },
      attachments: { select: { id: true, fileName: true, size: true }, orderBy: { createdAt: "asc" } },
    },
  });
  if (!row) return null;
  const names = row.category?.translations ?? [];
  const answered = row.status === "ANSWERED";
  return {
    id: row.id,
    number: row.number,
    status: askerStatus(row.status),
    locale: row.locale,
    title: row.title,
    body: row.body,
    categoryName: (names.find((name) => name.locale === row.locale) ?? names.find((name) => name.locale === "th"))?.name ?? null,
    createdAt: row.createdAt.toISOString(),
    attachments: row.attachments,
    answerHtml: answered && row.answerHtml ? sanitizeHtml(row.answerHtml) : null,
    answeredAt: answered && row.answeredAt ? row.answeredAt.toISOString() : null,
    // A note the asker was never sent stays the desk's own.
    closedNote: row.status === "CLOSED" && row.answerEmailStatus !== "NONE" ? row.closedNote : null,
  };
}

type OpenedAttachment = { fileName: string; mimeType: string; size: number; stream: ReadableStream<Uint8Array> };

/** One attachment of one question, for a download. Null when the file is not of that question, or is gone. */
export async function openAttachment(questionId: string, attachmentId: string): Promise<OpenedAttachment | null> {
  // An id that is not a uuid finds nothing, and must not reach Postgres (a uuid column answers it with an error).
  if (!UUID.test(questionId) || !UUID.test(attachmentId)) return null;
  const file = await prisma.questionAttachment.findFirst({
    where: { id: attachmentId, questionId },
    select: { fileName: true, mimeType: true, storageKey: true },
  });
  if (!file) return null;
  const opened = await getFileStore().open(file.storageKey);
  if (!opened) return null;
  return { fileName: file.fileName, mimeType: file.mimeType, size: opened.size, stream: opened.stream };
}

/** One attachment of the asker's own question (the holder of its link). */
export async function openAskerAttachment(questionId: string, attachmentId: string): Promise<OpenedAttachment | null> {
  return openAttachment(questionId, attachmentId);
}
