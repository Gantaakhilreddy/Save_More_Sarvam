import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Mark } from "@/components/life/mark";
import { Button } from "@/components/life/ui";
import { RedirectToSignIn } from "@/lib/auth/gates";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { saveOnboarding } from "@/lib/lifeos/api";
import { CURRENCIES, FOCUS_AREAS, LOCALES } from "@/lib/lifeos/logic";
import { useLife } from "@/lib/lifeos/store";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/onboarding")({ component: Onboarding });

function Onboarding() {
  const { user, isPending } = useCurrentUserState();
  const ws = useLife((s) => s.ws);
  const pending = useLife((s) => s.pending);
  const refresh = useLife((s) => s.refresh);
  const [step, setStep] = useState(0);
  const [name, setName] = useState("");
  const [timezone, setTimezone] = useState("UTC");
  const [currency, setCurrency] = useState("USD");
  const [locale, setLocale] = useState("en");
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
    return <main className="grid min-h-screen place-items-center bg-paper text-muted">Preparing your space…</main>;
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
            <h1 className="font-display text-4xl">What should LifeOS call you?</h1>
            <p className="text-sm text-muted">Only a name, a timezone, and a currency. Nothing else is required.</p>
            <label className="block text-sm text-muted">Preferred name
              <input value={name} onChange={(e) => setName(e.target.value)} className="mt-1 h-11 w-full rounded-xl border border-line bg-card px-3 text-ink" />
            </label>
            <label className="block text-sm text-muted">Timezone
              <input value={timezone} onChange={(e) => setTimezone(e.target.value)} className="mt-1 h-11 w-full rounded-xl border border-line bg-card px-3 text-ink" />
            </label>
            <label className="block text-sm text-muted">Currency
              <select value={currency} onChange={(e) => setCurrency(e.target.value)} className="mt-1 h-11 w-full rounded-xl border border-line bg-card px-3">
                {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
              </select>
            </label>
            <label className="block text-sm text-muted">Language for the assistant
              <select value={locale} onChange={(e) => setLocale(e.target.value)} className="mt-1 h-11 w-full rounded-xl border border-line bg-card px-3">
                {LOCALES.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
              </select>
            </label>
            <Button intent="primary" disabled={!name.trim()} onClick={() => setStep(1)}>Continue</Button>
          </section>
        ) : null}
        {step === 1 ? (
          <section>
            <h1 className="font-display text-4xl">What do you want to keep in order?</h1>
            <p className="mt-2 text-sm text-muted">Pick any. You can ignore the rest.</p>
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
              <Button intent="quiet" onClick={() => setStep(0)}>Back</Button>
              <Button intent="primary" onClick={() => setStep(2)}>Continue</Button>
            </div>
          </section>
        ) : null}
        {step === 2 ? (
          <section className="space-y-4">
            <h1 className="font-display text-4xl">Your records stay yours.</h1>
            <p className="text-sm text-muted">
              LifeOS only reads what you save in this account. It will not pretend to know a document, a balance, or a booking it does not have. Calendar apps and card payments are not connected.
            </p>
            <label className="flex items-start gap-3 text-sm">
              <input type="checkbox" checked={sample} onChange={(e) => setSample(e.target.checked)} className="mt-1 size-4" />
              <span>Load a sample week I can delete. It is labeled Sample and is not real personal history.</span>
            </label>
            {error ? <p className="text-sm text-danger">{error}</p> : null}
            <div className="flex gap-2">
              <Button intent="quiet" onClick={() => setStep(1)}>Back</Button>
              <Button intent="primary" disabled={busy} onClick={() => void finish()}>{busy ? "Creating…" : "Enter LifeOS"}</Button>
            </div>
          </section>
        ) : null}
      </div>
    </main>
  );
}
