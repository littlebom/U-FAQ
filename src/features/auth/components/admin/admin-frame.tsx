"use client";

import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import Link from "next/link";
import { Menu, X } from "lucide-react";
import { LanguageSwitcher } from "@/shared/components/language-switcher";
import { ThemeToggle } from "@/shared/components/theme-toggle";
import { FOCUS_RING } from "@/shared/components/ui";
import { useLocale, useT } from "@/shared/lib/i18n/client";
import { authClient } from "../../auth-client";
import { AdminNavList } from "./admin-nav-list";
import { AccountActions, UserIdentity, UserMenu, type AdminFrameUser } from "./user-menu";

export type { AdminFrameUser };

/** The width from which the sidebar shows and the menu button hides: Tailwind's `lg`. */
const WIDE = "(min-width: 1024px)";

const CARD = "border border-line bg-surface shadow-[var(--shadow-float)]";
const TILE = `grid size-10 shrink-0 place-items-center rounded-[10px] text-ink-2 hover:bg-soft hover:text-ink ${FOCUS_RING}`;
const LANGUAGE = `flex h-10 shrink-0 items-center rounded-[10px] px-3 text-note font-semibold text-ink-2 hover:bg-soft hover:text-ink ${FOCUS_RING}`;

function Brand() {
  const t = useT();
  return (
    <>
      <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-[8px] bg-brand-deep text-note font-bold text-on-brand">
        U
      </span>
      <span className="text-card font-bold text-ink">{t("brand.wordmark")}</span>
    </>
  );
}

/**
 * The frame of every /admin page for staff (plan 1G): a floating top bar, a floating side menu from 1024px up, and
 * below that width a menu button that opens the same menu in a modal dialog. The layout feeds it; it decides nothing
 * about access (every page calls its own guard).
 */
export function AdminFrame({
  user,
  aiDrafts,
  questionCount,
  children,
}: {
  user: AdminFrameUser;
  aiDrafts: number;
  questionCount: number;
  children: ReactNode;
}) {
  const t = useT();
  const locale = useLocale();
  const menu = useRef<HTMLDialogElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  const signOut = async () => {
    try {
      await authClient.signOut();
    } finally {
      window.location.assign(`/${locale}`);
    }
  };

  // showModal() gives what a menu over the page needs: focus moves into it and stays there, Escape closes it, the
  // page behind is inert, and on closing the focus goes back to the button that opened it.
  const openMenu = () => {
    menu.current?.showModal();
    document.documentElement.style.overflow = "hidden";
    setMenuOpen(true);
  };
  const closeMenu = () => menu.current?.close();
  const onMenuClosed = () => {
    document.documentElement.style.overflow = "";
    setMenuOpen(false);
  };
  // The panel fills the dialog, so a press whose target is the dialog itself landed on the dimmed page around it.
  const onBackdrop = (event: MouseEvent<HTMLDialogElement>) => {
    if (event.target === event.currentTarget) closeMenu();
  };

  // The menu belongs to narrow screens. When the window grows to the sidebar's width, close it: the button that
  // opened it is gone, and an open modal dialog would keep the page inert.
  useEffect(() => {
    const wide = window.matchMedia(WIDE);
    const onChange = () => {
      if (wide.matches) menu.current?.close();
    };
    wide.addEventListener("change", onChange);
    return () => wide.removeEventListener("change", onChange);
  }, []);

  return (
    <div className="min-h-screen bg-[var(--isl-page)] bg-[image:var(--isl-page-glow)] bg-no-repeat" data-testid="admin-frame">
      <a
        href="#admin-main"
        className={`sr-only rounded-[10px] bg-surface px-4 py-2 font-semibold text-brand-ink focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 ${FOCUS_RING}`}
      >
        {t("admin.skip")}
      </a>
      <div className="mx-auto flex w-full max-w-[1344px] flex-col gap-6 px-3 pb-12 pt-3 lg:px-6 lg:pt-4">
        <header
          className="relative z-40 flex h-16 items-center justify-between gap-2 rounded-[14px] border border-line bg-surface px-3 shadow-[var(--shadow-float)] lg:h-[72px] lg:rounded-[16px] lg:px-5"
          data-testid="admin-navbar"
        >
          <Link href="/admin" className={`flex min-w-0 items-center gap-2.5 rounded-[10px] ${FOCUS_RING}`}>
            <Brand />
            <span className="hidden truncate text-note text-ink-muted xl:inline">{t("site.name")}</span>
          </Link>
          <div role="group" aria-label={t("admin.tools.label")} className="flex shrink-0 items-center gap-1 lg:gap-2">
            <ThemeToggle className={TILE} />
            <LanguageSwitcher className={LANGUAGE} />
            <span aria-hidden className="mx-1 hidden h-6 w-px bg-line lg:block" />
            <UserMenu user={user} onSignOut={() => void signOut()} className="hidden lg:block" />
            <button
              type="button"
              onClick={openMenu}
              aria-label={t("admin.menu.open")}
              aria-haspopup="dialog"
              aria-expanded={menuOpen}
              className={`${TILE} bg-soft lg:hidden`}
              data-testid="admin-menu-button"
            >
              <Menu className="size-[18px]" aria-hidden />
            </button>
          </div>
        </header>

        <div className="flex items-start gap-6">
          <div
            className={`sticky top-4 hidden max-h-[calc(100dvh-128px)] w-[260px] shrink-0 overflow-y-auto rounded-[12px] px-[18px] py-[22px] lg:block ${CARD}`}
            data-testid="admin-sidebar"
          >
            <AdminNavList role={user.role} aiDrafts={aiDrafts} questionCount={questionCount} />
          </div>
          <main id="admin-main" tabIndex={-1} className="min-w-0 flex-1 outline-none">
            {children}
          </main>
        </div>
      </div>

      <dialog
        ref={menu}
        onClose={onMenuClosed}
        onClick={onBackdrop}
        aria-label={t("admin.menu.label")}
        className={`fixed left-3 top-3 m-0 h-[calc(100dvh-24px)] max-h-none w-[300px] max-w-[calc(100vw-24px)] overflow-hidden rounded-[14px] p-0 text-ink backdrop:bg-[rgba(15,23,42,.45)] backdrop:backdrop-blur-[2px] ${CARD}`}
        data-testid="admin-menu"
      >
        <div className="flex h-full flex-col overflow-y-auto p-[18px]">
          <div className="flex items-center justify-between gap-2 pb-3">
            <span className="flex items-center gap-2.5">
              <Brand />
            </span>
            <button type="button" onClick={closeMenu} aria-label={t("admin.menu.close")} className={`${TILE} bg-soft`}>
              <X className="size-[18px]" aria-hidden />
            </button>
          </div>
          <AdminNavList role={user.role} aiDrafts={aiDrafts} questionCount={questionCount} onNavigate={closeMenu} />
          <div className="mt-auto flex flex-col gap-2 border-t border-line pt-4">
            <div className="px-1.5 py-1">
              <UserIdentity user={user} />
            </div>
            <div className="flex flex-col">
              <AccountActions onSignOut={() => void signOut()} />
            </div>
          </div>
        </div>
      </dialog>
    </div>
  );
}
