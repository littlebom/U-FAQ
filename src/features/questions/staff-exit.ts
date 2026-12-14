import "server-only";

/**
 * A small public module for the two places an account leaves the staff: the admin users route, and account deletion
 * in the auth feature (which imports it dynamically, inside the function, so that no module-load cycle forms:
 * this module reaches the settings feature through notify.ts).
 */
export { releaseQuestionsOf } from "./_internal/release";
