import { Languages, Mail, ShieldCheck } from "lucide-react";
import { ACCOUNT_CARD } from "@/shared/components/account-card";
import type { Locale } from "@/shared/lib/i18n/config";
import { makeT } from "@/shared/lib/i18n/translate";
import { initialOf } from "@/shared/lib/utils/initials";
import type { Role } from "../../_internal/policies";

/** One figure of the identity card: a message key and a number, or null when it could not be read. */
export interface AccountStat {
  label: string;
  value: number | null;
}

/**
 * The account page's identity card (server-rendered): a circle with the first letter of the name (no photo), the name,
 * the role, since when the account exists, and the person's figures. `memberSince` comes formatted by the page.
 */
export function AccountIdentityCard({
  locale,
  user,
  memberSince,
  stats,
}: {
  locale: Locale;
  user: { name: string; email: string; role: Role };
  memberSince: string | null;
  stats: AccountStat[];
}) {
  const t = makeT(locale);
  const name = user.name.trim();
  return (
    <section aria-label={name || user.email} className={`${ACCOUNT_CARD} grid justify-items-center gap-4 text-center`} data-testid="account-identity">
      <span aria-hidden="true" className="grid size-[88px] place-items-center rounded-full bg-[var(--rose)] text-display font-bold text-brand-ink">
        {initialOf(user.name, user.email)}
      </span>
      <div className="grid min-w-0 gap-1">
        <p className="text-section font-bold text-ink [overflow-wrap:anywhere]" data-testid="account-name">
          {name || user.email}
        </p>
        <p className="text-body font-semibold text-brand-ink">{t(`account.role.${user.role}`)}</p>
        {memberSince ? <p className="text-note text-ink-muted">{t("account.memberSince", { date: memberSince })}</p> : null}
      </div>
      <div role="group" aria-label={t("account.stats.label")} className="w-full">
        <dl className={`grid w-full gap-2 ${stats.length > 2 ? "grid-cols-3" : "grid-cols-2"}`}>
        {stats.map((stat) => (
          <div key={stat.label} className="flex min-w-0 flex-col-reverse gap-1 rounded-[12px] bg-soft px-1.5 py-3">
            <dt className="min-w-0 text-tag leading-snug text-ink-2 [overflow-wrap:anywhere]">{t(stat.label)}</dt>
            <dd className="text-section font-bold text-ink">
              {stat.value ?? (
                <>
                  <span aria-hidden="true">–</span>
                  <span className="sr-only">{t("account.stats.unknown")}</span>
                </>
              )}
            </dd>
          </div>
        ))}
        </dl>
      </div>
    </section>
  );
}

const ROW = "flex flex-col gap-1 rounded-[12px] bg-soft px-3 py-2.5";
const KEY = "flex items-center gap-2 text-note text-ink-2";

/** The account page's info card: email, role, language. */
export function AccountInfoCard({ locale, user }: { locale: Locale; user: { email: string; role: Role; locale: Locale } }) {
  const t = makeT(locale);
  return (
    <section aria-labelledby="account-info-title" className={`${ACCOUNT_CARD} flex flex-col gap-3`}>
      <h2 id="account-info-title" className="text-card font-bold text-ink">
        {t("account.info.title")}
      </h2>
      <dl className="flex flex-col gap-2 text-body">
        <div className={ROW}>
          <dt className={KEY}>
            <Mail aria-hidden className="size-4" />
            {t("account.email")}
          </dt>
          <dd className="font-semibold break-all text-ink" data-testid="account-email">
            {user.email}
          </dd>
        </div>
        <div className={ROW}>
          <dt className={KEY}>
            <ShieldCheck aria-hidden className="size-4" />
            {t("account.role")}
          </dt>
          <dd className="font-semibold text-ink">{t(`account.role.${user.role}`)}</dd>
        </div>
        <div className={ROW}>
          <dt className={KEY}>
            <Languages aria-hidden className="size-4" />
            {t("account.language")}
          </dt>
          <dd className="font-semibold text-ink">{t(`lang.${user.locale}`)}</dd>
        </div>
      </dl>
    </section>
  );
}
