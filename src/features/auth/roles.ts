/**
 * The roles and the role lists, without anything server-only: client components and pure modules (the question state
 * table) import them from here. Server code may keep importing them from ./server.
 */
export { ADMIN_ROLES, QUESTION_MANAGER_ROLES, STAFF_ROLES } from "./_internal/authorize";
export type { Role } from "./_internal/policies";
