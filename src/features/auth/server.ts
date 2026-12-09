import "server-only";

/** The server-only face of the auth feature. Other code imports auth from here, never from _internal. */
export { auth, isMicrosoftEnabled, type AuthSession } from "./_internal/auth";
export { readAuthEnv, validateAuthEnv, type AuthEnv } from "./_internal/auth-env";
export { leavesActiveAdmins, wouldRemoveLastAdmin, type Role } from "./_internal/policies";
export type { AdminUser, AdminUserList, SignInMethod, UserRoleFilter } from "./_internal/user-types";
export {
  addStaffInput,
  updateUserInput,
  userListQuery,
  USER_LIST_LIMIT,
  type AddStaffInput,
  type UpdateUserInput,
  type UserListQuery,
} from "./_internal/users.validation";
export { addStaff, listUsers, updateUser } from "./_internal/users.service";
export { startMagicLinkWorker } from "./_internal/magic-link-queue";
export { ADMIN_ROLES, authorize, STAFF_ROLES, type Authorization, type CurrentUser } from "./_internal/authorize";
export { getCurrentUser, requireRole } from "./_internal/session";
export { requireAdminPage, requireStaffPage } from "./_internal/page-guard";
export { profileInput, updateProfile, type ProfileInput } from "./_internal/account.service";
export { createAdmin } from "./_internal/admin-create";
export { loginErrorKey, safeCallbackPath } from "./_internal/login-helpers";
