"use client";

import { useT } from "@/shared/lib/i18n/client";

/**
 * The brand in the page header. A wordmark until the owner supplies the Chula logo (plan decision 10): when the SVG
 * arrives, only this component changes.
 */
export function BrandMark() {
  const t = useT();
  return (
    <span className="flex items-center gap-3" data-testid="brand-mark">
      <span className="grid size-10 place-items-center rounded-[11px] bg-brand-deep text-[15px] font-bold text-on-brand" aria-hidden>
        U
      </span>
      <span className="flex flex-col leading-tight">
        <span className="text-[17px] font-bold text-ink">{t("brand.wordmark")}</span>
        <span className="text-[12.5px] text-ink-muted">{t("site.name")}</span>
      </span>
    </span>
  );
}
