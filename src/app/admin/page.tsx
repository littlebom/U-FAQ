import { requireStaffPage } from "@/features/auth/server";
import { DashboardUnavailable, DashboardView, getDashboard, type DashboardData } from "@/features/dashboard/server";
import { DeskOverviewCard, getDeskCounts } from "@/features/questions/server";
import { getCookieLocale } from "@/shared/lib/i18n/server";
import { logger } from "@/shared/lib/infra/logger";

/** The numbers, or null when they could not be read: the page then says so instead of failing as a whole. */
async function loadDashboard(includeUsers: boolean): Promise<DashboardData | null> {
  try {
    return await getDashboard({ includeUsers });
  } catch (err) {
    logger.error("dashboard not loaded", { component: "dashboard", err: err instanceof Error ? err.message : String(err) });
    return null;
  }
}

/**
 * The admin home: the overview of content, index, AI usage and, for an ADMIN, users (plan 1G), with the question desk's
 * card (plan 2D). The page composes the two features: the dashboard does not import questions.
 */
export default async function AdminHomePage() {
  const user = await requireStaffPage("/admin");
  const locale = await getCookieLocale();
  const [data, counts] = await Promise.all([loadDashboard(user.role === "ADMIN"), getDeskCounts(user)]);
  const questions = counts ? <DeskOverviewCard counts={counts} locale={locale} /> : null;
  // What waits for this person: a manager's unassigned and in-review questions, a staff member's own work.
  const waitingQuestions = counts ? (counts.manager ? counts.open + counts.review : counts.mine) : 0;
  if (data) return <DashboardView data={data} locale={locale} userName={user.name} questions={questions} waitingQuestions={waitingQuestions} />;
  return (
    <div className="flex flex-col gap-6">
      {questions}
      <DashboardUnavailable locale={locale} />
    </div>
  );
}
