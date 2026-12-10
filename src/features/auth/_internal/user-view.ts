import type { UserRoleFilter } from "./user-types";

export const USERS_API = "/api/v1/admin/users";

const ERROR_KEYS: Record<string, string> = {
  LAST_ADMIN: "users.error.lastAdmin",
  USER_EXISTS: "users.error.exists",
  VALIDATION_ERROR: "users.error.validation",
  NOT_FOUND: "users.error.notFound",
  UNAUTHORIZED: "users.error.forbidden",
  FORBIDDEN: "users.error.forbidden",
  NETWORK: "users.error.network",
};

/** The message key to show for a failed call to the users API. */
export function userErrorKey(code: string): string {
  return ERROR_KEYS[code] ?? "users.error.generic";
}

/** The list request for one filter and search text. */
export function userListPath(filter: UserRoleFilter, q: string): string {
  const params = new URLSearchParams({ role: filter });
  if (q.trim()) params.set("q", q.trim());
  return `${USERS_API}?${params.toString()}`;
}
