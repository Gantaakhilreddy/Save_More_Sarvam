import { createFileRoute, Navigate, useNavigate } from "@tanstack/react-router";
import { Sparkles } from "lucide-react";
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
  const navigate = useNavigate();
  const { user, isPending } = useCurrentUserState();
  const { lang, setLang, t } = useI18n();
  const ws = useLife((s) => s.ws);
  const refresh = useLife((s) => s.refresh);
  const markOnboarded = useLife((s) => s.markOnboarded);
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
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz) setTimezone(tz);
    if (user?.displayName) setName((prev) => prev || user.displayName || "");
  }, [user?.displayName]);

  // Never block step 0 behind a full 25-table workspace load!
  if (isPending && !user) {
    return (
      <main className="fundie-auth-shell grid min-h-screen place-items-center px-4">
        <div className="fundie-card flex items-center gap-3 px-6 py-4 text-sm font-semibold">
          <span className="size-4 animate-spin rounded-full border-2 border-accent border-t-transparent" />
          {t("auth.preparing")}
        </div>
      </main>
    );
  }
  if (!user) return <RedirectToSignIn />;
  if (ws?.profile.onboarded && ws.profile.userId === user.id) return <Navigate to="/home" />;

  async function finish() {
    setBusy(true);
    setError("");
    try {
      const res = await saveOnboarding({ data: { name, timezone, currency, locale, focus, sample } });
      if (!res.ok) {
        setError(res.error);
        setBusy(false);
        return;
      }
      // Update local state immediately so /_authenticated never bounces back to /onboarding,
      // then wait for the fresh workspace snapshot (including any sample data) before navigating.
      if (user) {
        markOnboarded({
          userId: user.id,
          preferredName: name.trim(),
          timezone: timezone.trim() || "UTC",
          currency: currency || "USD",
          locale: locale || "en",
          focusAreas: focus,
        });
      }
      await refresh();
      await navigate({ to: "/home", replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not finish setup.");
      setBusy(false);
    }
  }

  return (
    <main className="fundie-auth-shell grid min-h-screen place-items-center px-4 py-10 text-ink">
      <div className="fundie-card animate-pop-in w-full max-w-xl p-6 sm:p-8">
        <div className="mb-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Mark />
            <span className="font-display text-2xl font-bold tracking-tight">LifeOS</span>
          </div>
          <div className="flex items-center gap-1.5" aria-label={`Step ${step + 1} of 3`}>
            {[0, 1, 2].map((i) => (
              <span
                key={i}
                className={cn(
                  "h-2.5 rounded-full transition-all duration-300",
                  i === step ? "w-8 bg-[var(--lime)]" : i < step ? "w-4 bg-good" : "w-2.5 bg-line",
                )}
              />
            ))}
          </div>
        </div>
        {step === 0 ? (
          <section className="animate-page-in space-y-4">
            <span className="fundie-pill-tag inline-flex items-center gap-1.5">
              <Sparkles className="size-3.5" /> Step 1 of 3
            </span>
            <h1 className="font-display text-4xl font-bold">{t("onboarding.nameTitle")}</h1>
            <p className="text-sm text-muted">{t("onboarding.nameLede")}</p>
            <div className="space-y-1.5">
              <span className="block text-sm font-semibold text-muted">{t("onboarding.language")}</span>
              <LanguageSelector
                variant="pills"
                value={lang}
                onChange={(code) => {
                  setLocale(code);
                  setLang(code, { persist: false });
                }}
              />
            </div>
            <label className="block text-sm font-semibold text-muted">{t("onboarding.preferredName")}
              <input value={name} onChange={(e) => setName(e.target.value)} className="mt-1 h-12 w-full rounded-2xl border-2 border-line bg-paper px-3.5 font-medium text-ink focus:border-accent focus:outline-none" />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-sm font-semibold text-muted">{t("onboarding.timezone")}
                <input value={timezone} onChange={(e) => setTimezone(e.target.value)} className="mt-1 h-12 w-full rounded-2xl border-2 border-line bg-paper px-3.5 font-medium text-ink focus:border-accent focus:outline-none" />
              </label>
              <label className="block text-sm font-semibold text-muted">{t("onboarding.currency")}
                <select value={currency} onChange={(e) => setCurrency(e.target.value)} className="mt-1 h-12 w-full rounded-2xl border-2 border-line bg-paper px-3.5 font-medium text-ink focus:border-accent focus:outline-none">
                  {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
                </select>
              </label>
            </div>
            <Button intent="lime" className="h-12 w-full text-base font-bold" disabled={!name.trim()} onClick={() => setStep(1)}>{t("common.continue")}</Button>
          </section>
        ) : null}
        {step === 1 ? (
          <section className="animate-page-in">
            <span className="fundie-pill-tag inline-flex items-center gap-1.5">
              <Sparkles className="size-3.5" /> Step 2 of 3
            </span>
            <h1 className="mt-3 font-display text-4xl font-bold">{t("onboarding.focusTitle")}</h1>
            <p className="mt-2 text-sm text-muted">{t("onboarding.focusLede")}</p>
            <div className="mt-6 flex flex-wrap gap-2.5">
              {FOCUS_AREAS.map((area) => {
                const on = focus.includes(area);
                return (
                  <button
                    key={area}
                    type="button"
                    onClick={() => setFocus(on ? focus.filter((f) => f !== area) : [...focus, area])}
                    className={cn(
                      "motion-control btn-tactile h-11 rounded-full border-2 px-4 text-sm font-bold",
                      on
                        ? "border-[#142a18] bg-[var(--lime)] text-[#0d2412] shadow-[0_3px_0_#1f8f47]"
                        : "border-line bg-paper text-ink hover:border-accent",
                    )}
                  >
                    {area}
                  </button>
                );
              })}
            </div>
            <div className="mt-8 flex gap-2.5">
              <Button intent="quiet" onClick={() => setStep(0)}>{t("common.back")}</Button>
              <Button intent="lime" className="flex-1 h-11 font-bold" onClick={() => setStep(2)}>{t("common.continue")}</Button>
            </div>
          </section>
        ) : null}
        {step === 2 ? (
          <section className="animate-page-in space-y-4">
            <span className="fundie-pill-tag inline-flex items-center gap-1.5">
              <Sparkles className="size-3.5" /> Step 3 of 3
            </span>
            <h1 className="font-display text-4xl font-bold">{t("onboarding.privacyTitle")}</h1>
            <p className="text-sm text-muted">{t("onboarding.privacyBody")}</p>
            <label className="flex cursor-pointer items-start gap-3 rounded-2xl border-2 border-line bg-paper p-4 text-sm font-medium transition-colors hover:border-accent">
              <input type="checkbox" checked={sample} onChange={(e) => setSample(e.target.checked)} className="mt-0.5 size-5 accent-[#39d86c]" />
              <span>{t("onboarding.loadSample")}</span>
            </label>
            {error ? <p className="rounded-2xl bg-danger/10 px-3.5 py-2 text-sm font-medium text-danger">{error}</p> : null}
            <div className="flex gap-2.5 pt-2">
              <Button intent="quiet" onClick={() => setStep(1)}>{t("common.back")}</Button>
              <Button intent="lime" className="flex-1 h-12 text-base font-bold" disabled={busy} onClick={() => void finish()}>
                {busy ? (
                  <span className="inline-flex items-center gap-2">
                    <span className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
                    {t("onboarding.creating")}
                  </span>
                ) : t("onboarding.enter")}
              </Button>
            </div>
          </section>
        ) : null}
      </div>
    </main>
  );
}
