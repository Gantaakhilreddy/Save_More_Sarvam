/**
 * Unified Personal Analytics & Proactive Explainable Insights Engine.
 * Strictly grounded in actual user records — zero fabricated stats or LLM math.
 */
import type { FinancialSummary } from "./finance";
import { dayKeyOf, shiftDay } from "./logic.ts";
import type { Bill, DocItem, Goal, Habit, Task, Trip } from "./types";

export type ProactiveInsight = {
  id: string;
  tone: "accent" | "warn" | "danger" | "good";
  category: "tasks" | "bills" | "budget" | "goals" | "habits" | "documents" | "travel" | "email";
  title: string;
  detail: string;
  href: "/tasks" | "/money" | "/goals" | "/documents" | "/travel" | "/calendar" | "/automations";
};

export type PersonalAnalytics = {
  taskTotal: number;
  taskCompleted: number;
  taskCompletionRatePct: number;
  overdueTasks: number;
  dueTodayTasks: number;
  habitCount: number;
  habitConsistency7dPct: number;
  goalCount: number;
  avgGoalProgressPct: number;
  activeTrips: number;
  expiringDocs30d: number;
  estimatedMinutesOpen: number;
  timeByCategory: { category: string; count: number; minutes: number }[];
};

export function computePersonalAnalytics(input: {
  tasks: Task[];
  habits: Habit[];
  goals: Goal[];
  trips: Trip[];
  documents: DocItem[];
  today: string;
  timezone: string;
}): PersonalAnalytics {
  const { tasks, habits, goals, trips, documents, today, timezone } = input;
  const mine = tasks.filter((t) => t.mine);
  const taskTotal = mine.length;
  const taskCompleted = mine.filter((t) => t.status === "done").length;
  const taskCompletionRatePct = taskTotal > 0 ? Math.round((taskCompleted / taskTotal) * 100) : 0;

  let overdueTasks = 0;
  let dueTodayTasks = 0;
  let estimatedMinutesOpen = 0;
  const catMap = new Map<string, { count: number; minutes: number }>();

  for (const t of mine) {
    const dueDay = t.dueAt ? dayKeyOf(t.dueAt, timezone) : null;
    if (t.status !== "done") {
      if (dueDay && dueDay < today) overdueTasks += 1;
      if (dueDay && dueDay === today) dueTodayTasks += 1;
      estimatedMinutesOpen += t.estimatedMinutes ?? 30;
    }
    const key = t.category.trim() || "General";
    const cur = catMap.get(key) ?? { count: 0, minutes: 0 };
    cur.count += 1;
    cur.minutes += t.estimatedMinutes ?? 30;
    catMap.set(key, cur);
  }

  // 7-day habit consistency
  const last7 = Array.from({ length: 7 }, (_, i) => shiftDay(today, -i));
  const habitCount = habits.length;
  let habitHits = 0;
  for (const h of habits) {
    const set = new Set(h.logs);
    for (const d of last7) if (set.has(d)) habitHits += 1;
  }
  const habitConsistency7dPct = habitCount > 0 ? Math.round((habitHits / (habitCount * 7)) * 100) : 0;

  const activeGoals = goals.filter((g) => g.status === "active");
  const avgGoalProgressPct =
    activeGoals.length > 0
      ? Math.round(activeGoals.reduce((sum, g) => sum + g.progress, 0) / activeGoals.length)
      : 0;

  const in30 = shiftDay(today, 30);
  const expiringDocs30d = documents.filter((d) => d.expiresOn && d.expiresOn >= today && d.expiresOn <= in30).length;
  const activeTrips = trips.filter((t) => t.status !== "done").length;

  const timeByCategory = [...catMap.entries()]
    .map(([category, v]) => ({ category, ...v }))
    .sort((a, b) => b.minutes - a.minutes)
    .slice(0, 8);

  return {
    taskTotal,
    taskCompleted,
    taskCompletionRatePct,
    overdueTasks,
    dueTodayTasks,
    habitCount,
    habitConsistency7dPct,
    goalCount: activeGoals.length,
    avgGoalProgressPct,
    activeTrips,
    expiringDocs30d,
    estimatedMinutesOpen,
    timeByCategory,
  };
}

export function buildProactiveInsights(input: {
  tasks: Task[];
  bills: Bill[];
  goals: Goal[];
  habits: Habit[];
  documents: DocItem[];
  trips: Trip[];
  pendingDraftCount: number;
  finance: FinancialSummary;
  today: string;
  timezone: string;
}): ProactiveInsight[] {
  const { tasks, bills, goals, habits, documents, trips, pendingDraftCount, finance, today, timezone } = input;
  const out: ProactiveInsight[] = [];

  const overdue = tasks.filter((t) => t.mine && t.status !== "done" && t.dueAt && dayKeyOf(t.dueAt, timezone) < today);
  if (overdue.length > 0) {
    out.push({
      id: "overdue-tasks",
      tone: "danger",
      category: "tasks",
      title: `${overdue.length} overdue task${overdue.length === 1 ? "" : "s"}`,
      detail: `Starting with “${overdue[0].title}”. Reschedule or complete in Tasks or My Day.`,
      href: "/tasks",
    });
  }

  const weekOut = shiftDay(today, 5);
  const billsDue = bills.filter((b) => b.active && b.nextDue >= today && b.nextDue <= weekOut);
  if (billsDue.length > 0) {
    out.push({
      id: "bills-soon",
      tone: "warn",
      category: "bills",
      title: `${billsDue.length} bill${billsDue.length === 1 ? "" : "s"} due within 5 days`,
      detail: billsDue.map((b) => b.name).slice(0, 3).join(", "),
      href: "/money",
    });
  }

  const nearBudget = finance.categories.find((c) => c.utilizationPct !== null && c.utilizationPct >= 85);
  if (nearBudget) {
    out.push({
      id: "budget-threshold",
      tone: nearBudget.overspent ? "danger" : "warn",
      category: "budget",
      title: nearBudget.overspent
        ? `${nearBudget.category} budget exceeded (${nearBudget.utilizationPct}%)`
        : `${nearBudget.category} budget at ${nearBudget.utilizationPct}%`,
      detail: "Calculated from your recorded transactions this month.",
      href: "/money",
    });
  }

  const in14 = shiftDay(today, 14);
  const tripSoon = trips.find((t) => t.status !== "done" && t.startsOn && t.startsOn >= today && t.startsOn <= in14);
  if (tripSoon) {
    const unchecked = tripSoon.items.filter((i) => !i.done).length;
    out.push({
      id: "trip-prep",
      tone: "accent",
      category: "travel",
      title: `Trip “${tripSoon.title}” starts ${tripSoon.startsOn}`,
      detail: unchecked > 0 ? `${unchecked} checklist item(s) still open.` : "Checklist is ready.",
      href: "/travel",
    });
  }

  const in30 = shiftDay(today, 30);
  const expDoc = documents.find((d) => d.expiresOn && d.expiresOn >= today && d.expiresOn <= in30);
  if (expDoc) {
    out.push({
      id: "doc-expiry",
      tone: "warn",
      category: "documents",
      title: `Document expiring soon: ${expDoc.filename}`,
      detail: `Expires on ${expDoc.expiresOn}. Review or renew it.`,
      href: "/documents",
    });
  }

  const missedHabit = habits.find((h) => !h.logs.includes(today));
  if (missedHabit) {
    out.push({
      id: "habit-today",
      tone: "good",
      category: "habits",
      title: `Habit still open today: ${missedHabit.title}`,
      detail: "Check it off to keep your streak going.",
      href: "/goals",
    });
  }

  const behindGoal = goals.find((g) => g.status === "active" && g.deadline && g.deadline >= today && g.deadline <= in14 && g.progress < 70);
  if (behindGoal) {
    out.push({
      id: "goal-deadline",
      tone: "warn",
      category: "goals",
      title: `Goal approaching deadline: ${behindGoal.title}`,
      detail: `${behindGoal.progress}% complete · due ${behindGoal.deadline}.`,
      href: "/goals",
    });
  }

  if (pendingDraftCount > 0) {
    out.push({
      id: "pending-emails",
      tone: "accent",
      category: "email",
      title: `${pendingDraftCount} email draft${pendingDraftCount === 1 ? "" : "s"} waiting`,
      detail: "Review and open in Gmail or Outlook when ready.",
      href: "/automations",
    });
  }

  return out.slice(0, 6);
}
