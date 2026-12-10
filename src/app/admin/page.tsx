import { requireStaffPage } from "@/features/auth/server";
import { DashboardUnavailable, DashboardView, getDashboard, type DashboardData } from "@/features/dashboard/server";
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

/** The admin home: the overview of content, index, AI usage and, for an ADMIN, users (plan 1G). */
export default async function AdminHomePage() {
  const user = await requireStaffPage("/admin");
  const locale = await getCookieLocale();
  const data = await loadDashboard(user.role === "ADMIN");
  return data ? <DashboardView data={data} locale={locale} userName={user.name} /> : <DashboardUnavailable locale={locale} />;
}
