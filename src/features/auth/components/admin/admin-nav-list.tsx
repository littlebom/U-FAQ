"use client";

import { useId } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ExternalLink, FileText, Folder, LayoutDashboard, MessageCircleQuestion, MessagesSquare, Settings, Users, type LucideIcon } from "lucide-react";
import { FOCUS_RING } from "@/shared/components/ui";
import { useLocale, useT } from "@/shared/lib/i18n/client";
import { badgeText, isCurrentNav, navGroupsFor, type AdminNavIcon } from "../../_internal/admin-nav";
import type { Role } from "../../_internal/policies";

const ICONS: Record<AdminNavIcon, LucideIcon> = {
  overview: LayoutDashboard,
  articles: FileText,
  questions: MessageCircleQuestion,
  chat: MessagesSquare,
  categories: Folder,
  users: Users,
  settings: Settings,
};

const ROW = `flex h-[46px] items-center gap-3 rounded-[12px] px-[18px] text-body ${FOCUS_RING}`;
const ROW_IDLE = "text-ink hover:bg-soft";
const ROW_CURRENT = "bg-brand-deep font-semibold text-on-brand";
const GROUP_LABEL = "px-1 pb-1.5 pt-4 text-note text-ink-muted";
const BADGE = "grid h-5 min-w-[22px] place-items-center rounded-[6px] px-1 text-tag font-semibold";

/**
 * The admin menu: the groups this role sees, the current page marked, and the link to the Portal. Drawn twice, in the
 * sidebar and in the small-screen menu. `onNavigate` runs when a link is pressed (the small-screen menu closes itself).
 */
export function AdminNavList({
  role,
  aiDrafts,
  questionCount,
  onNavigate,
}: {
  role: Role;
  aiDrafts: number;
  questionCount: number;
  onNavigate?: () => void;
}) {
  const t = useT();
  const locale = useLocale();
  const pathname = usePathname();
  const id = useId();
  const drafts = badgeText(aiDrafts);
  const questions = badgeText(questionCount);

  return (
    <nav aria-label={t("admin.nav.label")} className="flex flex-col">
      {navGroupsFor(role).map((group) => (
        <div key={group.id} className="flex flex-col">
          {group.labelKey ? (
            <p id={`${id}-${group.id}`} className={GROUP_LABEL}>
              {t(group.labelKey)}
            </p>
          ) : null}
          <ul aria-labelledby={group.labelKey ? `${id}-${group.id}` : undefined} className="flex flex-col gap-1">
            {group.items.map((item) => {
              const Icon = ICONS[item.icon];
              const current = isCurrentNav(pathname, item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={current ? "page" : undefined}
                    className={`${ROW} ${current ? ROW_CURRENT : ROW_IDLE}`}
                  >
                    <Icon className="size-[19px] shrink-0" strokeWidth={current ? 2 : 1.75} aria-hidden />
                    <span className="flex-1">{t(item.key)}</span>
                    {item.badge === "aiDrafts" && drafts ? (
                      <>
                        <span
                          aria-hidden
                          data-testid="nav-ai-drafts"
                          className={`${BADGE} ${current ? "bg-white/20 text-on-brand" : "bg-[var(--tone-amber-bg)] text-[var(--tone-amber-ink)]"}`}
                        >
                          {drafts}
                        </span>
                        <span className="sr-only">{t("admin.nav.aiDrafts", { n: aiDrafts })}</span>
                      </>
                    ) : null}
                    {item.badge === "questions" && questions ? (
                      <>
                        <span
                          aria-hidden
                          data-testid="nav-questions"
                          className={`${BADGE} ${current ? "bg-white/20 text-on-brand" : "bg-[var(--tone-amber-bg)] text-[var(--tone-amber-ink)]"}`}
                        >
                          {questions}
                        </span>
                        <span className="sr-only">{t("admin.nav.questionsWaiting", { n: questionCount })}</span>
                      </>
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      <div className="flex flex-col">
        <p id={`${id}-general`} className={GROUP_LABEL}>
          {t("admin.nav.group.general")}
        </p>
        <ul aria-labelledby={`${id}-general`} className="flex flex-col gap-1">
          <li>
            {/* A plain link: the Portal has its own root layout, so this is a full page load. */}
            <a href={`/${locale}`} className={`${ROW} ${ROW_IDLE}`}>
              <ExternalLink className="size-[19px] shrink-0" strokeWidth={1.75} aria-hidden />
              <span className="flex-1">{t("admin.nav.portal")}</span>
            </a>
          </li>
        </ul>
      </div>
    </nav>
  );
}
