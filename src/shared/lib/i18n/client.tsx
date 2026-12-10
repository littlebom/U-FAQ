"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { DEFAULT_LOCALE, type Locale } from "./config";
import { makeT, withOverrides, type TFunction } from "./translate";

type Overrides = Readonly<Record<string, string>>;

const I18nContext = createContext<{ locale: Locale; overrides?: Overrides }>({ locale: DEFAULT_LOCALE });

/**
 * Provides the active locale to client components. The portal's `[locale]` layout (a Server Component) reads the
 * locale from the URL segment and passes it down once; navigating to another locale's URL renders a new tree.
 * `overrides` replaces single messages for everything below: the layouts pass the site name from the settings.
 */
export function I18nProvider({ locale, overrides, children }: { locale: Locale; overrides?: Overrides; children: ReactNode }) {
  const value = useMemo(() => ({ locale, overrides }), [locale, overrides]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useLocale(): Locale {
  return useContext(I18nContext).locale;
}

/** Bound translator for client components: `const t = useT(); t("site.name")`. */
export function useT(): TFunction {
  const { locale, overrides } = useContext(I18nContext);
  return useMemo(() => withOverrides(makeT(locale), overrides), [locale, overrides]);
}
