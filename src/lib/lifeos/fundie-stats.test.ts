import assert from "node:assert/strict";
import test from "node:test";
import {
  classifySpendBucket,
  computeGoalRingStats,
  computeRecentStreak,
  computeSavingsLevel,
  computeSpendiesBreakdown,
} from "./fundie-stats.ts";
import type { Habit, SavingsGoal, Txn } from "./types.ts";

function makeTx(overrides: Partial<Txn>): Txn {
  return {
    id: 1,
    kind: "expense",
    amountMinor: 10000,
    currency: "INR",
    category: "Food",
    subcategory: "",
    paymentMethod: "",
    merchant: "",
    recurrence: "",
    note: "",
    occurredOn: "2026-12-28",
    source: "manual",
    account: "main",
    counterpartyAccount: "",
    direction: "debit",
    cycleId: "2026-12",
    reference: "",
    status: "completed",
    ...overrides,
  };
}

test("classifySpendBucket categorizes essentials, lifestyle, and impulse accurately", () => {
  assert.equal(classifySpendBucket("Rent"), "essentials");
  assert.equal(classifySpendBucket("Groceries"), "essentials");
  assert.equal(classifySpendBucket("Electricity"), "essentials");
  assert.equal(classifySpendBucket("Dining"), "lifestyle");
  assert.equal(classifySpendBucket("Travel"), "lifestyle");
  assert.equal(classifySpendBucket("Gadgets", "random flash sale"), "impulse");
});

test("computeSpendiesBreakdown sums real month expenses to 100% and handles empty", () => {
  const empty = computeSpendiesBreakdown([], "2026-12", "2026-12-28");
  assert.equal(empty.totalMinor, 0);
  assert.equal(empty.todayMinor, 0);

  const res = computeSpendiesBreakdown(
    [
      makeTx({ id: 1, category: "Rent", amountMinor: 57000, occurredOn: "2026-12-02" }),
      makeTx({ id: 2, category: "Dining", amountMinor: 28000, occurredOn: "2026-12-28" }),
      makeTx({ id: 3, category: "Shopping", amountMinor: 15000, occurredOn: "2026-12-28" }),
      makeTx({ id: 4, kind: "income", category: "Salary", amountMinor: 500000 }),
    ],
    "2026-12",
    "2026-12-28",
  );
  assert.equal(res.totalMinor, 100000);
  assert.equal(res.todayMinor, 43000);
  assert.equal(res.buckets.reduce((s, b) => s + b.pct, 0), 100);
  assert.equal(res.buckets[0]?.pct, 57);
  assert.equal(res.buckets[1]?.pct, 28);
  assert.equal(res.buckets[2]?.pct, 15);
});

test("computeGoalRingStats computes exact completion percentage", () => {
  const goals: SavingsGoal[] = [
    {
      id: 1,
      name: "Camera",
      category: "Tech",
      description: "",
      targetAmountMinor: 200000,
      currentAmountMinor: 100000,
      currency: "INR",
      targetDate: null,
      priority: "high",
      status: "active",
      allocationPct: 50,
      progressPct: 50,
      remainingMinor: 100000,
      contributions: [],
    },
    {
      id: 2,
      name: "Trip",
      category: "Travel",
      description: "",
      targetAmountMinor: 100000,
      currentAmountMinor: 100000,
      currency: "INR",
      targetDate: null,
      priority: "med",
      status: "completed",
      allocationPct: 50,
      progressPct: 100,
      remainingMinor: 0,
      contributions: [],
    },
  ];
  const stats = computeGoalRingStats(goals);
  assert.equal(stats.pct, 67);
  assert.equal(stats.completedCount, 1);
  assert.equal(stats.activeCount, 1);
});

test("computeRecentStreak counts consecutive days across habits and transactions", () => {
  const habits: Habit[] = [
    { id: 1, title: "Save daily", cadence: "daily", frequency: "daily", scheduledTime: "", source: "manual", logs: ["2026-12-26", "2026-12-27"] },
  ];
  const txns = [makeTx({ occurredOn: "2026-12-28" })];
  const s = computeRecentStreak(habits, txns, "2026-12-28", 5);
  assert.equal(s.days.length, 5);
  assert.equal(s.activeToday, true);
  assert.equal(s.currentStreak, 3);
});

test("computeSavingsLevel progresses cleanly with deterministic XP", () => {
  const rookie = computeSavingsLevel({ transactionCount: 2, unlockedBadges: 0, completedGoals: 0, currentStreak: 1, savingsRatePct: null });
  assert.equal(rookie.level, 1);
  assert.equal(rookie.title, "SAVING ROOKIE");

  const pro = computeSavingsLevel({ transactionCount: 15, unlockedBadges: 3, completedGoals: 1, currentStreak: 5, savingsRatePct: 25 });
  assert.ok(pro.level >= 3);
  assert.ok(pro.xp > rookie.xp);
});
