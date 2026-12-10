"use client";

import { useEffect, useState } from "react";
import { FOCUS_RING } from "@/shared/components/ui";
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
}: {
  title: string;
  items: TocItem[];
  contentLocale: Locale;
  /** the id of the card's heading: unique when the page renders the card twice (phone and desktop places) */
  headingId?: string;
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

  return (
    <nav aria-labelledby={headingId} className="rounded-[16px] border border-line bg-surface p-5 shadow-[var(--shadow-float)]">
      <h2 id={headingId} className="mb-3 text-[18px] font-bold text-ink">
        {title}
      </h2>
      <ul className="flex flex-col gap-0.5">
        {items.map((item) => {
          const active = item.id === current;
          return (
            <li key={item.id}>
              <a
                href={`#${item.id}`}
                lang={contentLocale}
                aria-current={active ? "location" : undefined}
                className={`block rounded-[8px] border-l-2 py-2 pr-3 text-[14px] leading-snug ${item.level === 3 ? "pl-6" : "pl-3"} ${
                  active ? "border-brand bg-[color-mix(in_srgb,var(--brand)_12%,transparent)] font-semibold text-brand-ink" : "border-transparent text-ink-2 hover:bg-soft hover:text-ink"
                } ${FOCUS_RING}`}
              >
                {item.text}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
