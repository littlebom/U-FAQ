import { requireStaffPage } from "@/features/auth/server";
import { ChatOverviewCard, getChatOverview } from "@/features/chat/server";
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
 * card (plan 2D) and, for a supervisor or an admin, the chatbot's card (plan 3C). The page composes the features: the
 * dashboard imports neither questions nor chat.
 */
export default async function AdminHomePage() {
  const user = await requireStaffPage("/admin");
  const locale = await getCookieLocale();
  // The chatbot's numbers are for supervisors and admins: for STAFF they are not even read.
  const manager = user.role === "ADMIN" || user.role === "SUPERVISOR";
  const [data, counts, overview] = await Promise.all([loadDashboard(user.role === "ADMIN"), getDeskCounts(user), manager ? getChatOverview() : null]);
  const questions = counts ? <DeskOverviewCard counts={counts} locale={locale} /> : null;
  // Plan 3C decision 7: not while the chatbot is off and nothing was asked in 7 days.
  const chat = overview && (overview.enabled || overview.week.total > 0) ? <ChatOverviewCard overview={overview} locale={locale} /> : null;
  // What waits for this person: a manager's unassigned and in-review questions, a staff member's own work.
  const waitingQuestions = counts ? (counts.manager ? counts.open + counts.review : counts.mine) : 0;
  if (data) return <DashboardView data={data} locale={locale} userName={user.name} questions={questions} chat={chat} waitingQuestions={waitingQuestions} />;
  return (
    <div className="flex flex-col gap-6">
      {questions}
      {chat}
      <DashboardUnavailable locale={locale} />
    </div>
  );
}
