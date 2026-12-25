/**
 * Deterministic Financial Intelligence Engine (pure functions — NO LLM arithmetic).
 * Every figure returned here is computed strictly from user-entered records and
 * explicitly represents user-recorded estimates, never verified bank balances.
 */
import type { Bill, Budget, Txn } from "./types";

export type CategorySpend = {
  category: string;
  spentMinor: number;
  budgetMinor: number | null;
  utilizationPct: number | null;
  remainingMinor: number | null;
  overspent: boolean;
};

export type UnusualExpense = {
  id: number;
  category: string;
  note: string;
  occurredOn: string;
  amountMinor: number;
  categoryAvgMinor: number;
  ratio: number;
};

export type FinancialSummary = {
  month: string;
  currency: string;
  incomeMinor: number;
  expenseMinor: number;
  refundMinor: number;
  netCashFlowMinor: number;
  savingsRatePct: number | null;
  upcomingBillsMinor: number;
  estimatedRecurringMonthlyMinor: number;
  safeToSpendMinor: number;
  projectedMonthEndExpenseMinor: number;
  categories: CategorySpend[];
  unusualExpenses: UnusualExpense[];
};

function monthlyBillFactor(cadence: string): number {
  if (cadence === "weekly") return 52 / 12;
  if (cadence === "yearly") return 1 / 12;
  return 1;
}

export function computeFinancialSummary(input: {
  transactions: Txn[];
  budgets: Budget[];
  bills: Bill[];
  currency: string;
  month: string; // YYYY-MM
  today: string; // YYYY-MM-DD
}): FinancialSummary {
  const { transactions, budgets, bills, currency, month, today } = input;
  const monthTx = transactions.filter((t) => t.currency === currency && t.occurredOn.startsWith(month));

  let incomeMinor = 0;
  let expenseMinor = 0;
  let refundMinor = 0;
  const spentByCat = new Map<string, number>();

  for (const t of monthTx) {
    if (t.kind === "income") incomeMinor += t.amountMinor;
    else if (t.kind === "refund") {
      refundMinor += t.amountMinor;
      const cur = spentByCat.get(t.category) ?? 0;
      spentByCat.set(t.category, Math.max(0, cur - t.amountMinor));
    } else if (t.kind === "expense") {
      expenseMinor += t.amountMinor;
      spentByCat.set(t.category, (spentByCat.get(t.category) ?? 0) + t.amountMinor);
    }
    // transfers are neutral between accounts
  }

  const netExpenseMinor = Math.max(0, expenseMinor - refundMinor);
  const netCashFlowMinor = incomeMinor - netExpenseMinor;
  const savingsRatePct =
    incomeMinor > 0 ? Math.round(((incomeMinor - netExpenseMinor) / incomeMinor) * 1000) / 10 : null;

  // Upcoming active bills still due in the remainder of this month.
  const activeBills = bills.filter((b) => b.active && b.currency === currency);
  const upcomingBillsMinor = activeBills
    .filter((b) => b.nextDue.startsWith(month) && b.nextDue >= today)
    .reduce((sum, b) => sum + b.amountMinor, 0);

  const estimatedRecurringMonthlyMinor = Math.round(
    activeBills.reduce((sum, b) => sum + b.amountMinor * monthlyBillFactor(b.cadence), 0),
  );

  // Safe-to-spend = recorded income - recorded net expenses - upcoming unpaid bills due this month.
  const safeToSpendMinor = Math.max(0, incomeMinor - netExpenseMinor - upcomingBillsMinor);

  // Linear projection for month-end spending based on days elapsed.
  const [yStr, mStr] = month.split("-");
  const y = Number(yStr) || 2026;
  const m = Number(mStr) || 1;
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const dayOfMonth = today.startsWith(month) ? Math.max(1, Number(today.slice(8, 10)) || 1) : daysInMonth;
  const projectedMonthEndExpenseMinor = Math.round((netExpenseMinor / dayOfMonth) * daysInMonth);

  // Category budget adherence
  const monthBudgets = budgets.filter((b) => b.currency === currency && b.month === month);
  const allCats = new Set<string>([...spentByCat.keys(), ...monthBudgets.map((b) => b.category)]);
  const categories: CategorySpend[] = [...allCats]
    .map((category) => {
      const spent = spentByCat.get(category) ?? 0;
      const b = monthBudgets.find((x) => x.category.toLowerCase() === category.toLowerCase());
      const budgetMinor = b ? b.amountMinor : null;
      const utilizationPct = budgetMinor && budgetMinor > 0 ? Math.round((spent / budgetMinor) * 100) : null;
      const remainingMinor = budgetMinor !== null ? budgetMinor - spent : null;
      return {
        category,
        spentMinor: spent,
        budgetMinor,
        utilizationPct,
        remainingMinor,
        overspent: budgetMinor !== null && spent > budgetMinor,
      };
    })
    .sort((a, b) => b.spentMinor - a.spentMinor);

  // Unusual expense detection (>2x category average when category has >=3 expenses)
  const historyByCat = new Map<string, Txn[]>();
  for (const t of transactions) {
    if (t.currency !== currency || t.kind !== "expense") continue;
    const list = historyByCat.get(t.category) ?? [];
    list.push(t);
    historyByCat.set(t.category, list);
  }
  const unusualExpenses: UnusualExpense[] = [];
  for (const [category, list] of historyByCat.entries()) {
    if (list.length < 3) continue;
    const avg = list.reduce((sum, x) => sum + x.amountMinor, 0) / list.length;
    if (avg <= 0) continue;
    for (const t of monthTx) {
      if (t.kind !== "expense" || t.category !== category) continue;
      const ratio = t.amountMinor / avg;
      if (ratio >= 2) {
        unusualExpenses.push({
          id: t.id,
          category,
          note: t.note,
          occurredOn: t.occurredOn,
          amountMinor: t.amountMinor,
          categoryAvgMinor: Math.round(avg),
          ratio: Math.round(ratio * 10) / 10,
        });
      }
    }
  }

  return {
    month,
    currency,
    incomeMinor,
    expenseMinor: netExpenseMinor,
    refundMinor,
    netCashFlowMinor,
    savingsRatePct,
    upcomingBillsMinor,
    estimatedRecurringMonthlyMinor,
    safeToSpendMinor,
    projectedMonthEndExpenseMinor,
    categories,
    unusualExpenses,
  };
}

export function checkAffordability(
  summary: FinancialSummary,
  purchaseMinor: number,
): { affordable: boolean; remainingAfterMinor: number; explanation: string } {
  const remainingAfterMinor = summary.safeToSpendMinor - purchaseMinor;
  const affordable = remainingAfterMinor >= 0;
  const explanation = affordable
    ? "Fits within your recorded safe-to-spend estimate after upcoming bills this month."
    : "Exceeds your recorded safe-to-spend estimate for this month based on entered income, expenses, and upcoming bills.";
  return { affordable, remainingAfterMinor, explanation };
}

export function buildTransactionsCsv(transactions: Txn[]): string {
  const escape = (v: string) => {
    const safe = String(v ?? "");
    return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const header = ["Date", "Type", "Amount", "Currency", "Category", "Subcategory", "Merchant", "Payment Method", "Note", "Source"];
  const rows = transactions.map((t) => {
    const divisor = t.currency === "JPY" ? 1 : 100;
    return [
      t.occurredOn,
      t.kind,
      (t.amountMinor / divisor).toFixed(t.currency === "JPY" ? 0 : 2),
      t.currency,
      t.category,
      t.subcategory ?? "",
      t.merchant ?? "",
      t.paymentMethod ?? "",
      t.note,
      t.source,
    ]
      .map(escape)
      .join(",");
  });
  return [header.join(","), ...rows].join("\r\n");
}
