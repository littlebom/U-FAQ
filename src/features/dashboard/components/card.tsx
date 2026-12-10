import type { ReactNode } from "react";
import { FOCUS_RING } from "@/shared/components/ui";

/** The surface of every block on the admin home. */
export const CARD = "rounded-[16px] border border-line bg-surface shadow-[var(--shadow-float)]";
/** A text link in a card's corner or row. */
export const CARD_LINK = `inline-flex items-center gap-1 rounded-[6px] text-[13.5px] font-semibold text-brand-ink hover:underline ${FOCUS_RING}`;
/** The line a card shows when it has nothing to list. */
export const EMPTY = "py-2 text-[14px] text-ink-muted";

/** A titled block: a `<section>` named by its `<h2>`. `count` follows the title in a lighter tone; `aside` sits in the top right corner. */
export function Card({
  id,
  title,
  count,
  sub,
  aside,
  className = "",
  children,
}: {
  id: string;
  title: string;
  count?: string;
  sub?: string;
  aside?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={`${id}-title`} data-testid={id} className={`${CARD} flex flex-col gap-4 p-5 sm:p-6 ${className}`}>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h2 id={`${id}-title`} className="text-[18px] font-bold text-ink">
            {title}
            {count !== undefined ? (
              <>
                {" "}
                <span className="ml-1 text-[14px] font-semibold text-ink-muted" data-testid={`${id}-count`}>
                  {count}
                </span>
              </>
            ) : null}
          </h2>
          {sub ? <p className="text-[13px] text-ink-muted">{sub}</p> : null}
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}
