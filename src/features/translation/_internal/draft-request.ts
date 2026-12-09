import "server-only";
import { z } from "zod";
import { loadDraftSource, type DraftStatus } from "@/features/articles/draft";
import { AppError, errors } from "@/shared/lib/utils/errors";
import { draftJobStatus, enqueueDraftJob } from "./translate-queue";

/**
 * "ร่างคำแปลด้วย AI" (spec §6 steps 1–3): checks that the saved article can be drafted, then queues its job. The job
 * carries the version of English the person agreed to overwrite. A second request while the job waits or runs adds
 * nothing and answers "running" as well.
 */
export async function requestTranslationDraft(articleId: string, options: { overwrite: boolean }): Promise<DraftStatus> {
  const source = await loadDraftSource(articleId);
  if (!source) throw errors.notFound("ไม่พบบทความ");
  if (!source.th.hasText) throw new AppError("TH_CONTENT_REQUIRED", "ฉบับภาษาไทยยังไม่มีเนื้อหาให้แปล", 422);
  if (source.en?.status === "PUBLISHED") throw new AppError("EN_PUBLISHED", "ฉบับภาษาอังกฤษเผยแพร่อยู่ จึงร่างคำแปลทับไม่ได้", 409);
  if (source.en && !options.overwrite) throw new AppError("EN_EXISTS", "ฉบับภาษาอังกฤษมีเนื้อหาอยู่แล้ว ต้องยืนยันก่อนเขียนทับ", 409);
  await enqueueDraftJob({ articleId, enVersion: source.en?.version ?? null });
  return { state: "running" };
}

/** The state the form polls (plan 1E decision 8). An id that is not a uuid is "no such article". */
export async function getTranslationDraftStatus(articleId: string): Promise<DraftStatus> {
  if (!z.uuid().safeParse(articleId).success) throw errors.notFound("ไม่พบบทความ");
  return draftJobStatus(articleId);
}
