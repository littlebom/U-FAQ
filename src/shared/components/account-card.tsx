import type { ReactNode } from "react";

export const ACCOUNT_CARD = "min-w-0 rounded-[16px] border border-line bg-surface p-5 shadow-[var(--shadow-float)] sm:p-6";

/** A card of the account page: a titled section, with an optional link at the right of its title ("See all"). */
export function AccountCard({ id, title, action, children, testId }: { id: string; title: string; action?: ReactNode; children: ReactNode; testId?: string }) {
  return (
    <section aria-labelledby={id} className={`${ACCOUNT_CARD} flex flex-col gap-4`} data-testid={testId}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id={id} className="text-card font-bold text-ink">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}
