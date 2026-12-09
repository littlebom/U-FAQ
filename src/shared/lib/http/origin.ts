import { errors } from "@/shared/lib/utils/errors";

/** Spec §10: an API that changes data accepts only requests whose Origin is the app's own (APP_URL). */
export function assertSameOrigin(request: Request, appUrl: string): void {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(appUrl).origin) {
    throw errors.forbidden("คำขอนี้ไม่ได้มาจากเว็บไซต์ของระบบ");
  }
}
