import { NextResponse } from "next/server";
import type { ApiError, ApiResponse, PaginationMeta } from "@/shared/types";

/**
 * The one way to build an API response envelope (`{ success, data, error, meta }`).
 * New routes must use these. Success bodies of existing routes were moved here in E-3a (byte-identical JSON);
 * hand-built ones left are capped per file by `scripts/check-route-responses.mjs` (docs/API.md §1.2).
 * Server-only by nature (imports `next/server`) — the client-side reader is `./api-error`.
 */

/** `ApiError` whose `details` may be any machine-readable payload (what `AppError.details` carries), not only field errors */
export type ApiFailure = Omit<ApiError, "error"> & {
  error: Omit<ApiError["error"], "details"> & { details?: unknown };
};

/** `{ success: true, data }` — pass `{ status: 201 }` for a create */
export function ok<T>(data: T, init?: ResponseInit): NextResponse<ApiResponse<T>> {
  return NextResponse.json({ success: true, data }, init);
}

/** `{ success: true }` — no `data` key at all (`ok(null)` would add `"data":null`); for a delete or an action with nothing to return */
export function okEmpty(init?: ResponseInit): NextResponse<{ success: true }> {
  return NextResponse.json({ success: true }, init);
}

/**
 * `{ success: true, data, meta }` — one page of a list (`meta` from `buildPaginationMeta`). `meta` may carry
 * extra keys after the pagination fields (counts, summary, facets …) — they are serialised as given, in order.
 */
export function okList<T, M extends PaginationMeta = PaginationMeta>(
  data: T[],
  meta: M,
  init?: ResponseInit
): NextResponse<ApiResponse<T[]> & { meta: M }> {
  return NextResponse.json({ success: true, data, meta }, init);
}

/** `{ success: false, error: { code, message, details? } }` — `details` is left out when `undefined` */
export function fail(code: string, message: string, status: number, details?: unknown): NextResponse<ApiFailure> {
  return NextResponse.json(
    { success: false, error: { code, message, ...(details !== undefined && { details }) } },
    { status }
  );
}
