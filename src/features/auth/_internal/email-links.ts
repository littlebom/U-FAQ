import type { Prisma } from "@/generated/prisma";

/** The address a pending email sign-in link was requested for (better-auth's magic-link plugin stores `{ type, email }`). */
function emailOfLink(value: string): string | null {
  try {
    const parsed: unknown = JSON.parse(value);
    const email = parsed !== null && typeof parsed === "object" ? (parsed as { email?: unknown }).email : undefined;
    return typeof email === "string" ? email.trim().toLowerCase() : null;
  } catch {
    return null;
  }
}

/**
 * Delete the pending email sign-in links of one address (`email` in lower case). Called when an account is closed and
 * when an address becomes staff: spec §5 allows email links for USER only, a link is sent to any address that is not
 * staff yet, and opening one checks only that the account is open. Links live 15 minutes, so the rows read are few.
 */
export async function deleteEmailLinks(tx: Prisma.TransactionClient, email: string): Promise<void> {
  const pending = await tx.verification.findMany({
    where: { identifier: { startsWith: "magic-link:" } },
    select: { id: true, value: true },
  });
  const ids = pending.filter((row) => emailOfLink(row.value) === email).map((row) => row.id);
  if (ids.length > 0) await tx.verification.deleteMany({ where: { id: { in: ids } } });
}
