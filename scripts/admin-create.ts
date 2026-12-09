/**
 * `npm run admin:create -- --email admin@chula.ac.th [--name "Name"] [--password ...]`
 * Creates the first or the backup ADMIN, or resets an admin's password (spec §5). Prefer ADMIN_PASSWORD over --password:
 * a password on the command line stays in the shell history.
 */
import { loadEnvConfig } from "@next/env";
import { parseAdminCreateArgs, type AdminCreateArgs } from "./admin-create-args";

loadEnvConfig(process.cwd(), process.env.NODE_ENV !== "production");

const USAGE = 'usage: ADMIN_PASSWORD=... npm run admin:create -- --email <email> [--name "<name>"]';

function readArgs(): AdminCreateArgs & { password: string } {
  let args: AdminCreateArgs;
  try {
    args = parseAdminCreateArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`admin:create: ${err instanceof Error ? err.message : "bad arguments"}`);
    console.error(USAGE);
    process.exit(2);
  }
  const password = args.password ?? process.env.ADMIN_PASSWORD;
  if (!password) {
    console.error("admin:create: set ADMIN_PASSWORD (or pass --password)");
    console.error(USAGE);
    process.exit(2);
  }
  return { ...args, password };
}

async function main() {
  const { email, name, password } = readArgs();
  const { createAdmin } = await import("@/features/auth/server");
  const { created } = await createAdmin({ email, password, name });
  console.log(created ? "created a new ADMIN account" : "updated the account: it is now an active ADMIN with the new password");
  process.exit(0);
}

main().catch((err: unknown) => {
  console.error("admin:create failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
