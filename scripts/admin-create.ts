/**
 * `npm run admin:create -- --email admin@chula.ac.th [--name "Name"] [--password ...]`
 * Creates the first or the backup ADMIN, or resets an admin's password (spec §5). Prefer ADMIN_PASSWORD over --password:
 * a password on the command line stays in the shell history.
 */
import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd(), process.env.NODE_ENV !== "production");

function flag(name: string): string | undefined {
  const args = process.argv.slice(2);
  const at = args.indexOf(`--${name}`);
  return at >= 0 ? args[at + 1] : undefined;
}

async function main() {
  const email = flag("email");
  const password = flag("password") ?? process.env.ADMIN_PASSWORD;
  if (!email || !password) {
    console.error('usage: ADMIN_PASSWORD=... npm run admin:create -- --email <email> [--name "<name>"]');
    process.exit(2);
  }
  const { createAdmin } = await import("@/features/auth/server");
  const { created } = await createAdmin({ email, password, name: flag("name") });
  console.log(created ? "created a new ADMIN account" : "updated the account: it is now an active ADMIN with the new password");
  process.exit(0);
}

main().catch((err: unknown) => {
  console.error("admin:create failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
