"use client";

import { useEffect, useId, useRef, useState, type FocusEvent, type KeyboardEvent } from "react";
import { ChevronDown, LogOut, UserCog } from "lucide-react";
import { InitialsAvatar } from "@/shared/components/initials-avatar";
import { FOCUS_RING } from "@/shared/components/ui";
import { useLocale, useT } from "@/shared/lib/i18n/client";
import type { Role } from "../../_internal/policies";

export interface AdminFrameUser {
  name: string;
  role: Role;
}

const ROW = `flex w-full items-center gap-2.5 rounded-[10px] px-3 py-2.5 text-left text-[14px] font-semibold hover:bg-soft ${FOCUS_RING}`;

function RoleBadge({ role }: { role: Role }) {
  return (
    <span className="rounded-[6px] bg-[var(--rose)] px-1.5 py-0.5 text-[10.5px] font-bold tracking-wide text-brand-ink" data-testid="admin-role">
      {role}
    </span>
  );
}

/** Who is signed in: the avatar, the name and the role. */
export function UserIdentity({ user }: { user: AdminFrameUser }) {
  return (
    <span className="flex min-w-0 items-center gap-2.5" data-testid="admin-user">
      <InitialsAvatar name={user.name} />
      <span className="min-w-0 truncate text-[14px] font-semibold text-ink">{user.name}</span>
      <RoleBadge role={user.role} />
    </span>
  );
}

/**
 * The two account actions: the account page (a Portal page, so a full page load) and signing out. Used in the
 * avatar menu of the top bar and at the foot of the phone menu.
 */
export function AccountActions({ onSignOut }: { onSignOut: () => void }) {
  const t = useT();
  const locale = useLocale();
  return (
    <>
      <a href={`/${locale}/account`} className={`${ROW} text-ink`}>
        <UserCog className="size-4 shrink-0 text-ink-2" aria-hidden />
        {t("admin.userMenu.settings")}
      </a>
      <button type="button" onClick={onSignOut} className={`${ROW} text-[var(--tone-red-ink)]`}>
        <LogOut className="size-4 shrink-0" aria-hidden />
        {t("account.signOut")}
      </button>
    </>
  );
}

/**
 * The avatar in the top bar opens a small panel with the account actions. A disclosure (a button with
 * aria-expanded and a panel of ordinary links and buttons), not an ARIA menu: Tab moves through it as usual.
 * Escape closes it and gives the focus back to the button; a press outside it or the focus leaving it closes it.
 */
export function UserMenu({ user, onSignOut, className = "" }: { user: AdminFrameUser; onSignOut: () => void; className?: string }) {
  const t = useT();
  const panelId = useId();
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape" && open) {
      event.stopPropagation();
      setOpen(false);
      button.current?.focus();
    }
  };
  const onBlur = (event: FocusEvent<HTMLDivElement>) => {
    if (open && !event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false);
  };

  return (
    <div ref={root} className={`relative ${className}`} onKeyDown={onKeyDown} onBlur={onBlur}>
      <button
        ref={button}
        type="button"
        onClick={() => setOpen((was) => !was)}
        aria-expanded={open}
        aria-controls={panelId}
        className={`flex max-w-[20rem] items-center gap-2 rounded-[10px] px-1.5 py-1 hover:bg-soft ${FOCUS_RING}`}
        data-testid="admin-user-menu-button"
      >
        <UserIdentity user={user} />
        <span className="sr-only">{t("admin.userMenu.label")}</span>
        <ChevronDown className={`size-4 shrink-0 text-ink-muted transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>
      <div
        id={panelId}
        hidden={!open}
        className="absolute right-0 top-[calc(100%+10px)] z-50 w-60 rounded-[12px] border border-line bg-surface p-1.5 shadow-[var(--shadow-float)]"
        data-testid="admin-user-menu"
      >
        <AccountActions onSignOut={onSignOut} />
      </div>
    </div>
  );
}
