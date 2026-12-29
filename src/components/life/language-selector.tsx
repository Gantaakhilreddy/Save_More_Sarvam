import { Globe } from "lucide-react";
import { useI18n } from "@/components/life/i18n-provider";
import { normalizeLanguageCode, SUPPORTED_LANGUAGES, type LanguageCode } from "@/lib/lifeos/i18n";
import { cn } from "@/lib/utils";

type Props = {
  variant?: "compact" | "field" | "pills";
  value?: LanguageCode;
  onChange?: (code: LanguageCode) => void;
  includeAuto?: boolean;
  autoValue?: string;
  onAutoChange?: (val: string) => void;
  className?: string;
  ariaLabel?: string;
};

export function LanguageSelector({
  variant = "compact",
  value,
  onChange,
  includeAuto = false,
  autoValue,
  onAutoChange,
  className,
  ariaLabel,
}: Props) {
  const { lang, setLang, t } = useI18n();
  const active = value ?? lang;

  function handleChange(next: string) {
    if (includeAuto && next === "auto") {
      onAutoChange?.("auto");
      return;
    }
    const code = normalizeLanguageCode(next, "en");
    if (onAutoChange) onAutoChange(code);
    if (onChange) onChange(code);
    else setLang(code);
  }

  if (variant === "pills") {
    return (
      <div className={cn("flex flex-wrap gap-1.5", className)} role="radiogroup" aria-label={ariaLabel || t("common.selectLanguage")}>
        {SUPPORTED_LANGUAGES.map((l) => {
          const on = active === l.code;
          return (
            <button
              key={l.code}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => handleChange(l.code)}
              className={cn(
                "rounded-full px-3 py-1.5 text-sm font-medium transition-all",
                on
                  ? "bg-ink text-paper shadow-sm"
                  : "border border-line bg-card text-ink hover:bg-ink/5",
              )}
            >
              {l.label}
            </button>
          );
        })}
      </div>
    );
  }

  if (variant === "field") {
    return (
      <select
        aria-label={ariaLabel || t("common.selectLanguage")}
        value={includeAuto && autoValue === "auto" ? "auto" : active}
        onChange={(e) => handleChange(e.target.value)}
        className={cn(
          "h-11 w-full rounded-xl border border-line bg-card px-3 text-sm text-ink outline-none focus:border-accent focus:ring-2 focus:ring-accent/20",
          className,
        )}
      >
        {includeAuto ? <option value="auto">{t("assistant.autoDetect")}</option> : null}
        {SUPPORTED_LANGUAGES.map((l) => (
          <option key={l.code} value={l.code}>
            {l.label}
          </option>
        ))}
      </select>
    );
  }

  return (
    <label
      className={cn(
        "inline-flex h-9 max-w-full shrink items-center gap-1.5 rounded-full border border-line bg-card px-2 text-xs font-medium text-ink shadow-xs transition-colors hover:bg-ink/5 sm:px-2.5",
        className,
      )}
      title={t("common.selectLanguage")}
    >
      <Globe className="size-3.5 shrink-0 text-accent" />
      <select
        aria-label={ariaLabel || t("common.selectLanguage")}
        value={includeAuto && autoValue === "auto" ? "auto" : active}
        onChange={(e) => handleChange(e.target.value)}
        className="min-w-0 max-w-[5.25rem] cursor-pointer bg-transparent text-xs font-medium text-ink outline-none sm:max-w-[7.5rem]"
      >
        {includeAuto ? <option value="auto">{t("assistant.autoDetect")}</option> : null}
        {SUPPORTED_LANGUAGES.map((l) => (
          <option key={l.code} value={l.code} className="bg-card text-ink">
            {l.label}
          </option>
        ))}
      </select>
    </label>
  );
}
