import { requestClientIp } from "@/features/auth/client-ip";
import { getCurrentUser } from "@/features/auth/server";
import { askInput, checkAskAttemptLimit, checkAskLimit, checkUploads, createQuestion, MAX_FILE_BYTES, MAX_FILES, MAX_REQUEST_BYTES } from "@/features/questions/server";
import { getQuestionSettings } from "@/features/settings/server";
import { assertSameOrigin } from "@/shared/lib/http/origin";
import { fail, ok } from "@/shared/lib/utils/api-response";
import { AppError, errors, handleApiError } from "@/shared/lib/utils/errors";

const TEXT_FIELDS = ["title", "body", "categoryId", "locale", "name", "email"] as const;

async function readForm(request: Request): Promise<FormData> {
  try {
    return await request.formData();
  } catch {
    throw errors.badRequest("เนื้อหาของคำขอไม่ใช่แบบฟอร์มที่ถูกต้อง");
  }
}

/**
 * Count and size from the form's own metadata, before any file is read into memory. The same codes as checkUploads,
 * which still checks the bytes themselves.
 */
function precheck(files: File[]): void {
  if (files.length > MAX_FILES) throw new AppError("TOO_MANY_FILES", "แนบไฟล์ได้ไม่เกิน 3 ไฟล์", 422);
  if (files.some((file) => file.size > MAX_FILE_BYTES)) throw new AppError("FILE_TOO_LARGE", "ไฟล์แนบต้องไม่เกิน 5 MB ต่อไฟล์", 422);
}

function rateLimited(retryAfterSec: number, unavailable = false): Response {
  const response = unavailable
    ? fail("LIMIT_UNAVAILABLE", "ระบบรับคำถามไม่ได้ชั่วคราว กรุณาลองใหม่ภายหลัง", 503)
    : fail("RATE_LIMITED", "คุณส่งคำถามบ่อยเกินไป กรุณาลองใหม่ภายหลัง", 429);
  response.headers.set("Retry-After", String(retryAfterSec));
  return response;
}

/**
 * Spec 2 §6: send a question, with up to three files. Signed in: OPEN at once. Anonymous (mode OPEN only):
 * PENDING_VERIFY, and the link travels by email only, so the answer is the same whether or not the address has an
 * account.
 *
 * The order is the cost order: origin, declared size, a cheap per-client attempt limit before anything is read, then
 * settings and session, the form, the files, and only then the strict hourly limits, so that a request refused for a
 * bad field or file never spends the asker's quota.
 */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request, process.env.APP_URL ?? "");
    const declared = request.headers.get("content-length");
    // Browsers always send it for a form: without it the body's size is unknown until it has been read.
    if (declared === null || !/^\d+$/.test(declared.trim())) return fail("LENGTH_REQUIRED", "คำขอต้องระบุขนาดของเนื้อหา", 411);
    if (Number(declared) > MAX_REQUEST_BYTES) {
      return fail("TOO_LARGE", "คำขอมีขนาดใหญ่เกินไป แนบไฟล์ได้ไม่เกิน 3 ไฟล์ ไฟล์ละไม่เกิน 5 MB", 413);
    }
    const ip = requestClientIp(request.headers);
    const attempt = await checkAskAttemptLimit(ip);
    if (!attempt.allowed) return rateLimited(attempt.retryAfterSec);

    const [{ questionMode }, user] = await Promise.all([getQuestionSettings(), getCurrentUser(request.headers)]);
    if (questionMode === "CLOSED") throw new AppError("QUESTIONS_CLOSED", "ขณะนี้ปิดรับคำถาม", 403);
    if (questionMode === "LOGIN" && !user) throw new AppError("LOGIN_REQUIRED", "กรุณาเข้าสู่ระบบก่อนส่งคำถาม", 403);

    const form = await readForm(request);
    const text: Record<string, string> = {};
    for (const name of TEXT_FIELDS) {
      const value = form.get(name);
      if (typeof value === "string" && value !== "") text[name] = value;
    }
    const input = askInput(!user).parse(text);

    // formData() has already buffered the files: reading their bytes here costs nothing more.
    // An empty file is not dropped: it has no type, so checkUploads refuses it with FILE_TYPE like any other.
    const files = form.getAll("files").filter((value): value is File => value instanceof File);
    precheck(files);
    const uploads = checkUploads(await Promise.all(files.map(async (file) => ({ name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) }))));

    const limit = await checkAskLimit(ip, user ? user.email.toLowerCase() : input.email!);
    if (!limit.allowed) return rateLimited(limit.retryAfterSec, limit.unavailable === true);

    const made = await createQuestion(input, uploads, user);
    return ok(made.status === "OPEN" ? { status: made.status, ref: made.ref } : { status: made.status }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
