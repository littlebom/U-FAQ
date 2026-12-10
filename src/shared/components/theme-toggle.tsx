"use client";

import { useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { useT } from "@/shared/lib/i18n/client";

const subscribe = () => () => undefined;

/**
 * Switches between the light and the dark palette. Until the person presses it, the theme follows the operating
 * system (theme-provider.tsx); the choice is then kept in this browser by next-themes, for the Portal too.
 * The icon shows the theme in use and the label says what a press does. The server cannot know the theme, so the
 * first render is always the light state and the real one follows once the page is live.
 */
export function ThemeToggle({ className }: { className?: string }) {
  const t = useT();
  const { resolvedTheme, setTheme } = useTheme();
  const live = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const dark = live && resolvedTheme === "dark";
  const label = t(dark ? "theme.toLight" : "theme.toDark");

  return (
    <button type="button" className={className} onClick={() => setTheme(dark ? "light" : "dark")} aria-label={label} title={label} data-testid="theme-toggle">
      {dark ? <Moon className="size-[18px]" aria-hidden /> : <Sun className="size-[18px]" aria-hidden />}
    </button>
  );
}
