import os from "node:os";
import path from "node:path";

/**
 * Setup of the *.db.test.ts run (UFAQ_DB_TESTS=1). Points every client at the THROWAWAY database, Redis and Mailpit
 * before any module reads them. A database whose name does not contain "test" is refused, so a mistyped URL can never
 * truncate the dev database.
 */
const db = process.env.UFAQ_TEST_DATABASE_URL ?? "postgresql://ufaq:ufaq@localhost:5432/ufaq_test";
const dbName = new URL(db).pathname.slice(1);
if (!dbName.includes("test")) {
  throw new Error(`Refusing to run db tests against "${dbName}": the database name must contain "test"`);
}

process.env.DATABASE_URL = db;
process.env.REDIS_URL = process.env.UFAQ_TEST_REDIS_URL ?? "redis://127.0.0.1:6380/15";
process.env.MAILPIT_API ??= "http://127.0.0.1:8026";
process.env.SMTP_HOST = "127.0.0.1";
process.env.SMTP_PORT = process.env.MAILPIT_SMTP_PORT ?? "1026";
process.env.SMTP_USER = "";
process.env.SMTP_PASS = "";
process.env.MAIL_FROM = "U-FAQ Test <test@localhost>";
process.env.AI_PROVIDER = "fake";
process.env.APP_URL ??= "http://localhost:3000";
process.env.BETTER_AUTH_SECRET = "test-only-secret-0123456789abcdef0123";
process.env.ENTRA_TENANT_ID = "";
process.env.ENTRA_CLIENT_ID = "";
process.env.ENTRA_CLIENT_SECRET = "";

// Attachments of the db run go to a throwaway directory, never to the development one.
process.env.UPLOAD_DIR = path.join(os.tmpdir(), "ufaq-test-uploads");
