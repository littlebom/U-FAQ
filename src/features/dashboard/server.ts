import "server-only";

/** The server-only face of the dashboard feature: the numbers of the /admin home and its server components. */
export { countAiDrafts, getDashboard } from "./_internal/dashboard.service";
export type { DashboardData } from "./_internal/types";
export { DashboardUnavailable, DashboardView } from "./components/dashboard-view";
