import { cleanQuery } from "@/features/articles/server";
import { addStaff, addStaffInput, ADMIN_ROLES, listUsers, requireRole, userListQuery } from "@/features/auth/server";
import { readJson } from "@/shared/lib/http/body";
import { assertSameOrigin } from "@/shared/lib/http/origin";
import { ok } from "@/shared/lib/utils/api-response";
import { handleApiError } from "@/shared/lib/utils/errors";

/** The staff list for an ADMIN (spec §9). Filters: role (`staff`, the default, `user` or `all`) and q (part of an email or name). */
export async function GET(request: Request) {
  try {
    await requireRole(ADMIN_ROLES, request.headers);
    const query = userListQuery.parse(cleanQuery(new URL(request.url).searchParams));
    return ok(await listUsers(query));
  } catch (error) {
    return handleApiError(error);
  }
}

/** Add a staff member by email (spec §5 step 1): 201 for a new row, 200 when a USER was promoted. */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request, process.env.APP_URL ?? "");
    const admin = await requireRole(ADMIN_ROLES, request.headers);
    const input = addStaffInput.parse(await readJson(request));
    const { user, created } = await addStaff(admin.id, input);
    return ok(user, { status: created ? 201 : 200 });
  } catch (error) {
    return handleApiError(error);
  }
}
