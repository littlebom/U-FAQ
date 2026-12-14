import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { Locale } from "@/shared/lib/i18n/config";
import { makeT } from "@/shared/lib/i18n/translate";
import { wholeNumber } from "../_internal/format";
import type { UserCounts, UserRole } from "../_internal/types";
import { Card, CARD_LINK } from "./card";

const ROLES: readonly UserRole[] = ["ADMIN", "SUPERVISOR", "STAFF", "USER"];

/** "ผู้ใช้": counts only, never a name or an email. The page draws it for an ADMIN alone (spec §5). */
export function UsersCard({ users, locale }: { users: UserCounts; locale: Locale }) {
  const t = makeT(locale);
  const n = (value: number) => wholeNumber(locale, value);

  return (
    <Card
      id="dash-users"
      title={t("dash.users.title")}
      aside={<span className="rounded-[6px] bg-soft px-2 py-0.5 text-tag font-bold text-ink-2">{t("dash.users.adminOnly")}</span>}
    >
      <dl aria-label={t("dash.users.active")} className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {ROLES.map((role) => (
          // The term comes first in the markup and the number shows above it.
          <div key={role} className="flex flex-col-reverse rounded-[12px] bg-soft px-4 py-3" data-testid={`dash-users-${role}`}>
            <dt className="flex flex-col text-tag font-semibold text-ink-2">
              {role}
              <span className="font-normal text-ink-muted">{t(`account.role.${role}`)}</span>
            </dt>
            <dd className="text-section font-bold text-ink">{n(users.active[role])}</dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
        <span className="text-note text-ink-muted" data-testid="dash-users-closed">
          {t("dash.users.closed", { n: n(users.closed) })}
        </span>
        <Link href="/admin/users" className={CARD_LINK}>
          {t("dash.users.manage")}
          <ChevronRight className="size-4" aria-hidden />
        </Link>
      </div>
    </Card>
  );
}
