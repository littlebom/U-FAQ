import "server-only";
import { draftBlock, loadDraftSource, sanitizeHtml, saveEnglishDraft, type DraftFailure } from "@/features/articles/draft";
import { getAi } from "@/shared/lib/ai/provider";
import { translateArticle } from "./translate";

/** `enVersion`: the updatedAt (ISO) of the English translation the person agreed to overwrite; null when there was none. */
export type DraftJob = { articleId: string; enVersion: string | null };

/** What a finished job did. It carries no article text: BullMQ keeps it in Redis. */
export type DraftOutcome = { status: "drafted" } | { status: "skipped"; reason: Exclude<DraftFailure, "MODEL"> };

/**
 * The translate-draft job (spec §6 steps 3–4, §7). It reads the saved Thai text, asks the model for every piece, and
 * only then writes the English draft in one transaction: a failure on the way leaves the existing English untouched
 * (spec §10). Running it again gives the same draft or skips, so BullMQ may retry it.
 */
export async function runDraftJob(data: DraftJob): Promise<DraftOutcome> {
  const source = await loadDraftSource(data.articleId);
  if (!source) return { status: "skipped", reason: "NOT_FOUND" };
  // Checked here to spend nothing on the model, and again inside the write transaction.
  const blocked = draftBlock(source.en, data.enVersion);
  if (blocked) return { status: "skipped", reason: blocked };
  if (!source.th.hasText) return { status: "skipped", reason: "TH_EMPTY" };

  const thai = { title: source.th.title, excerpt: source.th.excerpt, content: source.th.content };
  const draft = await translateArticle(getAi(), thai, sanitizeHtml);
  const written = await saveEnglishDraft({ articleId: data.articleId, source: thai, enVersion: data.enVersion, draft });
  return written.status === "drafted" ? { status: "drafted" } : { status: "skipped", reason: written.reason };
}
