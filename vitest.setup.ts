// Unit tests must never reach a real Redis: an empty REDIS_URL puts every queue in in-process mode.
// The db run (UFAQ_DB_TESTS=1) sets its own URLs in tests/db/env.ts.
if (process.env.UFAQ_DB_TESTS !== "1") process.env.REDIS_URL = "";
process.env.AI_PROVIDER = "fake";
