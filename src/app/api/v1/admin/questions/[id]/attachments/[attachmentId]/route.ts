import { requireRole, STAFF_ROLES } from "@/features/auth/server";
import { openDeskAttachment } from "@/features/questions/server";
import { fileDownloadResponse } from "@/shared/lib/http/download";
import { errors, handleApiError } from "@/shared/lib/utils/errors";

type Ctx = { params: Promise<{ id: string; attachmentId: string }> };

/** Spec 2 §9: an attachment for someone at the desk who may see the question. Always a download, never sniffed. */
export async function GET(request: Request, { params }: Ctx) {
  try {
    const user = await requireRole(STAFF_ROLES, request.headers);
    const { id, attachmentId } = await params;
    const file = await openDeskAttachment(user, id, attachmentId);
    if (!file) throw errors.notFound();
    return fileDownloadResponse(file);
  } catch (error) {
    return handleApiError(error);
  }
}
