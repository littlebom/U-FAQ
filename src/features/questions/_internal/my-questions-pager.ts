/**
 * What the "คำถามของฉัน" page draws for one page of the list: the empty state only when the account has no question at
 * all, and a page number beyond the last page sends the person to the last page (final review, F3).
 */
export function myQuestionsView(meta: { page: number; total: number; totalPages: number }): { empty: boolean; redirectTo: number | null } {
  return { empty: meta.total === 0, redirectTo: meta.page > meta.totalPages ? meta.totalPages : null };
}
