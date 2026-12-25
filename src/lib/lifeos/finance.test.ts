import assert from "node:assert/strict";
import { test } from "node:test";
import { buildTransactionsCsv, checkAffordability, computeFinancialSummary } from "./finance.ts";
import type { Bill, Budget, Txn } from "./types.ts";

const sampleTx: Txn[] = [
  { id: 1, kind: "income", amountMinor: 500000, currency: "USD", category: "Salary", subcategory: "", paymentMethod: "", merchant: "", recurrence: "", note: "Monthly salary", occurredOn: "2026-12-01", source: "user" },
  { id: 2, kind: "expense", amountMinor: 100000, currency: "USD", category: "Food", subcategory: "", paymentMethod: "", merchant: "", recurrence: "", note: "Groceries", occurredOn: "2026-12-05", source: "user" },
  { id: 3, kind: "refund", amountMinor: 20000, currency: "USD", category: "Food", subcategory: "", paymentMethod: "", merchant: "", recurrence: "", note: "Refund", occurredOn: "2026-12-06", source: "user" },
];
const sampleBudgets: Budget[] = [
  { id: 1, category: "Food", amountMinor: 150000, currency: "USD", month: "2026-12" },
];
const sampleBills: Bill[] = [
  { id: 1, name: "Rent", amountMinor: 150000, currency: "USD", cadence: "monthly", nextDue: "2026-12-28", category: "Housing", active: true, source: "user" },
];

test("computes deterministic cashflow, refunds, savings rate, and safe-to-spend", () => {
  const s = computeFinancialSummary({
    transactions: sampleTx,
    budgets: sampleBudgets,
    bills: sampleBills,
    currency: "USD",
    month: "2026-12",
    today: "2026-12-15",
  });
  assert.equal(s.incomeMinor, 500000);
  assert.equal(s.expenseMinor, 80000);
  assert.equal(s.netCashFlowMinor, 420000);
  assert.equal(s.upcomingBillsMinor, 150000);
  assert.equal(s.safeToSpendMinor, 270000);
  assert.equal(s.savingsRatePct, 84);
  assert.equal(s.categories[0].utilizationPct, 53);
  assert.equal(s.categories[0].overspent, false);
});

test("checks purchase affordability accurately", () => {
  const s = computeFinancialSummary({
    transactions: sampleTx,
    budgets: sampleBudgets,
    bills: sampleBills,
    currency: "USD",
    month: "2026-12",
    today: "2026-12-15",
  });
  assert.equal(checkAffordability(s, 200000).affordable, true);
  assert.equal(checkAffordability(s, 300000).affordable, false);
});

test("exports RFC-safe CSV", () => {
  const csv = buildTransactionsCsv(sampleTx);
  assert.ok(csv.startsWith("Date,Type,Amount,Currency,Category"));
  assert.ok(csv.includes("Monthly salary"));
});
