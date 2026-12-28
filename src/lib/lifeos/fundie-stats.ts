import type { Habit, SavingsGoal, Txn } from "@/lib/lifeos/types";

export type SpendBucketId = "essentials" | "lifestyle" | "impulse";

export type SpendBucket = {
  id: SpendBucketId;
  label: string;
  amountMinor: number;
  pct: number;
};

export type SpendiesBreakdown = {
  totalMinor: number;
  todayMinor: number;
  buckets: SpendBucket[];
};

const ESSENTIALS_RE =
  /rent|bill|utilit|electric|water|gas|internet|wifi|broadband|mobile|phone|recharge|grocer|supermarket|kirana|food|veg|milk|fuel|petrol|diesel|transport|commute|bus|metro|train|health|medical|pharmacy|doctor|hospital|insur|edu|school|tuition|fee|emi|loan|tax|home|household/i;

const LIFESTYLE_RE =
  /dining|restaurant|cafe|coffee|tea|snack|bakery|travel|trip|flight|hotel|cab|uber|ola|fitness|gym|sport|entertain|movie|cinema|concert|music|stream|netflix|spotify|subscri|cloth|apparel|fashion|salon|spa|gift|hobby/i;

export function classifySpendBucket(category: string, note = "", merchant = ""): SpendBucketId {
  const hay = `${category} ${note} ${merchant}`;
  if (LIFESTYLE_RE.test(hay) && !/grocer|kirana|milk|veg|rent|bill|electric|water|medical|pharmacy/i.test(hay)) {
    return "lifestyle";
  }
  if (ESSENTIALS_RE.test(hay)) return "essentials";
  return "impulse";
}

/**
 * Deterministic Spendies bubble breakdown computed strictly from real expense transactions.
 */
export function computeSpendiesBreakdown(
  transactions: readonly Txn[],
  month: string,
  today: string,
): SpendiesBreakdown {
  let essentials = 0;
  let lifestyle = 0;
  let impulse = 0;
  let todayMinor = 0;

  for (const t of transactions) {
    if (t.status === "cancelled") continue;
    if (t.kind !== "expense") continue;
    if (t.occurredOn === today) todayMinor += Math.max(0, t.amountMinor);
    if (month && !(t.cycleId === month || t.occurredOn.startsWith(month))) continue;

    const amt = Math.max(0, t.amountMinor);
    const bucket = classifySpendBucket(t.category, t.note, t.merchant);
    if (bucket === "essentials") essentials += amt;
    else if (bucket === "lifestyle") lifestyle += amt;
    else impulse += amt;
  }

  const totalMinor = essentials + lifestyle + impulse;
  if (totalMinor === 0) {
    return {
      totalMinor: 0,
      todayMinor,
      buckets: [
        { id: "essentials", label: "Essentials", amountMinor: 0, pct: 0 },
        { id: "lifestyle", label: "Lifestyle", amountMinor: 0, pct: 0 },
        { id: "impulse", label: "Impulse", amountMinor: 0, pct: 0 },
      ],
    };
  }

  const rawEss = Math.round((essentials / totalMinor) * 100);
  const rawLife = Math.round((lifestyle / totalMinor) * 100);
  let rawImp = 100 - rawEss - rawLife;

  // Keep percentages non-negative and summing to 100
  let essPct = rawEss;
  let lifePct = rawLife;
  if (rawImp < 0) {
    if (essPct >= lifePct) essPct += rawImp;
    else lifePct += rawImp;
    rawImp = 0;
  }

  return {
    totalMinor,
    todayMinor,
    buckets: [
      { id: "essentials", label: "Essentials", amountMinor: essentials, pct: essPct },
      { id: "lifestyle", label: "Lifestyle", amountMinor: lifestyle, pct: lifePct },
      { id: "impulse", label: "Impulse", amountMinor: impulse, pct: rawImp },
    ],
  };
}

export type GoalRingStats = {
  totalSavedMinor: number;
  totalTargetMinor: number;
  pct: number;
  completedCount: number;
  activeCount: number;
};

export function computeGoalRingStats(goals: readonly SavingsGoal[]): GoalRingStats {
  let totalSavedMinor = 0;
  let totalTargetMinor = 0;
  let completedCount = 0;
  let activeCount = 0;

  for (const g of goals) {
    if (g.status === "completed") completedCount += 1;
    else if (g.status === "active") activeCount += 1;
    totalSavedMinor += Math.max(0, g.currentAmountMinor);
    totalTargetMinor += Math.max(0, g.targetAmountMinor);
  }

  const pct =
    totalTargetMinor > 0 ? Math.min(100, Math.round((totalSavedMinor / totalTargetMinor) * 100)) : 0;

  return { totalSavedMinor, totalTargetMinor, pct, completedCount, activeCount };
}

export type StreakDay = {
  day: string;
  label: string;
  active: boolean;
  isToday: boolean;
};

export type StreakStats = {
  days: StreakDay[];
  currentStreak: number;
  activeToday: boolean;
};

const SHORT_DAYS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"] as const;

function shiftIsoDate(isoDay: string, delta: number): string {
  const [y, m, d] = isoDay.split("-").map(Number);
  const dt = new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1));
  dt.setUTCDate(dt.getUTCDate() + delta);
  return dt.toISOString().slice(0, 10);
}

export function computeRecentStreak(
  habits: readonly Habit[],
  transactions: readonly Txn[],
  today: string,
  windowDays = 5,
): StreakStats {
  const activeDates = new Set<string>();
  for (const h of habits) {
    for (const d of h.logs) {
      if (d) activeDates.add(d.slice(0, 10));
    }
  }
  for (const t of transactions) {
    if (t.status !== "cancelled" && t.occurredOn) {
      activeDates.add(t.occurredOn.slice(0, 10));
    }
  }

  const days: StreakDay[] = [];
  for (let i = windowDays - 1; i >= 0; i -= 1) {
    const day = shiftIsoDate(today, -i);
    const [y, m, d] = day.split("-").map(Number);
    const dow = new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1)).getUTCDay();
    days.push({
      day,
      label: SHORT_DAYS[dow] ?? "DAY",
      active: activeDates.has(day),
      isToday: day === today,
    });
  }

  let currentStreak = 0;
  let cursor = activeDates.has(today) ? today : shiftIsoDate(today, -1);
  while (activeDates.has(cursor) && currentStreak < 365) {
    currentStreak += 1;
    cursor = shiftIsoDate(cursor, -1);
  }

  return {
    days,
    currentStreak,
    activeToday: activeDates.has(today),
  };
}

export type LevelStats = {
  level: number;
  title: string;
  xp: number;
  nextLevelXp: number;
  progressPct: number;
  xpIntoLevel: number;
  xpNeededForLevel: number;
};

const LEVEL_TITLES = [
  "SAVING ROOKIE",
  "COIN KEEPER",
  "SMART PLANNER",
  "BUDGET PRO",
  "STREAK HERO",
  "SAVINGS NINJA",
  "WEALTH WIZARD",
] as const;

export function computeSavingsLevel(input: {
  transactionCount: number;
  unlockedBadges: number;
  completedGoals: number;
  currentStreak: number;
  savingsRatePct: number | null;
}): LevelStats {
  const rateBonus = input.savingsRatePct && input.savingsRatePct > 0 ? Math.min(200, Math.round(input.savingsRatePct * 5)) : 0;
  const xp =
    Math.max(0, input.transactionCount) * 20 +
    Math.max(0, input.unlockedBadges) * 100 +
    Math.max(0, input.completedGoals) * 150 +
    Math.max(0, input.currentStreak) * 35 +
    rateBonus;

  const step = 300;
  const level = Math.floor(xp / step) + 1;
  const xpIntoLevel = xp % step;
  const nextLevelXp = level * step;
  const progressPct = Math.min(100, Math.round((xpIntoLevel / step) * 100));
  const title = LEVEL_TITLES[Math.min(LEVEL_TITLES.length - 1, level - 1)] ?? "WEALTH WIZARD";

  return {
    level,
    title,
    xp,
    nextLevelXp,
    progressPct,
    xpIntoLevel,
    xpNeededForLevel: step,
  };
}
