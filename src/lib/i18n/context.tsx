"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

export type Lang = "ar" | "en";

interface I18nValue {
  lang: Lang;
  isAr: boolean;
  dir: "rtl" | "ltr";
  /** Picks the right string for the current language. */
  t: (en: string, ar: string) => string;
  setLang: (lang: Lang) => void;
  toggle: () => void;
}

const I18nContext = createContext<I18nValue | null>(null);

export function I18nProvider({ initialLang, children }: { initialLang: Lang; children: React.ReactNode }) {
  const [lang, setLangState] = useState<Lang>(initialLang);

  const apply = useCallback((next: Lang) => {
    setLangState(next);
    document.documentElement.lang = next;
    document.documentElement.dir = next === "ar" ? "rtl" : "ltr";
    document.cookie = `fs_lang=${next}; path=/; max-age=31536000; samesite=lax`;
    try {
      localStorage.setItem("fs_lang", next);
    } catch {
      /* storage may be blocked; the cookie still works */
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
  }, [lang]);

  const value = useMemo<I18nValue>(
    () => ({
      lang,
      isAr: lang === "ar",
      dir: lang === "ar" ? "rtl" : "ltr",
      t: (en: string, ar: string) => (lang === "ar" ? ar : en),
      setLang: apply,
      toggle: () => apply(lang === "ar" ? "en" : "ar"),
    }),
    [lang, apply],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("useI18n must be used inside <I18nProvider>");
  return ctx;
}
