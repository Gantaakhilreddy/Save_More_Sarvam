import {
  Flame,
  Gift,
  Lock,
  Plus,
  Rocket,
  ShieldCheck,
  Sparkles,
  Star,
  Target,
  TrendingUp,
  Trophy,
  Wallet,
  X,
  Zap,
} from "lucide-react";
import { useMemo, useState } from "react";
import { computeFinancialHealthAndBadges } from "@/lib/lifeos/emi-planner";
import {
  computeGoalRingStats,
  computeRecentStreak,
  computeSavingsLevel,
  computeSpendiesBreakdown,
} from "@/lib/lifeos/fundie-stats";
import { formatMoney } from "@/lib/lifeos/logic";
import type { FinancialSummary } from "@/lib/lifeos/finance";
import type { Habit, SavingsGoal, Txn } from "@/lib/lifeos/types";
import { cn } from "@/lib/utils";

type Props = {
  savingsBalanceMinor: number;
  investmentsBalanceMinor: number;
  summary: FinancialSummary;
  transactions: readonly Txn[];
  goals: readonly SavingsGoal[];
  habits: readonly Habit[];
  overdueBillsCount: number;
  month: string;
  today: string;
  currency: string;
  locale?: string;
  onJumpToGoal?: () => void;
  onJumpToSpend?: () => void;
  onJumpToEmi?: () => void;
};

const SHIELD_THEMES = [
  "bg-gradient-to-b from-[#6ef57d] to-[#2fd66c] text-[#0c2d15] shadow-[0_5px_0_#1e9c4a]",
  "bg-gradient-to-b from-[#74d7ff] to-[#3aaaff] text-[#082f52] shadow-[0_5px_0_#2478bf]",
  "bg-gradient-to-b from-[#ff98d8] to-[#f25ab3] text-[#45092b] shadow-[0_5px_0_#ba3182]",
  "bg-gradient-to-b from-[#ffea77] to-[#ffc232] text-[#452c00] shadow-[0_5px_0_#c4860a]",
  "bg-gradient-to-b from-[#c299ff] to-[#915ef7] text-white shadow-[0_5px_0_#6334c2]",
  "bg-gradient-to-b from-[#ff9a7e] to-[#ff6b57] text-white shadow-[0_5px_0_#c44130]",
] as const;

/** Segmented Radial Tick Ring inspired directly by the Fundie Goals Tracker card */
function SegmentedTickRing({ pct, size = 128 }: { pct: number; size?: number }) {
  const ticks = 36;
  const clamped = Math.max(0, Math.min(100, pct));
  const filledCount = Math.round((clamped / 100) * ticks);
  const cx = size / 2;
  const cy = size / 2;
  const outerR = size * 0.46;
  const innerR = size * 0.35;

  return (
    <div className="relative grid place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        {Array.from({ length: ticks }).map((_, i) => {
          const angle = ((i / ticks) * 360 - 90) * (Math.PI / 180);
          const x1 = cx + innerR * Math.cos(angle);
          const y1 = cy + innerR * Math.sin(angle);
          const x2 = cx + outerR * Math.cos(angle);
          const y2 = cy + outerR * Math.sin(angle);
          const active = i < filledCount;
          return (
            <line
              key={i}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              strokeWidth={3.6}
              strokeLinecap="round"
              className={cn(
                "transition-all duration-500",
                active ? "stroke-[#34de70]" : "stroke-line",
              )}
              style={{ transitionDelay: active ? `${i * 12}ms` : "0ms" }}
            />
          );
        })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="font-display text-3xl font-bold leading-none num text-ink">{clamped}%</span>
        <span className="mt-1 text-[10px] font-bold uppercase tracking-wider text-muted">Done</span>
      </div>
    </div>
  );
}

export function FundieMoneyHub({
  savingsBalanceMinor,
  investmentsBalanceMinor,
  summary,
  transactions,
  goals,
  habits,
  overdueBillsCount,
  month,
  today,
  currency,
  locale = "en",
  onJumpToGoal,
  onJumpToSpend,
  onJumpToEmi,
}: Props) {
  const [dismissedWin, setDismissedWin] = useState(false);

  const fmt = (m: number) => formatMoney(m, currency, locale);

  const spendies = useMemo(
    () => computeSpendiesBreakdown(transactions, month, today),
    [transactions, month, today],
  );
  const goalStats = useMemo(() => computeGoalRingStats(goals), [goals]);
  const streak = useMemo(
    () => computeRecentStreak(habits, transactions, today, 5),
    [habits, transactions, today],
  );
  const health = useMemo(
    () =>
      computeFinancialHealthAndBadges({
        monthlyIncomeMinor: summary.incomeMinor,
        monthlyExpenseMinor: summary.expenseMinor,
        savingsBalanceMinor,
        investmentsBalanceMinor,
        savingsRatePct: summary.savingsRatePct,
        upcomingBillsMinor: summary.upcomingBillsMinor,
        totalGoals: goals.length,
        completedGoals: goalStats.completedCount,
        overdueBillsCount,
        transactionCount: transactions.length,
      }),
    [summary, savingsBalanceMinor, investmentsBalanceMinor, goals.length, goalStats.completedCount, overdueBillsCount, transactions.length],
  );

  const unlockedCount = health.badges.filter((b) => b.unlocked).length;
  const level = useMemo(
    () =>
      computeSavingsLevel({
        transactionCount: transactions.length,
        unlockedBadges: unlockedCount,
        completedGoals: goalStats.completedCount,
        currentStreak: streak.currentStreak,
        savingsRatePct: summary.savingsRatePct,
      }),
    [transactions.length, unlockedCount, goalStats.completedCount, streak.currentStreak, summary.savingsRatePct],
  );

  const ess = spendies.buckets[0] ?? { id: "essentials", label: "Essentials", amountMinor: 0, pct: 0 };
  const life = spendies.buckets[1] ?? { id: "lifestyle", label: "Lifestyle", amountMinor: 0, pct: 0 };
  const imp = spendies.buckets[2] ?? { id: "impulse", label: "Impulse", amountMinor: 0, pct: 0 };

  // Dynamic visual bubble diameters clamped nicely so zero/small values still look balanced
  const bubbleSize = (pct: number, min: number, max: number) =>
    Math.round(min + (Math.max(0, Math.min(100, pct)) / 100) * (max - min));

  const scrollToId = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const completedGoal = goals.find((g) => g.status === "completed");
  const dots = 10;
  const litDots = Math.round((level.progressPct / 100) * dots);

  return (
    <section aria-label="Playful Savings Hub" className="space-y-4">
      {/* Row 1: Total Savings Hero + Level XP Card */}
      <div className="stagger grid gap-4 lg:grid-cols-12">
        <div className="fundie-hero-lime flex min-h-[168px] flex-col justify-between p-6 lg:col-span-7">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-[0.14em] text-[#0c3b19]/85">
                <Sparkles className="size-3.5" /> Total Savings
              </p>
              <p className="mt-2 font-display text-4xl font-bold leading-none tracking-tight num sm:text-5xl">
                {fmt(savingsBalanceMinor)}
              </p>
            </div>
            <div className="fundie-wobble grid size-16 shrink-0 place-items-center rounded-2xl border-2 border-[#c23b8f] bg-gradient-to-br from-[#ffaae1] to-[#ff66c0] text-[#45062c] shadow-[0_5px_0_#b22a7b]">
              <TrendingUp className="size-9 stroke-[2.75]" />
            </div>
          </div>
          <div className="mt-5 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#0d2b15]/15 px-3.5 py-1.5 text-xs font-bold num text-[#092411]">
              <Zap className="size-3.5" />
              {fmt(spendies.todayMinor)} spent today
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/55 px-3 py-1.5 text-xs font-bold text-[#0c3316]">
              Health {health.healthScore}/100 · {health.grade}
            </span>
          </div>
        </div>

        <div className="fundie-hero-sun flex min-h-[168px] flex-col justify-between p-6 lg:col-span-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-[#664100]/80">
                Current Level · Lv {level.level}
              </p>
              <h2 className="mt-1 font-display text-3xl font-bold leading-tight tracking-tight text-[#3d2500]">
                {level.title}
              </h2>
            </div>
            <div className="fundie-sparkle grid size-14 shrink-0 place-items-center rounded-2xl border-2 border-[#c98a09] bg-white/60 text-[#c97e00] shadow-[0_4px_0_#b67700]">
              <Star className="size-8 fill-[#ffb800] stroke-[#9c6300] stroke-[2]" />
            </div>
          </div>

          <div className="mt-4">
            <div className="flex items-center gap-1.5" aria-label={`${level.progressPct}% to next level`}>
              {Array.from({ length: dots }).map((_, i) => (
                <span
                  key={i}
                  className={cn(
                    "h-3.5 flex-1 rounded-full border border-[#966100]/35 transition-all duration-300",
                    i < litDots ? "bg-[#ff7d1a] shadow-[0_0_8px_rgba(255,125,26,0.5)]" : "bg-white/45",
                  )}
                />
              ))}
            </div>
            <div className="mt-2 flex items-center justify-between text-[11px] font-extrabold uppercase tracking-wider text-[#5b3800]">
              <span>Next level progress</span>
              <span className="num">{level.xpIntoLevel} / {level.xpNeededForLevel} XP</span>
            </div>
          </div>
        </div>
      </div>

      {/* Row 2: 4 Vibrant Circular Quick Action Buttons */}
      <div className="fundie-card grid grid-cols-2 gap-4 px-4 py-5 sm:grid-cols-4">
        <button
          type="button"
          onClick={() => (onJumpToGoal ? onJumpToGoal() : scrollToId("money-savings-goals"))}
          className="fundie-action-btn"
        >
          <span className="fundie-action-circle bg-gradient-to-b from-[#9ee5ff] to-[#42bcff] text-[#063254]">
            <Target className="size-7 stroke-[2.4]" />
          </span>
          <span className="text-[11px] font-extrabold uppercase tracking-wider text-ink">Set a Goal</span>
        </button>

        <button
          type="button"
          onClick={() => (onJumpToSpend ? onJumpToSpend() : scrollToId("money-add-entry"))}
          className="fundie-action-btn"
        >
          <span className="fundie-action-circle bg-gradient-to-b from-[#ffeb80] to-[#ffbe2e] text-[#4a2e00]">
            <Wallet className="size-7 stroke-[2.4]" />
          </span>
          <span className="text-[11px] font-extrabold uppercase tracking-wider text-ink">Log a Spend</span>
        </button>

        <button
          type="button"
          onClick={() => scrollToId("fundie-rewards-row")}
          className="fundie-action-btn"
        >
          <span className="fundie-action-circle bg-gradient-to-b from-[#ccb0ff] to-[#9562f7] text-white">
            <Gift className="size-7 stroke-[2.4]" />
          </span>
          <span className="text-[11px] font-extrabold uppercase tracking-wider text-ink">Rewards</span>
        </button>

        <button
          type="button"
          onClick={() => (onJumpToEmi ? onJumpToEmi() : scrollToId("fundie-challenges-card"))}
          className="fundie-action-btn"
        >
          <span className="fundie-action-circle bg-gradient-to-b from-[#ffa6dc] to-[#f45cb6] text-[#4a0930]">
            <Zap className="size-7 stroke-[2.4]" />
          </span>
          <span className="text-[11px] font-extrabold uppercase tracking-wider text-ink">Challenges</span>
        </button>
      </div>

      {/* Row 3: Goals Tracker Radial Tick Ring + Spendies Overlapping Bubbles */}
      <div className="stagger grid gap-4 lg:grid-cols-12">
        <div className="fundie-card flex flex-col justify-between p-5 lg:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 font-display text-lg font-bold uppercase tracking-wide">
              Goals Tracker <Rocket className="size-4 text-[var(--pink-deep)]" />
            </h3>
            <span className="rounded-full bg-good-soft px-2.5 py-0.5 text-xs font-extrabold num text-good">
              {goalStats.activeCount} active
            </span>
          </div>

          <div className="my-4 flex items-center justify-center">
            <SegmentedTickRing pct={goalStats.pct} size={146} />
          </div>

          <div className="flex items-center justify-between border-t-2 border-line/70 pt-3 text-xs">
            <div>
              <p className="font-bold uppercase tracking-wider text-muted">Total Saved</p>
              <p className="mt-0.5 font-display text-lg font-bold num text-ink">
                {fmt(goalStats.totalSavedMinor)}
              </p>
            </div>
            <div className="text-right">
              <p className="font-bold uppercase tracking-wider text-muted">Target</p>
              <p className="mt-0.5 font-display text-base font-semibold num text-muted">
                {goalStats.totalTargetMinor > 0 ? fmt(goalStats.totalTargetMinor) : "Set a goal"}
              </p>
            </div>
          </div>
        </div>

        <div className="fundie-card flex flex-col justify-between p-5 lg:col-span-7">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-lg font-bold uppercase tracking-wide">Spendies</h3>
            <span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-bold text-accent">
              {month}
            </span>
          </div>

          <div className="relative mx-auto my-2 h-48 w-full max-w-[340px] overflow-hidden">
            {/* Essentials Bubble — Periwinkle Blue */}
            <div
              className="fundie-bubble bg-gradient-to-br from-[#89a0ff] to-[#566df5]"
              style={{
                width: bubbleSize(ess.pct, 92, 134),
                height: bubbleSize(ess.pct, 92, 134),
                left: "34%",
                top: "4%",
                animationDelay: "0s",
              }}
              title={`Essentials: ${fmt(ess.amountMinor)}`}
            >
              <span className="text-2xl font-bold leading-none num">{ess.pct}%</span>
              <span className="mt-0.5 text-[10px] font-bold uppercase tracking-wide opacity-90">Essentials</span>
            </div>

            {/* Lifestyle Bubble — Cyan / Sky */}
            <div
              className="fundie-bubble bg-gradient-to-br from-[#72e4ff] to-[#23aae6]"
              style={{
                width: bubbleSize(life.pct, 76, 114),
                height: bubbleSize(life.pct, 76, 114),
                left: "52%",
                top: "44%",
                animationDelay: "-1.4s",
              }}
              title={`Lifestyle: ${fmt(life.amountMinor)}`}
            >
              <span className="text-xl font-bold leading-none num">{life.pct}%</span>
              <span className="mt-0.5 text-[9px] font-bold uppercase tracking-wide opacity-90">Lifestyle</span>
            </div>

            {/* Impulse Bubble — Bubblegum Pink */}
            <div
              className="fundie-bubble bg-gradient-to-br from-[#ffa0dc] to-[#ee4daa]"
              style={{
                width: bubbleSize(imp.pct, 68, 102),
                height: bubbleSize(imp.pct, 68, 102),
                left: "12%",
                top: "44%",
                animationDelay: "-2.7s",
              }}
              title={`Impulse / Other: ${fmt(imp.amountMinor)}`}
            >
              <span className="text-lg font-bold leading-none num">{imp.pct}%</span>
              <span className="mt-0.5 text-[9px] font-bold uppercase tracking-wide opacity-90">Impulse</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t-2 border-line/70 pt-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-muted">Total Spendings</p>
              <p className="font-display text-xl font-bold num text-ink">{fmt(spendies.totalMinor)}</p>
            </div>
            <div className="flex flex-wrap gap-1.5 text-[11px] font-bold">
              <span className="rounded-full bg-[#566df5]/15 px-2.5 py-1 text-[#4358d9] dark:text-[#98aaff]">
                Essentials {fmt(ess.amountMinor)}
              </span>
              <span className="rounded-full bg-[#23aae6]/15 px-2.5 py-1 text-[#1274a8] dark:text-[#7adfff]">
                Lifestyle {fmt(life.amountMinor)}
              </span>
              <span className="rounded-full bg-[#ee4daa]/15 px-2.5 py-1 text-[#c2267d] dark:text-[#ff9ed6]">
                Impulse {fmt(imp.amountMinor)}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Row 4: Achievement Badge Shields */}
      <div id="fundie-rewards-row" className="fundie-card scroll-mt-24 p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-2 font-display text-lg font-bold uppercase tracking-wide">
              <ShieldCheck className="size-5 text-good" /> Rewards & Unlocked Badges
            </h3>
            <p className="text-xs font-medium text-muted">
              {unlockedCount} of {health.badges.length} shields unlocked from real activity.
            </p>
          </div>
          <span className="rounded-full bg-[var(--sun)] px-3 py-1 text-xs font-extrabold text-[#452c00] shadow-[0_2px_0_#c4860a]">
            LV {level.level} · {level.xp} XP
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {health.badges.map((badge, idx) => {
            const theme = SHIELD_THEMES[idx % SHIELD_THEMES.length]!;
            return (
              <div
                key={badge.id}
                className={cn(
                  "fundie-badge-shield flex flex-col items-center justify-between",
                  badge.unlocked
                    ? `${theme} fundie-pop-bounce`
                    : "border-dashed border-line bg-paper/75 text-muted opacity-75",
                )}
              >
                <div
                  className={cn(
                    "grid size-10 place-items-center rounded-full",
                    badge.unlocked ? "bg-white/30" : "bg-ink/8",
                  )}
                >
                  {badge.unlocked ? <Trophy className="size-5" /> : <Lock className="size-4" />}
                </div>
                <p className="mt-2 font-display text-xs font-bold leading-tight uppercase">
                  {badge.title}
                </p>
                <span
                  className={cn(
                    "mt-2 rounded-full px-2 py-0.5 text-[10px] font-extrabold num",
                    badge.unlocked ? "bg-black/15" : "bg-ink/8 text-muted",
                  )}
                >
                  {badge.metric}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Row 5: 5-Day Streak Flame Bar + Challenges Banner */}
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="fundie-card flex flex-col justify-between p-5 lg:col-span-6">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 font-display text-lg font-bold uppercase tracking-wide">
              <Flame className="size-5 fill-[#ff6a26] text-[#e14900]" />
              {streak.currentStreak} Day Streak
            </h3>
            <button
              type="button"
              onClick={() => (onJumpToSpend ? onJumpToSpend() : scrollToId("money-add-entry"))}
              className="rounded-full bg-[var(--lime)] px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-[#0e3217] shadow-[0_2px_0_#1e9c4a] transition-transform hover:scale-105 active:translate-y-[1px]"
            >
              {streak.activeToday ? "Active Today" : "Log Today"}
            </button>
          </div>

          <div className="my-5 flex items-center justify-between gap-2">
            {streak.days.map((d) => (
              <div key={d.day} className="flex flex-1 flex-col items-center gap-2">
                <div
                  className={cn(
                    "grid size-12 place-items-center rounded-full border-2 transition-transform duration-300",
                    d.active
                      ? "scale-105 border-[#ff8938] bg-gradient-to-b from-[#ffe269] to-[#ff6b2b] text-[#4f1700] shadow-[0_4px_0_#bf3e00]"
                      : d.isToday
                        ? "border-dashed border-accent bg-accent-soft text-accent"
                        : "border-line bg-paper text-muted",
                  )}
                >
                  <Flame className={cn("size-6", d.active && "fill-[#fff6c2] text-[#a32e00]")} />
                </div>
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-muted">
                  {d.label}
                </span>
              </div>
            ))}
          </div>

          <p className="text-center text-xs font-semibold text-muted">
            {streak.currentStreak >= 5
              ? "On fire! Keep logging spends or habits daily to protect your streak."
              : "Log a spend or habit daily to light up all 5 flames."}
          </p>
        </div>

        <div id="fundie-challenges-card" className="fundie-hero-peri flex scroll-mt-24 flex-col justify-between p-5 lg:col-span-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-white/80">
                Active Challenge
              </p>
              <h3 className="mt-1 font-display text-3xl font-bold tracking-tight">
                CHALLENGES
              </h3>
            </div>
            <div className="fundie-wobble grid size-14 shrink-0 place-items-center rounded-2xl border-2 border-white/40 bg-white/20 backdrop-blur-sm">
              <Trophy className="size-8 text-[#ffe269]" />
            </div>
          </div>

          <p className="mt-3 text-sm font-medium text-white/90">
            Save 20% of your income this month ({summary.savingsRatePct ?? 0}% right now) or stress-test a loan with the Smart EMI Planner.
          </p>

          <div className="mt-5 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => (onJumpToGoal ? onJumpToGoal() : scrollToId("money-savings-goals"))}
              className="rounded-full border-2 border-[#25b559] bg-[var(--lime)] px-4 py-2 text-xs font-extrabold uppercase tracking-wider text-[#0e3217] shadow-[0_3px_0_#1c8f43] transition-transform hover:scale-105 active:translate-y-[1px]"
            >
              <Plus className="mr-1 inline size-3.5" /> Add Goal
            </button>
            <button
              type="button"
              onClick={() => (onJumpToEmi ? onJumpToEmi() : scrollToId("smart-emi-planner"))}
              className="rounded-full border-2 border-white/40 bg-white/18 px-4 py-2 text-xs font-extrabold uppercase tracking-wider text-white backdrop-blur-sm transition-colors hover:bg-white/28"
            >
              Open EMI Planner
            </button>
          </div>
        </div>
      </div>

      {/* Celebration Popup Banner — shown when a real Savings Goal is completed! */}
      {completedGoal && !dismissedWin ? (
        <div className="fundie-hero-lime fundie-pop-bounce relative p-6">
          <span className="fundie-confetti-dot left-8 top-4 bg-[#ffe269]" style={{ animationDelay: "0s" }} />
          <span className="fundie-confetti-dot right-20 top-6 bg-[#ff88d1]" style={{ animationDelay: "0.4s" }} />
          <span className="fundie-confetti-dot bottom-5 left-1/3 bg-[#72d5ff]" style={{ animationDelay: "0.8s" }} />
          <button
            type="button"
            onClick={() => setDismissedWin(true)}
            aria-label="Dismiss celebration"
            className="absolute right-4 top-4 grid size-8 place-items-center rounded-full bg-black/10 text-[#0d2b15] transition-colors hover:bg-black/20"
          >
            <X className="size-4" />
          </button>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="fundie-wobble grid size-14 shrink-0 place-items-center rounded-2xl border-2 border-white/70 bg-white/60 text-[#0d2b15]">
                <Trophy className="size-8 text-[#0a9c46]" />
              </div>
              <div>
                <h3 className="font-display text-3xl font-bold tracking-tight">YOU DID IT!</h3>
                <p className="text-sm font-bold text-[#0e361a]">
                  Goal completed: {completedGoal.name} ({fmt(completedGoal.currentAmountMinor)})
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => (onJumpToGoal ? onJumpToGoal() : scrollToId("money-savings-goals"))}
              className="rounded-full border-2 border-[#0d2b15]/15 bg-white px-5 py-2.5 text-xs font-extrabold uppercase tracking-wider text-[#0d2b15] shadow-[0_3px_0_rgba(13,43,21,0.18)] transition-transform hover:scale-105"
            >
              Set Another Goal
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
