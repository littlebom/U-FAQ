"use client";

import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import Link from "next/link";
import { LogOut, Menu, X } from "lucide-react";
import { InitialsAvatar } from "@/shared/components/initials-avatar";
import { LanguageSwitcher } from "@/shared/components/language-switcher";
import { ThemeToggle } from "@/shared/components/theme-toggle";
import { FOCUS_RING } from "@/shared/components/ui";
import { useLocale, useT } from "@/shared/lib/i18n/client";
import type { Role } from "../../_internal/policies";
import { authClient } from "../../auth-client";
import { AdminNavList } from "./admin-nav-list";

/** The width from which the sidebar shows and the menu button hides: Tailwind's `lg`. */
const WIDE = "(min-width: 1024px)";

const CARD = "border border-line bg-surface shadow-[var(--shadow-float)]";
const TILE = `grid size-10 shrink-0 place-items-center rounded-[10px] text-ink-2 hover:bg-soft hover:text-ink ${FOCUS_RING}`;
const LANGUAGE = `flex h-10 shrink-0 items-center rounded-[10px] px-3 text-[13px] font-semibold text-ink-2 hover:bg-soft hover:text-ink ${FOCUS_RING}`;
/** White text on --isl-ink-panel: both ends of that gradient pass 4.5:1 (chula-pink.test.ts). No display class: each use adds its own. */
const SIGN_OUT = `h-10 items-center justify-center gap-2 rounded-[10px] bg-[image:var(--isl-ink-panel)] px-4 text-[14px] font-bold text-on-brand shadow-[var(--shadow-btn)] hover:brightness-110 ${FOCUS_RING}`;

export interface AdminFrameUser {
  name: string;
  role: Role;
}

function Brand() {
  const t = useT();
  return (
    <>
      <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-[8px] bg-brand-deep text-[13px] font-bold text-on-brand">
        U
      </span>
      <span className="text-[17px] font-bold text-ink">{t("brand.wordmark")}</span>
    </>
  );
}

/** The avatar, the name and the role, as a link to the person's account page (a Portal page: a full page load). */
function UserLink({ user, className }: { user: AdminFrameUser; className: string }) {
  const t = useT();
  const locale = useLocale();
  return (
    <a href={`/${locale}/account`} className={`${className} ${FOCUS_RING}`} data-testid="admin-user">
      <InitialsAvatar name={user.name} />
      <span className="min-w-0 truncate text-[14px] font-semibold text-ink">{user.name}</span>
      <span className="rounded-[6px] bg-[var(--rose)] px-1.5 py-0.5 text-[10.5px] font-bold tracking-wide text-brand-ink" data-testid="admin-role">
        {user.role}
      </span>
      <span className="sr-only">{t("admin.account")}</span>
    </a>
  );
}

/**
 * The frame of every /admin page for staff (plan 1G): a floating top bar, a floating side menu from 1024px up, and
 * below that width a menu button that opens the same menu in a modal dialog. The layout feeds it; it decides nothing
 * about access (every page calls its own guard).
 */
export function AdminFrame({ user, aiDrafts, children }: { user: AdminFrameUser; aiDrafts: number; children: ReactNode }) {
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
          className="sticky top-3 z-40 flex h-16 items-center justify-between gap-2 rounded-[14px] border border-line bg-[color-mix(in_srgb,var(--isl-surface)_90%,transparent)] px-3 shadow-[var(--shadow-float)] backdrop-blur-md lg:top-4 lg:h-[72px] lg:rounded-[16px] lg:px-5"
          data-testid="admin-navbar"
        >
          <Link href="/admin" className={`flex min-w-0 items-center gap-2.5 rounded-[10px] ${FOCUS_RING}`}>
            <Brand />
            <span className="hidden truncate text-[13px] text-ink-muted xl:inline">{t("site.name")}</span>
          </Link>
          <div role="group" aria-label={t("admin.tools.label")} className="flex shrink-0 items-center gap-1 lg:gap-2">
            <ThemeToggle className={TILE} />
            <LanguageSwitcher className={LANGUAGE} />
            <span aria-hidden className="mx-1 hidden h-6 w-px bg-line lg:block" />
            <UserLink user={user} className="hidden max-w-[20rem] items-center gap-2.5 rounded-[10px] px-1.5 py-1 hover:bg-soft lg:flex" />
            <button type="button" onClick={() => void signOut()} className={`${SIGN_OUT} hidden lg:inline-flex`}>
              <LogOut className="size-4" aria-hidden />
              {t("account.signOut")}
            </button>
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
            className={`sticky top-[112px] hidden max-h-[calc(100dvh-128px)] w-[260px] shrink-0 overflow-y-auto rounded-[12px] px-[18px] py-[22px] lg:block ${CARD}`}
            data-testid="admin-sidebar"
          >
            <AdminNavList role={user.role} aiDrafts={aiDrafts} />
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
          <AdminNavList role={user.role} aiDrafts={aiDrafts} onNavigate={closeMenu} />
          <div className="mt-auto flex flex-col gap-3 border-t border-line pt-4">
            <UserLink user={user} className="flex items-center gap-2.5 rounded-[10px] px-1.5 py-1 hover:bg-soft" />
            <button type="button" onClick={() => void signOut()} className={`${SIGN_OUT} flex w-full`}>
              <LogOut className="size-4" aria-hidden />
              {t("account.signOut")}
            </button>
          </div>
        </div>
      </dialog>
    </div>
  );
}
