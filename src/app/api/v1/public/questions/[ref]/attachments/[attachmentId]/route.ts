import { requestClientIp } from "@/features/auth/client-ip";
import { checkLinkLimit, openAskerAttachment, questionIdOfRef } from "@/features/questions/server";
import { fail } from "@/shared/lib/utils/api-response";
import { errors, handleApiError } from "@/shared/lib/utils/errors";

/** RFC 5987 `filename*` value: encodeURIComponent leaves ' ( ) * as they are, and the RFC forbids them there. */
function rfc5987(name: string): string {
  return encodeURIComponent(name).replace(/['()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
}

/** The plain `filename` for clients that ignore `filename*`: ASCII letters, digits, dot, dash and underscore only. */
const asciiFallback = (name: string): string => name.replace(/[^A-Za-z0-9._-]/g, "_");

type Context = { params: Promise<{ ref: string; attachmentId: string }> };

/**
 * Spec 2 §9: an attachment, for the holder of the question's link. Always a download, with the type the server
 * detected, never cached, never sniffed. A file has no public URL.
 */
export async function GET(request: Request, { params }: Context) {
  try {
    const limit = await checkLinkLimit(requestClientIp(request.headers));
    if (!limit.allowed) {
      const response = fail("RATE_LIMITED", "เรียกบ่อยเกินไป กรุณารอสักครู่", 429);
      response.headers.set("Retry-After", String(limit.retryAfterSec));
      return response;
    }
    const { ref, attachmentId } = await params;
    const id = questionIdOfRef(ref);
    const file = id ? await openAskerAttachment(id, attachmentId) : null;
    if (!file) throw errors.notFound();
    return new Response(file.stream, {
      headers: {
        "Content-Type": file.mimeType,
        "Content-Length": String(file.size),
        "Content-Disposition": `attachment; filename="${asciiFallback(file.fileName)}"; filename*=UTF-8''${rfc5987(file.fileName)}`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
