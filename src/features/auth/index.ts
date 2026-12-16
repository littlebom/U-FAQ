/** The client-safe face of the auth feature. */
export { authClient } from "./auth-client";
export { LoginCard, type LoginCardProps } from "./components/login-card";
export { AccountAccess } from "./components/account/account-access";
export { AccountDetails } from "./components/account/account-details";
export { AdminFrame, type AdminFrameUser } from "./components/admin/admin-frame";
export { UserManager } from "./components/admin/user-manager";
export type { AdminUser, AdminUserList } from "./_internal/user-types";
