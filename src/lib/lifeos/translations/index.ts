import type { LanguageCode } from "../i18n.ts";
import { normalizeLanguageCode } from "../i18n.ts";
import { bn } from "./bn.ts";
import { en, type TranslationDict, type TranslationKey } from "./en.ts";
import { gu } from "./gu.ts";
import { hi } from "./hi.ts";
import { kn } from "./kn.ts";
import { ml } from "./ml.ts";
import { mr } from "./mr.ts";
import { pa } from "./pa.ts";
import { ta } from "./ta.ts";
import { te } from "./te.ts";

export type { TranslationDict, TranslationKey };

export const DICTIONARIES: Record<LanguageCode, TranslationDict> = {
  en,
  hi,
  te,
  ta,
  kn,
  ml,
  bn,
  mr,
  gu,
  pa,
};

/**
 * Translate a UI key into the requested language with `{var}` interpolation.
 * Always falls back cleanly to English if a key is missing.
 */
export function translateKey(
  lang: unknown,
  key: TranslationKey,
  vars?: Record<string, string | number>,
): string {
  const code = normalizeLanguageCode(lang);
  const dict = DICTIONARIES[code] ?? en;
  let text = dict[key] ?? en[key] ?? key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      text = text.replaceAll(`{${k}}`, String(v));
    }
  }
  return text;
}

/**
 * Translate a canonical database category identifier (e.g. "Food", "Groceries")
 * to its localized display label without changing the stored DB value.
 */
export function translateCategory(lang: unknown, category: string): string {
  const key = `cat.${category}` as TranslationKey;
  if (key in en) {
    return translateKey(lang, key);
  }
  return category;
}
