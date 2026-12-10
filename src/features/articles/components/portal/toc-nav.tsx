"use client";

import { useEffect, useState } from "react";
import { ChevronDown, ListTree } from "lucide-react";
import { FOCUS_RING, PORTAL_CARD } from "@/shared/components/ui";
import type { Locale } from "@/shared/lib/i18n/config";
import type { TocItem } from "../../_internal/types";

/**
 * The "On this page" card of a guide. The heading the reader is at is highlighted (aria-current="location"): the last
 * heading above a line a little under the sticky page header. Without JavaScript the links still work.
 */
export function TocNav({
  title,
  items,
  contentLocale,
  headingId = "toc-title",
  folded,
}: {
  title: string;
  items: TocItem[];
  contentLocale: Locale;
  /** the id of the card's heading: unique when the page renders the card twice (phone and desktop places) */
  headingId?: string;
  /** folds the list behind its heading, with this note beside it (phones) */
  folded?: string;
}) {
  const [current, setCurrent] = useState<string | null>(items[0]?.id ?? null);

  useEffect(() => {
    const headings = items.flatMap((item) => {
      const element = document.getElementById(item.id);
      return element ? [element] : [];
    });
    if (headings.length === 0) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const line = 140;
      let active = headings[0].id;
      for (const heading of headings) {
        if (heading.getBoundingClientRect().top <= line) active = heading.id;
        else break;
      }
      // At the very bottom the last sections may never reach the line: the last one is then the current one.
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2) active = headings[headings.length - 1].id;
      setCurrent(active);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [items]);

  const links = (
    <ul className="flex flex-col gap-1">
      {items.map((item) => {
        const active = item.id === current;
        return (
          <li key={item.id}>
            <a
              href={`#${item.id}`}
              lang={contentLocale}
              aria-current={active ? "location" : undefined}
              className={`block rounded-[10px] py-2 pr-3 text-body max-lg:py-3 ${item.level === 3 ? "pl-6" : "pl-3"} ${
                active ? "bg-[var(--rose)] font-semibold text-brand-ink" : "text-ink-2 hover:bg-soft hover:text-ink"
              } ${FOCUS_RING}`}
            >
              {item.text}
            </a>
          </li>
        );
      })}
    </ul>
  );
  const heading = (
    <h2 id={headingId} className="flex items-center gap-2.5 text-card font-bold text-ink">
      <ListTree aria-hidden className="size-[18px]" />
      {title}
    </h2>
  );

  if (folded) {
    return (
      <nav aria-labelledby={headingId} className={PORTAL_CARD}>
        <details className="group">
          <summary
            className={`flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 rounded-[16px] px-4 [&::-webkit-details-marker]:hidden ${FOCUS_RING}`}
          >
            {heading}
            <span className="flex items-center gap-3 text-note text-ink-muted">
              {folded}
              <ChevronDown
                aria-hidden
                className="size-4 text-ink transition-transform group-open:rotate-180 motion-reduce:transition-none"
              />
            </span>
          </summary>
          <div className="px-2 pb-2">{links}</div>
        </details>
      </nav>
    );
  }

  return (
    <nav aria-labelledby={headingId} className={`${PORTAL_CARD} p-[22px]`}>
      <div className="mb-2.5">{heading}</div>
      {links}
    </nav>
  );
}
