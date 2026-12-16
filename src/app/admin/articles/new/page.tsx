import { forbidden, notFound, redirect } from "next/navigation";
import { ArticleForm } from "@/features/articles";
import { listCategories } from "@/features/articles/server";
import { requireStaffPage } from "@/features/auth/server";
import { getChatDraftSource } from "@/features/chat/server";
import { getConvertSource, type ConvertSource } from "@/features/questions/server";
import { AppError } from "@/shared/lib/utils/errors";

type Props = { searchParams: Promise<{ [key: string]: string | string[] | undefined }> };

/**
 * A new article. With `?fromQuestion=<id>` the form starts from that answered question's subject and answer (plan 2D
 * Task 3) and its save goes to the convert route: a question this person may not see is 404, one they may see but not
 * convert is 403, one that is not ANSWERED or already has its article sends them back to the question.
 *
 * With `?fromChat=<turnId>` (plan 3C decision 5, SUPERVISOR and ADMIN only) the form starts from a question the chatbot
 * could not answer: its words, on one line, as the Thai title (plain text, never HTML), no content. Its first save goes
 * to POST /api/v1/admin/articles?fromChat=<turnId>, which checks the role and the turn again and saves every language as
 * a draft, like the convert route; afterwards it is an ordinary draft. Nothing links the article to the turn. The role is
 * checked before the turn is read, so STAFF learns nothing about it; a turn that does not exist or was answered is 404.
 */
export default async function AdminNewArticlePage({ searchParams }: Props) {
  const user = await requireStaffPage("/admin/articles/new");
  const from = (await searchParams).fromQuestion;
  const questionId = typeof from === "string" ? from : undefined;

  let source: ConvertSource | null = null;
  let refused: AppError | null = null;
  if (questionId !== undefined) {
    try {
      source = await getConvertSource(user, questionId);
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
      refused = error;
    }
  }
  // notFound, forbidden and redirect throw: called here, outside the try, so nothing catches them.
  if (refused?.statusCode === 404) notFound();
  if (refused?.statusCode === 403) forbidden();
  if (refused?.statusCode === 409) redirect(`/admin/questions/${questionId}`);
  if (refused) throw refused;

  const categories = (await listCategories()).map((category) => ({ id: category.id, name: category.th.name }));

  const fromChat = (await searchParams).fromChat;
  if (typeof fromChat === "string" && questionId === undefined) {
    // Plan 3C decision 5: what people asked the chatbot is for supervisors and admins.
    if (user.role !== "ADMIN" && user.role !== "SUPERVISOR") forbidden();
    const draft = await getChatDraftSource(fromChat);
    if (!draft) notFound();
    return (
      <ArticleForm
        article={null}
        categories={categories}
        seed={{ title: draft.title, content: "", categoryId: null, createPath: `/api/v1/admin/articles?fromChat=${draft.turnId}`, noticeKey: "art.seed.chat" }}
      />
    );
  }

  if (!source) return <ArticleForm article={null} categories={categories} />;
  return (
    <ArticleForm
      article={null}
      categories={categories}
      seed={{
        title: source.title,
        content: source.answerHtml,
        categoryId: source.categoryId,
        createPath: `/api/v1/admin/questions/${source.questionId}/convert`,
        noticeKey: "art.seed.notice",
      }}
    />
  );
}
