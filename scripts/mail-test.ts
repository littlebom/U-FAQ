/** `npm run mail:test -- you@example.com [th|en]` sends the test template straight through SMTP (no queue). */
import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd(), process.env.NODE_ENV !== "production");

async function main() {
  const [to, localeArg] = process.argv.slice(2);
  if (!to) {
    console.error("usage: npm run mail:test -- <recipient> [th|en]");
    process.exit(2);
  }
  const { asLocale } = await import("@/shared/lib/i18n/config");
  const { processEmailJob } = await import("@/shared/lib/email/email.queue");
  await processEmailJob({ to, template: "test", vars: { siteName: "U-FAQ" }, locale: asLocale(localeArg) });
  console.log(`sent the test email to ${to}`);
}

main().catch((err: unknown) => {
  console.error("mail test failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
