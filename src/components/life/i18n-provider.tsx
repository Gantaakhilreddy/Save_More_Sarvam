import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { updateLocale } from "@/lib/lifeos/api";
import {
  getLanguageMeta,
  normalizeLanguageCode,
  SUPPORTED_LANGUAGES,
  type LanguageCode,
  type LanguageMeta,
} from "@/lib/lifeos/i18n";
import { useLife } from "@/lib/lifeos/store";
import { translateCategory, translateKey, type TranslationKey } from "@/lib/lifeos/translations";

const STORAGE_KEY = "lifeos-locale";

type I18nContextValue = {
  lang: LanguageCode;
  meta: LanguageMeta;
  bcp47: string;
  intlLocale: string;
  setLang: (code: LanguageCode, opts?: { persist?: boolean }) => void;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
  tCat: (category: string) => string;
  languages: readonly LanguageMeta[];
};

const I18nContext = createContext<I18nContextValue>({
  lang: "en",
  meta: SUPPORTED_LANGUAGES[0],
  bcp47: "en-IN",
  intlLocale: "en-IN",
  setLang: () => {},
  t: (key, vars) => translateKey("en", key, vars),
  tCat: (cat) => translateCategory("en", cat),
  languages: SUPPORTED_LANGUAGES,
});

export function I18nProvider({ children }: { children: ReactNode }) {
  const ws = useLife((s) => s.ws);
  const wsLocale = ws?.profile?.locale;
  const [lang, setLangState] = useState<LanguageCode>("en");

  // Hydrate pre-auth preference from localStorage on client mount.
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) setLangState(normalizeLanguageCode(saved, "en"));
    } catch {
      // Ignore storage errors in private browsing.
    }
  }, []);

  // Once workspace loads from DB, sync profile locale (DB is source of truth across devices/sessions).
  useEffect(() => {
    if (!wsLocale) return;
    const normalized = normalizeLanguageCode(wsLocale, "en");
    setLangState(normalized);
    try {
      localStorage.setItem(STORAGE_KEY, normalized);
    } catch {
      // Ignore storage errors.
    }
  }, [wsLocale]);

  // Keep <html lang="..."> synchronized for accessibility, Indic glyph shaping, and Intl formatting.
  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.lang = lang;
    }
  }, [lang]);

  const setLang = useCallback(
    (code: LanguageCode, opts?: { persist?: boolean }) => {
      const normalized = normalizeLanguageCode(code, "en");
      setLangState(normalized);
      try {
        localStorage.setItem(STORAGE_KEY, normalized);
      } catch {
        // Ignore storage errors.
      }
      if (typeof document !== "undefined") {
        document.documentElement.lang = normalized;
      }

      // Optimistically update store so zero page reload is needed across every route.
      const current = useLife.getState().ws;
      if (current) {
        useLife.setState({
          ws: {
            ...current,
            profile: { ...current.profile, locale: normalized },
          },
        });
        if (opts?.persist !== false) {
          void updateLocale({ data: { locale: normalized } }).catch(() => {
            // Keep local selection active even if offline; next online save syncs it.
          });
        }
      }
    },
    [],
  );

  const meta = useMemo(() => getLanguageMeta(lang), [lang]);

  const value = useMemo<I18nContextValue>(
    () => ({
      lang,
      meta,
      bcp47: meta.bcp47,
      intlLocale: meta.intlLocale,
      setLang,
      t: (key, vars) => translateKey(lang, key, vars),
      tCat: (cat) => translateCategory(lang, cat),
      languages: SUPPORTED_LANGUAGES,
    }),
    [lang, meta, setLang],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  return useContext(I18nContext);
}
