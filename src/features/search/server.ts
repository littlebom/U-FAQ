import "server-only";

/** The server-only face of the search feature. Other code imports from here, never from _internal. */
export { enqueueIndexJobs } from "./_internal/index-queue";
