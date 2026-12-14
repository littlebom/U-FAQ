import { requestClientIp } from "@/features/auth/client-ip";
import { checkLinkLimit, openAskerAttachment, questionIdOfRef } from "@/features/questions/server";
import { fail } from "@/shared/lib/utils/api-response";
import { errors, handleApiError } from "@/shared/lib/utils/errors";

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
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
