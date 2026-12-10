import "server-only";

/** The server-only face of the dashboard feature: the numbers of the /admin home and its server components. */
export { countAiDrafts, getDashboard, RECENT_EDITS, TOP_VIEWED, type DashboardOptions } from "./_internal/dashboard.service";
export type {
  DashboardData,
  IndexState,
  NeedItem,
  NeedKind,
  RecentEdit,
  TopArticle,
  UsageDay,
  UsageTotals,
  UserCounts,
} from "./_internal/types";
export { DashboardUnavailable, DashboardView } from "./components/dashboard-view";
