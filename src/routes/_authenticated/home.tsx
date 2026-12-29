import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, Calendar, Clock, FileText, ListChecks, Mail, PiggyBank, SlidersHorizontal, Sparkles, Target, TrendingUp } from "lucide-react";
import { useEffect, useState } from "react";
import { SectionIntro } from "@/components/life/section-intro";
import { Badge, Button, Card, Modal, Sample } from "@/components/life/ui";
import { useI18n } from "@/components/life/i18n-provider";
import { AudioPlayerControls } from "@/components/life/voice-controls";
import { rewriteBriefing, setWidgets } from "@/lib/lifeos/api";
import { computeAccountBalances } from "@/lib/lifeos/finance";
import { composeBriefing, dayKeyOf, formatMoney, formatWhen, hourIn, todayKey, WIDGETS } from "@/lib/lifeos/logic";
import { commit, useLife } from "@/lib/lifeos/store";

export const Route = createFileRoute("/_authenticated/home")({ component: Home });

function Home() {
  const ws = useLife((s) => s.ws);
  const { t, lang } = useI18n();
  const [now, setNow] = useState<Date | null>(null);
  const [arrange, setArrange] = useState(false);
  const [widgets, setLocal] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setNow(new Date());
    const t = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(t);
  }, []);

  const tz = ws?.profile.timezone || "UTC";
  const locale = lang || ws?.profile.locale || "en";
  const today = now ? todayKey(tz, now) : todayKey(tz);
  const hour = now ? hourIn(tz, now) : 12;
  const tasksToday = ws?.tasks.filter((t) => t.status !== "done" && t.dueAt && dayKeyOf(t.dueAt, tz) === today) ?? [];
  const eventsToday = ws?.events.filter((e) => dayKeyOf(e.startsAt, tz) === today) ?? [];
  const reminders = ws?.reminders.filter((r) => !r.done && dayKeyOf(r.remindAt, tz) <= shiftish(today, 1)) ?? [];
  const billsSoon = ws?.bills.filter((b) => b.active && b.nextDue >= today && b.nextDue <= shiftish(today, 7)) ?? [];
  const briefing = composeBriefing({
    name: ws?.profile.preferredName || "",
    hour,
    tasksToday: tasksToday.map((t) => ({ title: t.title, priority: t.priority })),
    openTasks: ws?.tasks.filter((t) => t.status !== "done").length ?? 0,
    eventsToday: eventsToday.map((e) => ({
      title: e.title,
      time: formatWhen(e.startsAt, tz, locale, { hour: "numeric", minute: "2-digit" }),
    })),
    reminders: reminders.map((r) => ({ title: r.title })),
    billsSoon: billsSoon.map((b) => ({ name: b.name })),
  });

  if (!ws) return null;
  const shown = ws.profile.widgets.length ? ws.profile.widgets : WIDGETS.map((w) => w.id);
  const dateLabel = now
    ? formatWhen(now.toISOString(), tz, locale, { weekday: "long", month: "long", day: "numeric" })
    : "";
  const pendingDrafts = ws.emailDrafts.filter((d) => d.status === "draft").length;
  const connectedCals = ws.calendarConnections.length;

  const openTasks = ws.tasks.filter((t) => t.status !== "done" && t.mine);
  const activeGoals = ws.goals.filter((g) => g.status === "active");
  const nextEvent = [...eventsToday].sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0];
  const moneyCurrency = ws.financeConfig.currency || ws.profile.currency || "INR";
  const moneyBalances = computeAccountBalances(ws.transactions, moneyCurrency);

  return (
    <div className="workspace-home">
      <SectionIntro
        icon={Sparkles}
        badge={dateLabel || t("nav.section.workspace")}
        title={ws.profile.preferredName ? `${t("home.title")} · ${ws.profile.preferredName}` : t("home.title")}
        description="Your daily snapshot in one place — check your savings, upcoming schedule, due tasks, reminders, bills, and goals at a glance."
        tone="peri"
        className="mb-4"
        action={
          <div className="flex flex-wrap gap-2">
            <Button intent="quiet" onClick={() => { setLocal(shown); setArrange(true); }}><SlidersHorizontal className="size-4" />{t("home.customize")}</Button>
            <Link to="/assistant" className="home-primary"><Sparkles className="size-4" />{t("nav.assistant")}</Link>
          </div>
        }
      />

      <div className="stagger mt-5 flex flex-wrap gap-2">
        <Link to="/assistant">
          <Badge tone={ws.aiAvailable ? "good" : "warn"} className="btn-tactile cursor-pointer px-3 py-1 transition-all hover:shadow-sm">
            {ws.aiAvailable ? <span className="live-dot text-good" /> : <Sparkles className="size-3" />}
            AI {ws.aiAvailable ? "ready" : "offline"}
          </Badge>
        </Link>
        <Link to="/calendar">
          <Badge tone={connectedCals > 0 ? "google" : "neutral"} className="cursor-pointer px-3 py-1 transition-opacity hover:opacity-80">
            <Calendar className="size-3" />
            {connectedCals > 0 ? `${connectedCals} calendar(s) linked` : "Link Google / Outlook"}
          </Badge>
        </Link>
        <Link to="/assistant">
          <Badge tone={pendingDrafts > 0 ? "accent" : "neutral"} className="cursor-pointer px-3 py-1 transition-opacity hover:opacity-80">
            <Mail className="size-3" />
            {pendingDrafts > 0 ? `${pendingDrafts} email draft(s) ready` : "Auto email drafting"}
          </Badge>
        </Link>
      </div>

      {shown.includes("briefing") ? (
        <section className="briefing-panel animate-page-in mt-7">
          <div className="briefing-copy">
          <p className="briefing-label"><Sparkles className="size-4" /> {t("home.briefing")}</p>
          <h2 className="mt-4 font-display text-2xl leading-snug sm:text-3xl">{briefing}</h2>
          {ws.profile.briefingDay === today && ws.profile.briefingText ? (
            <p className="mt-4 rounded-2xl bg-paper px-4 py-3 text-sm text-muted">
              <span className="font-medium text-ink">AI rewrite:</span> {ws.profile.briefingText}
            </p>
          ) : null}
          <div className="mt-5 flex flex-wrap items-center gap-2">
            <Button
              intent="quiet"
              className="briefing-action"
              disabled={busy}
              onClick={() => {
                setBusy(true);
                void rewriteBriefing({ data: { draft: briefing, day: today } }).then(async (res) => {
                  setBusy(false);
                  if (!res.ok) {
                    const { toast } = await import("sonner");
                    toast.error(res.error);
                    return;
                  }
                  await useLife.getState().refresh();
                });
              }}
            >
              <Sparkles className="size-4 text-accent" />
              {busy ? "Rewriting…" : "Rewrite with LifeOS"}
            </Button>
            <AudioPlayerControls
              text={ws.profile.briefingDay === today && ws.profile.briefingText ? ws.profile.briefingText : briefing}
              languageCode={ws.profile.aiVoiceLang || "en-IN"}
              speaker={ws.profile.aiVoiceSpeaker || "shubh"}
              label="Listen to briefing"
            />
          </div>
          </div>
          <div className="briefing-aside">
            <div className="briefing-orbit" aria-hidden="true"><span /><span /><span /><span /></div>
            <div className="briefing-aside-content">
              <p className="briefing-label"><Clock className="size-4" /> Today at a glance</p>
              <p className="mt-5 text-3xl font-semibold num">{eventsToday.length}</p>
              <p className="text-sm opacity-80">{eventsToday.length === 1 ? "appointment" : "appointments"}</p>
              <p className="mt-4 text-sm leading-relaxed opacity-85">{nextEvent ? `First up: ${nextEvent.title}` : "Your calendar is clear today."}</p>
              <Link to="/calendar" className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold">Open calendar <ArrowRight className="size-4" /></Link>
            </div>
          </div>
        </section>
      ) : null}

      {/* Vibrant Fundie Savings & Momentum Hero Strip */}
      <section className="stagger mt-6 grid gap-4 md:grid-cols-12" aria-label="Savings and momentum">
        <Link to="/money" className="fundie-hero-lime flex min-w-0 flex-col justify-between p-4 sm:p-5 md:col-span-7">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[0.14em] text-[#0c3b19]/85">
                <PiggyBank className="size-3.5" /> Total Savings
              </p>
              <p className="mt-1.5 font-display text-4xl font-bold leading-none num">
                {formatMoney(moneyBalances.savingsMinor, moneyCurrency, locale)}
              </p>
            </div>
            <span className="fundie-wobble grid size-12 shrink-0 place-items-center rounded-2xl border-2 border-[#c23b8f] bg-gradient-to-br from-[#ffaae1] to-[#ff66c0] text-[#45062c] shadow-[0_4px_0_#b22a7b]">
              <TrendingUp className="size-6 stroke-[2.6]" />
            </span>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2 text-xs font-extrabold">
            <span className="rounded-full bg-[#0d2b15]/15 px-3 py-1 text-[#092411]">
              Available: {formatMoney(moneyBalances.mainMinor, moneyCurrency, locale)}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-white/60 px-3 py-1 text-[#0c3316]">
              Open Savings Hub <ArrowRight className="size-3.5" />
            </span>
          </div>
        </Link>

        <Link to="/goals" className="fundie-hero-sun flex flex-col justify-between p-5 md:col-span-5">
          <div>
            <p className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-[#664100]/80">
              Goals & Streaks
            </p>
            <p className="mt-1.5 font-display text-3xl font-bold leading-tight text-[#3d2500] num">
              {ws.savingsGoals.length + activeGoals.length} Active
            </p>
          </div>
          <div className="mt-4 flex items-center justify-between text-xs font-extrabold text-[#472c00]">
            <span>{ws.tasks.filter((tk) => tk.status === "done").length} tasks crushed</span>
            <span className="inline-flex items-center gap-1 rounded-full bg-white/65 px-3 py-1">
              View Goals <ArrowRight className="size-3.5" />
            </span>
          </div>
        </Link>
      </section>

      <section className="home-snapshot stagger mt-7" aria-label="Workspace snapshot">
        {[
          { label: "Open tasks", value: openTasks.length, detail: "View tasks", icon: ListChecks, to: "/tasks" },
          { label: "Active goals", value: activeGoals.length, detail: "View goals", icon: Target, to: "/goals" },
          { label: "Documents", value: ws.documents.length, detail: "Open vault", icon: FileText, to: "/documents" },
        ].map(({ label, value, detail, icon: Icon, to }) => (
          <Link key={label} to={to as "/tasks" | "/goals" | "/documents"} className="snapshot-item">
            <span className="snapshot-icon"><Icon className="size-5" /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium text-muted">{label}</span>
              <span className="block text-3xl font-semibold leading-tight num">{value}</span>
              <span className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-accent">{detail} <ArrowRight className="size-3" /></span>
            </span>
          </Link>
        ))}
      </section>

      <div className="mt-9 flex items-center justify-between gap-3">
        <div><p className="home-eyebrow">Your workspace</p><h2 className="mt-1 font-display text-2xl">Daily overview</h2></div>
        <span className="hidden text-sm text-muted sm:inline">Your latest activity</span>
      </div>
      <div className="stagger mt-7 grid gap-4 lg:grid-cols-2">
        {shown.includes("schedule") ? (
          <Card className="card-interactive">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl">Today’s schedule</h2>
              <Link to="/calendar" className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline">Calendar <ArrowRight className="size-3" /></Link>
            </div>
            {eventsToday.length === 0 ? <p className="mt-4 text-sm text-muted">No appointments today.</p> : (
              <ul className="mt-4 space-y-2.5">
                {eventsToday.map((e) => (
                  <li key={e.id} className="flex items-baseline justify-between gap-3 border-t border-line/70 pt-2.5 text-sm">
                    <span className="flex flex-wrap items-center gap-2">
                      <span>{e.title}{e.mine ? "" : ` · ${e.ownerName}`}</span>
                      <Sample source={e.source} />
                    </span>
                    <span className="num text-xs text-muted">{formatWhen(e.startsAt, tz, locale, { hour: "numeric", minute: "2-digit" })}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        ) : null}
        {shown.includes("tasks") ? (
          <Card className="card-interactive">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl">Tasks due today</h2>
              <Link to="/tasks" className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline">All tasks <ArrowRight className="size-3" /></Link>
            </div>
            {tasksToday.length === 0 ? <p className="mt-4 text-sm text-muted">Nothing due today.</p> : (
              <ul className="mt-4 space-y-2.5">
                {tasksToday.map((t) => (
                  <li key={t.id} className="border-t border-line/70 pt-2.5 text-sm">{t.title}</li>
                ))}
              </ul>
            )}
          </Card>
        ) : null}
        {shown.includes("reminders") ? (
          <Card className="card-interactive">
            <h2 className="font-display text-2xl">Reminders</h2>
            {reminders.length === 0 ? <p className="mt-4 text-sm text-muted">No reminders waiting.</p> : (
              <ul className="mt-4 space-y-2.5">
                {reminders.slice(0, 5).map((r) => <li key={r.id} className="border-t border-line/70 pt-2.5 text-sm">{r.title}</li>)}
              </ul>
            )}
          </Card>
        ) : null}
        {shown.includes("bills") ? (
          <Card className="card-interactive">
            <h2 className="font-display text-2xl">Upcoming bills</h2>
            {billsSoon.length === 0 ? <p className="mt-4 text-sm text-muted">No bills due in the next week.</p> : (
              <ul className="mt-4 space-y-2.5">
                {billsSoon.map((b) => (
                  <li key={b.id} className="flex justify-between border-t border-line/70 pt-2.5 text-sm">
                    <span>{b.name}</span>
                    <span className="num text-muted">{formatMoney(b.amountMinor, b.currency, locale)} · {b.nextDue}</span>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-3 text-xs text-muted">Entered by you. Not a bank balance.</p>
          </Card>
        ) : null}
        {shown.includes("goals") ? (
          <Card className="card-interactive">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl">Goals</h2>
              <Link to="/goals" className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline">Goals <ArrowRight className="size-3" /></Link>
            </div>
            {ws.goals.filter((g) => g.status === "active").length === 0 ? <p className="mt-4 text-sm text-muted">No active goals.</p> : (
              <ul className="mt-4 space-y-3.5">
                {ws.goals.filter((g) => g.status === "active").slice(0, 4).map((g) => (
                  <li key={g.id}>
                    <div className="flex justify-between text-sm"><span className="font-medium">{g.title}</span><span className="num text-muted">{g.progress}%</span></div>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-line">
                      <div className="h-full rounded-full bg-accent transition-[width] duration-700 ease-out" style={{ width: `${g.progress}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        ) : null}
        {shown.includes("documents") ? (
          <Card className="card-interactive">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl">Recent documents</h2>
              <Link to="/documents" className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline">Vault <ArrowRight className="size-3" /></Link>
            </div>
            {ws.documents.length === 0 ? <p className="mt-4 text-sm text-muted">Your vault is empty.</p> : (
              <ul className="mt-4 space-y-2.5">
                {ws.documents.slice(0, 4).map((d) => <li key={d.id} className="border-t border-line/70 pt-2.5 text-sm">{d.filename}</li>)}
              </ul>
            )}
          </Card>
        ) : null}
      </div>

      <Modal open={arrange} onClose={() => setArrange(false)} title="Customize dashboard">
        <div className="space-y-1.5">
          {WIDGETS.map((w) => (
            <label key={w.id} className="flex h-11 cursor-pointer items-center gap-3 rounded-xl px-2 text-sm transition-colors hover:bg-paper">
              <input
                type="checkbox"
                className="size-4 accent-[var(--accent)]"
                checked={widgets.includes(w.id)}
                onChange={(e) => setLocal(e.target.checked ? [...widgets, w.id] : widgets.filter((id) => id !== w.id))}
              />
              {w.label}
            </label>
          ))}
        </div>
        <Button className="mt-4 w-full" intent="primary" onClick={() => void commit(() => setWidgets({ data: { widgets } }), "Dashboard updated").then((ok) => ok && setArrange(false))}>
          Save layout
        </Button>
      </Modal>
    </div>
  );
}

function shiftish(day: string, days: number) {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
