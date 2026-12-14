import { requireRole } from "@/features/auth/server";
import { openMyAttachment } from "@/features/questions/server";
import { fileDownloadResponse } from "@/shared/lib/http/download";
import { errors, handleApiError } from "@/shared/lib/utils/errors";

type Context = { params: Promise<{ id: string; attachmentId: string }> };

/**
 * Plan 2D: an attachment of one of the signed-in account's own questions. Any account may call it (401 otherwise); a
 * question of another account, a missing one and a malformed id are the same 404. Always a download, never sniffed.
 */
export async function GET(request: Request, { params }: Context) {
  try {
    const user = await requireRole([], request.headers);
    const { id, attachmentId } = await params;
    const file = await openMyAttachment(user.id, id, attachmentId);
    if (!file) throw errors.notFound();
    return fileDownloadResponse(file);
  } catch (error) {
    return handleApiError(error);
  }
}
