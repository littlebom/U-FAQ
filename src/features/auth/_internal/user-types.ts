import type { Role } from "./policies";

/** How a person can sign in: a linked Microsoft 365 account, or a password made by `npm run admin:create`. */
export type SignInMethod = "microsoft" | "password";

/** One row of /admin/users. */
export interface AdminUser {
  id: string;
  email: string;
  name: string;
  role: Role;
  isActive: boolean;
  /** empty: a staff row that waits for its first Microsoft sign-in, or a USER who signs in with email links */
  signInMethods: SignInMethod[];
  createdAt: string;
}

/** At most USER_LIST_LIMIT rows, and how many match in all. */
export interface AdminUserList {
  users: AdminUser[];
  total: number;
}

export type UserRoleFilter = "staff" | "user" | "all";
