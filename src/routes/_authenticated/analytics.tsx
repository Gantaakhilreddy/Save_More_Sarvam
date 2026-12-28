import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, BarChart3, CheckCircle2, Flame, Target, Wallet } from "lucide-react";
import { useMemo } from "react";
import { SectionIntro } from "@/components/life/section-intro";
import { Badge, Card } from "@/components/life/ui";
import { useI18n } from "@/components/life/i18n-provider";
import { buildProactiveInsights, computePersonalAnalytics } from "@/lib/lifeos/analytics";
import { computeFinancialSummary } from "@/lib/lifeos/finance";
import { formatMoney, monthKey, todayKey } from "@/lib/lifeos/logic";
import { useLife } from "@/lib/lifeos/store";

export const Route = createFileRoute("/_authenticated/analytics")({ component: AnalyticsPage });

function AnalyticsPage() {
  const ws = useLife((s) => s.ws);
  const { t } = useI18n();
  const data = useMemo(() => {
    if (!ws) return null;
    const tz = ws.profile.timezone;
    const today = todayKey(tz);
    const month = monthKey(tz);
    const finance = computeFinancialSummary({
      transactions: ws.transactions,
      budgets: ws.budgets,
      bills: ws.bills,
      currency: ws.profile.currency,
      month,
      today,
    });
    const analytics = computePersonalAnalytics({
      tasks: ws.tasks,
      habits: ws.habits,
      goals: ws.goals,
      trips: ws.trips,
      documents: ws.documents,
      today,
      timezone: tz,
    });
    const insights = buildProactiveInsights({
      tasks: ws.tasks,
      bills: ws.bills,
      goals: ws.goals,
      habits: ws.habits,
      documents: ws.documents,
      trips: ws.trips,
      pendingDraftCount: ws.emailDrafts.filter((d) => d.status === "draft").length,
      finance,
      today,
      timezone: tz,
    });
    return { finance, analytics, insights };
  }, [ws]);

  if (!ws || !data) return null;
  const { finance, analytics, insights } = data;

  return (
    <div>
      <SectionIntro
        icon={BarChart3}
        badge="Life Insights"
        title={t("analytics.title")}
        description="See a clear snapshot of your task completion, habit consistency, goal progress, and spending trends — calculated strictly from your real data."
        tone="sky"
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <p className="flex items-center gap-1.5 text-xs text-muted"><CheckCircle2 className="size-3.5 text-good" />Task completion</p>
          <p className="num mt-2 font-display text-3xl">{analytics.taskCompletionRatePct}%</p>
          <p className="mt-1 text-xs text-muted">{analytics.taskCompleted} / {analytics.taskTotal} completed</p>
        </Card>
        <Card>
          <p className="flex items-center gap-1.5 text-xs text-muted"><Flame className="size-3.5 text-warn" />Habit consistency (7d)</p>
          <p className="num mt-2 font-display text-3xl">{analytics.habitConsistency7dPct}%</p>
          <p className="mt-1 text-xs text-muted">{analytics.habitCount} active habit(s)</p>
        </Card>
        <Card>
          <p className="flex items-center gap-1.5 text-xs text-muted"><Target className="size-3.5 text-accent" />Average goal progress</p>
          <p className="num mt-2 font-display text-3xl">{analytics.avgGoalProgressPct}%</p>
          <p className="mt-1 text-xs text-muted">{analytics.goalCount} active goal(s)</p>
        </Card>
        <Card>
          <p className="flex items-center gap-1.5 text-xs text-muted"><Wallet className="size-3.5 text-good" />Savings rate ({finance.month})</p>
          <p className="num mt-2 font-display text-3xl">{finance.savingsRatePct === null ? "—" : `${finance.savingsRatePct}%`}</p>
          <p className="mt-1 text-xs text-muted">Safe-to-spend: {formatMoney(finance.safeToSpendMinor, finance.currency, ws.profile.locale)}</p>
        </Card>
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <Card>
          <div className="flex items-center justify-between">
            <h2 className="font-display text-2xl">Proactive Insights</h2>
            <Badge tone="accent">{insights.length}</Badge>
          </div>
          {insights.length === 0 ? (
            <p className="mt-4 text-sm text-muted">Everything looks balanced right now.</p>
          ) : (
            <ul className="mt-4 space-y-2.5">
              {insights.map((ins) => (
                <li key={ins.id} className="rounded-xl border border-line bg-paper/70 p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <Badge tone={ins.tone} className="capitalize">{ins.category}</Badge>
                      <p className="mt-1.5 text-sm font-medium">{ins.title}</p>
                      <p className="mt-0.5 text-xs text-muted">{ins.detail}</p>
                    </div>
                    <Link to={ins.href} className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-accent hover:underline">
                      Open <ArrowRight className="size-3" />
                    </Link>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <div className="flex items-center justify-between">
            <h2 className="font-display text-2xl">Time Allocation by Category</h2>
            <BarChart3 className="size-4 text-muted" />
          </div>
          <p className="mt-1 text-xs text-muted">
            Estimated open load: <span className="num font-medium text-ink">{Math.round((analytics.estimatedMinutesOpen / 60) * 10) / 10} hrs</span> · {analytics.overdueTasks} overdue · {analytics.dueTodayTasks} due today
          </p>
          {analytics.timeByCategory.length === 0 ? (
            <p className="mt-4 text-sm text-muted">No tasks recorded yet.</p>
          ) : (
            <ul className="mt-4 space-y-3">
              {analytics.timeByCategory.map((row) => {
                const maxMin = Math.max(1, analytics.timeByCategory[0].minutes);
                return (
                  <li key={row.category}>
                    <div className="flex justify-between text-xs">
                      <span className="font-medium">{row.category}</span>
                      <span className="num text-muted">{row.count} task(s) · {Math.round(row.minutes)} min</span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-line">
                      <div className="h-full rounded-full bg-accent" style={{ width: `${Math.round((row.minutes / maxMin) * 100)}%` }} />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
