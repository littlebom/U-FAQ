import { z } from "zod";
import { readAiEnv } from "./ai/env";

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1),
  APP_URL: z.url(),
  SMTP_HOST: z.string().min(1),
  SMTP_PORT: z.coerce.number().int().positive(),
  MAIL_FROM: z.string().min(1),
  /** where uploaded files are kept; absent: .local-services/uploads (development) */
  UPLOAD_DIR: z.string().min(1).optional(),
});

export type AppEnv = z.infer<typeof schema>;

/** Fail fast with every problem named, instead of one crash per missing variable at first use. */
export function validateEnv(env: NodeJS.ProcessEnv = process.env): AppEnv {
  const parsed = schema.safeParse(env);
  const problems = parsed.success ? [] : parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`);
  try {
    readAiEnv(env);
  } catch (err) {
    problems.push(err instanceof Error ? err.message : String(err));
  }
  if (!parsed.success || problems.length > 0) throw new Error(`Invalid environment: ${problems.join("; ")}`);
  return parsed.data;
}
