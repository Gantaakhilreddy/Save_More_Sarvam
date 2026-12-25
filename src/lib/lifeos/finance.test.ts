import assert from "node:assert/strict";
import test from "node:test";
import {
  buildTransactionsCsv,
  checkAffordability,
  clampPurchaseVerdict,
  computeAccountBalances,
  computeFinancialSummary,
  computeGoalAllocations,
  effectiveSalaryDate,
  evaluatePurchaseAffordability,
  lastDayOfMonth,
} from "./finance.ts";
import type { Txn } from "./types.ts";

function tx(partial: Partial<Txn> & Pick<Txn, "id" | "kind" | "amountMinor" | "category" | "occurredOn">): Txn {
  return {
    currency: "INR",
    subcategory: "",
    paymentMethod: "",
    merchant: "",
    recurrence: "",
    note: "",
    source: "user",
    account: "main",
    counterpartyAccount: "",
    direction: "",
    cycleId: partial.occurredOn.slice(0, 7),
    reference: "",
    status: "completed",
    ...partial,
  };
}

test("computes deterministic cashflow, refunds, savings rate, and safe-to-spend", () => {
  const summary = computeFinancialSummary({
    transactions: [
      tx({ id: 1, kind: "income", amountMinor: 10_000_000, currency: "INR", category: "Salary", note: "Salary", occurredOn: "2026-12-01" }),
      tx({ id: 2, kind: "expense", amountMinor: 2_000_000, currency: "INR", category: "Food", note: "Groceries", occurredOn: "2026-12-05" }),
      tx({ id: 3, kind: "refund", amountMinor: 500_000, currency: "INR", category: "Food", note: "Refund", occurredOn: "2026-12-06" }),
    ],
    budgets: [{ id: 1, category: "Food", amountMinor: 1_800_000, currency: "INR", month: "2026-12", warningPct: 70, criticalPct: 90 }],
    bills: [{ id: 1, name: "Rent", amountMinor: 3_000_000, currency: "INR", cadence: "monthly", nextDue: "2026-12-28", category: "Housing", active: true, source: "user", status: "upcoming", paymentAccount: "main", lastPaidOn: null, reminderDays: 3, notes: "" }],
    currency: "INR",
    month: "2026-12",
    today: "2026-12-10",
  });
  assert.equal(summary.incomeMinor, 10_000_000);
  assert.equal(summary.expenseMinor, 1_500_000);
  assert.equal(summary.safeToSpendMinor, 5_500_000);
  assert.equal(summary.savingsRatePct, 85);
});

test("reconciles exact ₹50,000 salary / ₹10,000 savings / ₹5,000 investment / ₹12,000 expense / ₹23,000 month-end example", () => {
  const transactions: Txn[] = [
    tx({ id: 1, kind: "income", amountMinor: 5_000_000, category: "Salary", note: "Salary", occurredOn: "2026-12-01", account: "main", reference: "salary" }),
    tx({ id: 2, kind: "transfer", amountMinor: 1_000_000, category: "Savings", note: "Monthly Savings", occurredOn: "2026-12-01", account: "savings", counterpartyAccount: "main", direction: "credit", reference: "monthly_savings" }),
    tx({ id: 3, kind: "transfer", amountMinor: 500_000, category: "Investments", note: "Monthly Investment", occurredOn: "2026-12-01", account: "investments", counterpartyAccount: "main", direction: "credit", reference: "monthly_investment" }),
    tx({ id: 4, kind: "expense", amountMinor: 1_200_000, category: "Living", note: "Other expenses", occurredOn: "2026-12-12", account: "main" }),
  ];

  // Before month-end sweep
  const before = computeFinancialSummary({
    transactions,
    budgets: [],
    bills: [],
    currency: "INR",
    month: "2026-12",
    today: "2026-12-20",
  });
  assert.equal(before.incomeMinor, 5_000_000);
  assert.equal(before.salaryIncomeMinor, 5_000_000);
  assert.equal(before.savingsAllocatedMinor, 1_000_000);
  assert.equal(before.investmentAllocatedMinor, 500_000);
  assert.equal(before.expenseMinor, 1_200_000);
  assert.equal(before.remainingBeforeMonthEndMinor, 2_300_000);
  assert.equal(before.eligibleMonthEndTransferMinor, 2_300_000);
  assert.equal(before.safeToSpendMinor, 2_300_000);

  // After month-end sweep
  const withSweep = [
    ...transactions,
    tx({ id: 5, kind: "transfer", amountMinor: 2_300_000, category: "Savings", note: "Month-End Savings Transfer", occurredOn: "2026-12-31", account: "savings", counterpartyAccount: "main", direction: "credit", reference: "month_end_savings" }),
  ];
  const after = computeFinancialSummary({
    transactions: withSweep,
    budgets: [],
    bills: [],
    currency: "INR",
    month: "2026-12",
    today: "2026-12-31",
  });
  assert.equal(after.incomeMinor, 5_000_000); // transfer NOT counted as income
  assert.equal(after.expenseMinor, 1_200_000); // transfer NOT counted as expense
  assert.equal(after.monthEndSavingsMinor, 2_300_000);
  assert.equal(after.totalSavingsAddedThisMonthMinor, 3_300_000); // ₹10,000 + ₹23,000 (investment excluded!)
  assert.equal(after.safeToSpendMinor, 0);

  const balances = computeAccountBalances(withSweep, "INR");
  assert.equal(balances.mainMinor, 0);
  assert.equal(balances.savingsMinor, 3_300_000);
  assert.equal(balances.investmentsMinor, 500_000);
});

test("clamps salary dates and respects last day of month including leap years", () => {
  assert.equal(lastDayOfMonth("2026-02"), "2026-02-28");
  assert.equal(lastDayOfMonth("2024-02"), "2024-02-29");
  assert.equal(effectiveSalaryDate("2026-02", 31), "2026-02-28");
  assert.equal(effectiveSalaryDate("2026-12", 5), "2026-12-05");
});

test("distributes savings across goals without double-counting", () => {
  const allocs = computeGoalAllocations(
    1_000_000,
    [
      { id: 1, status: "active", priority: "high", targetAmountMinor: 600_000, currentAmountMinor: 0, allocationPct: 60 },
      { id: 2, status: "active", priority: "med", targetAmountMinor: 800_000, currentAmountMinor: 0, allocationPct: 40 },
    ],
    "priority",
  );
  assert.deepEqual(allocs, [
    { goalId: 1, amountMinor: 600_000 },
    { goalId: 2, amountMinor: 400_000 },
  ]);
  assert.equal(allocs.reduce((s, a) => s + a.amountMinor, 0), 1_000_000);

  const pctAllocs = computeGoalAllocations(
    1_000_000,
    [
      { id: 1, status: "active", priority: "high", targetAmountMinor: 5_000_000, currentAmountMinor: 0, allocationPct: 70 },
      { id: 2, status: "active", priority: "med", targetAmountMinor: 5_000_000, currentAmountMinor: 0, allocationPct: 50 },
    ],
    "percent",
  );
  assert.ok(pctAllocs.reduce((s, a) => s + a.amountMinor, 0) <= 1_000_000);
});

test("checks purchase affordability and clamps AI verdict deterministically", () => {
  const summary = computeFinancialSummary({
    transactions: [
      tx({ id: 1, kind: "income", amountMinor: 5_000_000, category: "Salary", note: "Salary", occurredOn: "2026-12-01" }),
      tx({ id: 2, kind: "transfer", amountMinor: 1_000_000, category: "Savings", note: "Monthly Savings", occurredOn: "2026-12-01", account: "savings", counterpartyAccount: "main", reference: "monthly_savings" }),
      tx({ id: 3, kind: "transfer", amountMinor: 500_000, category: "Investments", note: "Monthly Investment", occurredOn: "2026-12-01", account: "investments", counterpartyAccount: "main", reference: "monthly_investment" }),
    ],
    budgets: [],
    bills: [],
    currency: "INR",
    month: "2026-12",
    today: "2026-12-10",
    emergencyReserveMinor: 500_000,
  });
  const balances = computeAccountBalances(
    [tx({ id: 1, kind: "income", amountMinor: 5_000_000, category: "Salary", note: "Salary", occurredOn: "2026-12-01" })],
    "INR",
  );
  // safeToSpend = 50,000 - 10,000 - 5,000 - 5,000 reserve = 30,000
  assert.equal(summary.safeToSpendMinor, 3_000_000);
  assert.equal(checkAffordability(summary, 2_000_000).affordable, true);
  assert.equal(checkAffordability(summary, 3_500_000).affordable, false);

  const det = evaluatePurchaseAffordability({
    summary,
    balances,
    purchaseMinor: 4_000_000,
    monthlySavingsTargetMinor: 1_000_000,
  });
  assert.equal(det.affordable, false);
  assert.equal(det.shortfallMinor, 1_000_000);
  assert.equal(det.monthsToSaveIfShort, 1);

  // Even if AI tries to say "necessary_and_affordable", deterministic clamp forbids it!
  assert.equal(clampPurchaseVerdict("necessary_and_affordable", false, true), "necessary_but_unaffordable");
  assert.equal(clampPurchaseVerdict("necessary_and_affordable", false, false), "unaffordable");
  assert.equal(clampPurchaseVerdict("not_necessary_now", true, false), "not_necessary_now");
});

test("exports RFC-safe CSV with transaction ID, accounts, reference, and summary footer", () => {
  const summary = computeFinancialSummary({
    transactions: [
      tx({ id: 1, kind: "income", amountMinor: 5_000_000, currency: "INR", category: "Salary", note: "Salary", occurredOn: "2026-12-01", reference: "salary" }),
    ],
    budgets: [],
    bills: [],
    currency: "INR",
    month: "2026-12",
    today: "2026-12-10",
  });
  const csv = buildTransactionsCsv(
    [tx({ id: 1, kind: "income", amountMinor: 5_000_000, currency: "INR", category: "Salary", note: "Salary", occurredOn: "2026-12-01", reference: "salary" })],
    summary,
    5_000_000,
  );
  assert.ok(csv.includes("Transaction ID"));
  assert.ok(csv.includes("Source Account"));
  assert.ok(csv.includes("Destination Account"));
  assert.ok(csv.includes("50000.00"));
  assert.ok(csv.includes("Total Income"));
  assert.ok(csv.includes("Closing Available Balance"));
});
