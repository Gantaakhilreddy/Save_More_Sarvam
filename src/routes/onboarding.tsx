import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Mark } from "@/components/life/mark";
import { useI18n } from "@/components/life/i18n-provider";
import { LanguageSelector } from "@/components/life/language-selector";
import { Button } from "@/components/life/ui";
import { RedirectToSignIn } from "@/lib/auth/gates";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { saveOnboarding } from "@/lib/lifeos/api";
import { CURRENCIES, FOCUS_AREAS } from "@/lib/lifeos/logic";
import { useLife } from "@/lib/lifeos/store";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/onboarding")({ component: Onboarding });

function Onboarding() {
  const { user, isPending } = useCurrentUserState();
  const { lang, setLang, t } = useI18n();
  const ws = useLife((s) => s.ws);
  const pending = useLife((s) => s.pending);
  const refresh = useLife((s) => s.refresh);
  const [step, setStep] = useState(0);
  const [name, setName] = useState("");
  const [timezone, setTimezone] = useState("Asia/Kolkata");
  const [currency, setCurrency] = useState("INR");
  const [locale, setLocale] = useState<string>(lang || "en");
  const [focus, setFocus] = useState<string[]>([]);
  const [sample, setSample] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (user) void refresh();
  }, [user?.id, refresh]);

  useEffect(() => {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz) setTimezone(tz);
    if (user?.displayName) setName(user.displayName);
  }, [user?.displayName]);

  if (isPending || (user && !ws && pending)) {
    return <main className="grid min-h-screen place-items-center bg-paper text-muted">{t("auth.preparing")}</main>;
  }
  if (!user) return <RedirectToSignIn />;
  if (ws?.profile.onboarded) return <Navigate to="/home" />;

  async function finish() {
    setBusy(true);
    setError("");
    try {
      const res = await saveOnboarding({ data: { name, timezone, currency, locale, focus, sample } });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      await refresh();
      window.location.href = "/home";
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not finish setup.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen bg-paper px-4 py-10 text-ink">
      <div className="mx-auto w-full max-w-lg">
        <div className="mb-8 flex items-center gap-2">
          <Mark />
          <span className="font-display text-xl">LifeOS</span>
        </div>
        {step === 0 ? (
          <section className="space-y-4">
            <h1 className="font-display text-4xl">{t("onboarding.nameTitle")}</h1>
            <p className="text-sm text-muted">{t("onboarding.nameLede")}</p>
            <div className="space-y-1.5">
              <span className="block text-sm text-muted">{t("onboarding.language")}</span>
              <LanguageSelector
                variant="pills"
                value={lang}
                onChange={(code) => {
                  setLocale(code);
                  setLang(code, { persist: false });
                }}
              />
            </div>
            <label className="block text-sm text-muted">{t("onboarding.preferredName")}
              <input value={name} onChange={(e) => setName(e.target.value)} className="mt-1 h-11 w-full rounded-xl border border-line bg-card px-3 text-ink" />
            </label>
            <label className="block text-sm text-muted">{t("onboarding.timezone")}
              <input value={timezone} onChange={(e) => setTimezone(e.target.value)} className="mt-1 h-11 w-full rounded-xl border border-line bg-card px-3 text-ink" />
            </label>
            <label className="block text-sm text-muted">{t("onboarding.currency")}
              <select value={currency} onChange={(e) => setCurrency(e.target.value)} className="mt-1 h-11 w-full rounded-xl border border-line bg-card px-3">
                {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
              </select>
            </label>
            <Button intent="primary" disabled={!name.trim()} onClick={() => setStep(1)}>{t("common.continue")}</Button>
          </section>
        ) : null}
        {step === 1 ? (
          <section>
            <h1 className="font-display text-4xl">{t("onboarding.focusTitle")}</h1>
            <p className="mt-2 text-sm text-muted">{t("onboarding.focusLede")}</p>
            <div className="mt-6 flex flex-wrap gap-2">
              {FOCUS_AREAS.map((area) => {
                const on = focus.includes(area);
                return (
                  <button key={area} type="button" onClick={() => setFocus(on ? focus.filter((f) => f !== area) : [...focus, area])} className={cn("h-11 rounded-full px-4 text-sm", on ? "bg-ink text-paper" : "bg-card shadow-card")}>
                    {area}
                  </button>
                );
              })}
            </div>
            <div className="mt-8 flex gap-2">
              <Button intent="quiet" onClick={() => setStep(0)}>{t("common.back")}</Button>
              <Button intent="primary" onClick={() => setStep(2)}>{t("common.continue")}</Button>
            </div>
          </section>
        ) : null}
        {step === 2 ? (
          <section className="space-y-4">
            <h1 className="font-display text-4xl">{t("onboarding.privacyTitle")}</h1>
            <p className="text-sm text-muted">{t("onboarding.privacyBody")}</p>
            <label className="flex items-start gap-3 text-sm">
              <input type="checkbox" checked={sample} onChange={(e) => setSample(e.target.checked)} className="mt-1 size-4" />
              <span>{t("onboarding.loadSample")}</span>
            </label>
            {error ? <p className="text-sm text-danger">{error}</p> : null}
            <div className="flex gap-2">
              <Button intent="quiet" onClick={() => setStep(1)}>{t("common.back")}</Button>
              <Button intent="primary" disabled={busy} onClick={() => void finish()}>{busy ? t("onboarding.creating") : t("onboarding.enter")}</Button>
            </div>
          </section>
        ) : null}
      </div>
    </main>
  );
}
