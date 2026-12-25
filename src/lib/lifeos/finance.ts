/**
 * Deterministic Financial Intelligence, Salary Distribution & Ledger Engine.
 * Pure functions — NO LLM arithmetic, NO database calls.
 *
 * Every figure is computed strictly from persistent user-recorded ledger entries
 * and never invents bank balances or external asset values.
 */
import type { Bill, Budget, PurchaseVerdict, SavingsGoal, Txn } from "./types";

export const PURCHASE_VERDICT_LABELS: Record<PurchaseVerdict, string> = {
  necessary_and_affordable: "Necessary and affordable",
  necessary_but_unaffordable: "Necessary but currently unaffordable",
  not_necessary_now: "Affordable but not necessary right now",
  affordable_not_recommended: "Affordable but financially unwise",
  unaffordable: "Unaffordable",
};

export type CategorySpend = {
  category: string;
  spentMinor: number;
  budgetMinor: number | null;
  utilizationPct: number | null;
  remainingMinor: number | null;
  overspent: boolean;
  warningPct: number;
  criticalPct: number;
  alertLevel: "ok" | "warning" | "critical" | "exceeded";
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
  salaryIncomeMinor: number;
  otherIncomeMinor: number;
  expenseMinor: number;
  refundMinor: number;
  savingsAllocatedMinor: number;
  investmentAllocatedMinor: number;
  otherAllocatedMinor: number;
  monthEndSavingsMinor: number;
  totalSavingsAddedThisMonthMinor: number;
  remainingBeforeMonthEndMinor: number;
  eligibleMonthEndTransferMinor: number;
  emergencyReserveMinor: number;
  netCashFlowMinor: number;
  savingsRatePct: number | null;
  upcomingBillsMinor: number;
  estimatedRecurringMonthlyMinor: number;
  safeToSpendMinor: number;
  projectedMonthEndExpenseMinor: number;
  categories: CategorySpend[];
  unusualExpenses: UnusualExpense[];
};

export type AccountBalances = {
  mainMinor: number;
  savingsMinor: number;
  investmentsMinor: number;
};

function monthlyBillFactor(cadence: string): number {
  if (cadence === "weekly") return 52 / 12;
  if (cadence === "yearly") return 1 / 12;
  return 1;
}

/** Return last calendar day of a YYYY-MM cycle as YYYY-MM-DD. */
export function lastDayOfMonth(cycleId: string): string {
  const [yStr, mStr] = cycleId.split("-");
  const y = Number(yStr) || 2026;
  const m = Number(mStr) || 1;
  const d = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** Clamp configured salary day (1–31) to the last valid calendar day of the given month. */
export function effectiveSalaryDate(cycleId: string, salaryDay: number): string {
  const last = lastDayOfMonth(cycleId);
  const maxDay = Number(last.slice(8, 10)) || 28;
  const clamped = Math.max(1, Math.min(maxDay, Math.round(salaryDay || 1)));
  return `${cycleId}-${String(clamped).padStart(2, "0")}`;
}

export function prevCycleId(cycleId: string): string {
  const [yStr, mStr] = cycleId.split("-");
  let y = Number(yStr) || 2026;
  let m = (Number(mStr) || 1) - 1;
  if (m < 1) {
    m = 12;
    y -= 1;
  }
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}`;
}

export function nextCycleId(cycleId: string): string {
  const [yStr, mStr] = cycleId.split("-");
  let y = Number(yStr) || 2026;
  let m = (Number(mStr) || 1) + 1;
  if (m > 12) {
    m = 1;
    y += 1;
  }
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}`;
}

/** Enumerate YYYY-MM cycles inclusively between start and end (bounded to max 12 for safety). */
export function enumerateCycles(startCycle: string, endCycle: string, maxCycles = 12): string[] {
  if (!startCycle || !endCycle || startCycle > endCycle) return [];
  const out: string[] = [];
  let cur = startCycle;
  while (cur <= endCycle && out.length < maxCycles) {
    out.push(cur);
    cur = nextCycleId(cur);
  }
  return out;
}

/**
 * Compute authoritative separated account balances directly from ledger transactions.
 * Internal transfers debit counterpartyAccount (default 'main') and credit `account`
 * — never counted as income or expense.
 */
export function computeAccountBalances(transactions: Txn[], currency: string): AccountBalances {
  let mainMinor = 0;
  let savingsMinor = 0;
  let investmentsMinor = 0;

  const adjust = (acc: string, delta: number) => {
    if (acc === "savings") savingsMinor += delta;
    else if (acc === "investments") investmentsMinor += delta;
    else mainMinor += delta;
  };

  for (const t of transactions) {
    if (t.currency !== currency) continue;
    const acc = t.account || "main";
    if (t.kind === "income" || t.kind === "refund") {
      adjust(acc, t.amountMinor);
    } else if (t.kind === "expense") {
      adjust(acc, -t.amountMinor);
    } else if (t.kind === "transfer") {
      const target = t.account || (t.category === "Investments" ? "investments" : "savings");
      const from = t.counterpartyAccount || (target === "main" ? "savings" : "main");
      if (target !== from) {
        adjust(from, -t.amountMinor);
        adjust(target, t.amountMinor);
      }
    }
  }

  return { mainMinor, savingsMinor, investmentsMinor };
}

function isMonthEndTransfer(t: Txn): boolean {
  return (
    t.kind === "transfer" &&
    (t.reference === "month_end_savings" || t.note.toLowerCase() === "month-end savings transfer")
  );
}

function isInvestmentTransfer(t: Txn): boolean {
  return (
    t.kind === "transfer" &&
    (t.reference === "monthly_investment" ||
      t.account === "investments" ||
      t.category.toLowerCase() === "investments")
  );
}

/** Safe calendar-aware bill recurrence advancing (handles Feb 28/29 & 30-day months). */
export function advanceBillDate(dueDate: string, cadence: string): string {
  const [yStr, mStr, dStr] = dueDate.split("-");
  const y = Number(yStr) || 2026;
  const m = Number(mStr) || 1;
  const d = Number(dStr) || 1;
  if (cadence === "weekly") {
    const dt = new Date(Date.UTC(y, m - 1, d + 7));
    return dt.toISOString().slice(0, 10);
  }
  if (cadence === "yearly") {
    const targetCycle = `${String(y + 1).padStart(4, "0")}-${String(m).padStart(2, "0")}`;
    return effectiveSalaryDate(targetCycle, d);
  }
  const targetCycle = nextCycleId(`${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}`);
  return effectiveSalaryDate(targetCycle, d);
}

/** Derive honest bill lifecycle badge (NEVER marks overdue bills as paid automatically). */
export function computeBillStatus(
  bill: Pick<Bill, "active" | "status" | "nextDue" | "reminderDays">,
  today: string,
): "upcoming" | "due_soon" | "overdue" | "paid" | "cancelled" {
  if (bill.status === "cancelled" || !bill.active) return "cancelled";
  if (bill.status === "paid") return "paid";
  if (bill.nextDue < today) return "overdue";
  const remindMs = (bill.reminderDays || 3) * 86_400_000;
  const dueMs = new Date(`${bill.nextDue}T12:00:00Z`).getTime();
  const todayMs = new Date(`${today}T12:00:00Z`).getTime();
  if (Number.isFinite(dueMs) && Number.isFinite(todayMs) && dueMs - todayMs <= remindMs) return "due_soon";
  return "upcoming";
}

/** Deterministic savings goal insights (never invents balances). */
export function computeSavingsGoalInsights(
  goal: Pick<SavingsGoal, "targetAmountMinor" | "currentAmountMinor" | "targetDate" | "status">,
  monthlySavingsCapacityMinor: number,
  today: string,
): {
  remainingMinor: number;
  monthlyNeededMinor: number | null;
  monthsAtCurrentPace: number | null;
  expectedCompletionCycle: string | null;
  realistic: boolean | null;
} {
  const remainingMinor = Math.max(0, goal.targetAmountMinor - goal.currentAmountMinor);
  if (remainingMinor === 0 || goal.status === "completed") {
    return { remainingMinor: 0, monthlyNeededMinor: 0, monthsAtCurrentPace: 0, expectedCompletionCycle: today.slice(0, 7), realistic: true };
  }
  let monthlyNeededMinor: number | null = null;
  if (goal.targetDate && goal.targetDate > today) {
    const start = new Date(`${today}T12:00:00Z`);
    const end = new Date(`${goal.targetDate}T12:00:00Z`);
    const monthsLeft = Math.max(1, Math.ceil((end.getTime() - start.getTime()) / (30.4375 * 86_400_000)));
    monthlyNeededMinor = Math.ceil(remainingMinor / monthsLeft);
  }
  const monthsAtCurrentPace =
    monthlySavingsCapacityMinor > 0 ? Math.ceil(remainingMinor / monthlySavingsCapacityMinor) : null;
  let expectedCompletionCycle: string | null = null;
  if (monthsAtCurrentPace !== null && monthsAtCurrentPace <= 240) {
    let cur = today.slice(0, 7);
    for (let i = 0; i < monthsAtCurrentPace; i += 1) cur = nextCycleId(cur);
    expectedCompletionCycle = cur;
  }
  const realistic =
    monthlyNeededMinor !== null && monthlySavingsCapacityMinor > 0
      ? monthlySavingsCapacityMinor >= monthlyNeededMinor
      : null;
  return { remainingMinor, monthlyNeededMinor, monthsAtCurrentPace, expectedCompletionCycle, realistic };
}

function isOtherAllocationTransfer(t: Txn): boolean {
  return t.kind === "transfer" && t.reference === "other_allocation";
}

function isRegularSavingsTransfer(t: Txn): boolean {
  if (t.kind !== "transfer" || isMonthEndTransfer(t) || isInvestmentTransfer(t) || isOtherAllocationTransfer(t)) return false;
  return (
    t.reference === "monthly_savings" ||
    t.reference === "savings_manual" ||
    t.account === "savings" ||
    t.category.toLowerCase() === "savings"
  );
}

export function computeFinancialSummary(input: {
  transactions: Txn[];
  budgets: Budget[];
  bills: Bill[];
  currency: string;
  month: string; // YYYY-MM
  today: string; // YYYY-MM-DD
  emergencyReserveMinor?: number;
}): FinancialSummary {
  const { transactions, budgets, bills, currency, month, today } = input;
  const emergencyReserveMinor = Math.max(0, Math.round(input.emergencyReserveMinor ?? 0));
  const monthTx = transactions.filter((t) => {
    if (t.currency !== currency) return false;
    if (t.cycleId) return t.cycleId === month;
    return t.occurredOn.startsWith(month);
  });

  let incomeMinor = 0;
  let salaryIncomeMinor = 0;
  let expenseMinor = 0;
  let refundMinor = 0;
  let savingsAllocatedMinor = 0;
  let investmentAllocatedMinor = 0;
  let otherAllocatedMinor = 0;
  let monthEndSavingsMinor = 0;
  const spentByCat = new Map<string, number>();

  for (const t of monthTx) {
    if (t.kind === "income") {
      incomeMinor += t.amountMinor;
      if (t.reference === "salary" || t.category.toLowerCase() === "salary" || t.note.trim().toLowerCase() === "salary") {
        salaryIncomeMinor += t.amountMinor;
      }
    } else if (t.kind === "refund") {
      refundMinor += t.amountMinor;
      const cur = spentByCat.get(t.category) ?? 0;
      spentByCat.set(t.category, Math.max(0, cur - t.amountMinor));
    } else if (t.kind === "expense") {
      expenseMinor += t.amountMinor;
      spentByCat.set(t.category, (spentByCat.get(t.category) ?? 0) + t.amountMinor);
    } else if (t.kind === "transfer") {
      if (isMonthEndTransfer(t)) monthEndSavingsMinor += t.amountMinor;
      else if (isInvestmentTransfer(t)) investmentAllocatedMinor += t.amountMinor;
      else if (isOtherAllocationTransfer(t)) otherAllocatedMinor += t.amountMinor;
      else if (isRegularSavingsTransfer(t)) savingsAllocatedMinor += t.amountMinor;
    }
  }

  const otherIncomeMinor = Math.max(0, incomeMinor - salaryIncomeMinor);
  const netExpenseMinor = Math.max(0, expenseMinor - refundMinor);
  const totalSavingsAddedThisMonthMinor = savingsAllocatedMinor + monthEndSavingsMinor;
  const netCashFlowMinor = incomeMinor - netExpenseMinor;
  const savingsRatePct =
    incomeMinor > 0
      ? Math.round(((totalSavingsAddedThisMonthMinor > 0 ? totalSavingsAddedThisMonthMinor : Math.max(0, incomeMinor - netExpenseMinor - investmentAllocatedMinor)) / incomeMinor) * 1000) / 10
      : null;

  // Upcoming active bills still unpaid and due in this month.
  const activeBills = bills.filter((b) => b.active && b.currency === currency && b.status !== "cancelled");
  const upcomingBillsMinor = activeBills
    .filter((b) => b.nextDue.startsWith(month) && b.nextDue >= today)
    .reduce((sum, b) => sum + b.amountMinor, 0);

  const estimatedRecurringMonthlyMinor = Math.round(
    activeBills.reduce((sum, b) => sum + b.amountMinor * monthlyBillFactor(b.cadence), 0),
  );

  // Remaining unspent amount before bills, emergency reserve, or month-end sweep.
  const remainingBeforeMonthEndMinor =
    incomeMinor - savingsAllocatedMinor - investmentAllocatedMinor - otherAllocatedMinor - netExpenseMinor;

  // Eligible closing balance / safe-to-spend after savings, investments, other allocations, expenses, upcoming bills, reserve & already-swept transfers.
  const safeToSpendMinor = Math.max(
    0,
    incomeMinor -
      savingsAllocatedMinor -
      investmentAllocatedMinor -
      otherAllocatedMinor -
      netExpenseMinor -
      upcomingBillsMinor -
      emergencyReserveMinor -
      monthEndSavingsMinor,
  );

  const eligibleMonthEndTransferMinor = safeToSpendMinor;

  // Linear projection for month-end spending based on days elapsed.
  const daysInMonth = Number(lastDayOfMonth(month).slice(8, 10)) || 30;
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
      const warningPct = b?.warningPct || 70;
      const criticalPct = b?.criticalPct || 90;
      const utilizationPct = budgetMinor && budgetMinor > 0 ? Math.round((spent / budgetMinor) * 100) : null;
      const remainingMinor = budgetMinor !== null ? budgetMinor - spent : null;
      const overspent = budgetMinor !== null && spent > budgetMinor;
      const alertLevel: CategorySpend["alertLevel"] = overspent
        ? "exceeded"
        : utilizationPct !== null && utilizationPct >= criticalPct
          ? "critical"
          : utilizationPct !== null && utilizationPct >= warningPct
            ? "warning"
            : "ok";
      return {
        category,
        spentMinor: spent,
        budgetMinor,
        utilizationPct,
        remainingMinor,
        overspent,
        warningPct,
        criticalPct,
        alertLevel,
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
    salaryIncomeMinor,
    otherIncomeMinor,
    expenseMinor: netExpenseMinor,
    refundMinor,
    savingsAllocatedMinor,
    investmentAllocatedMinor,
    otherAllocatedMinor,
    monthEndSavingsMinor,
    totalSavingsAddedThisMonthMinor,
    remainingBeforeMonthEndMinor,
    eligibleMonthEndTransferMinor,
    emergencyReserveMinor,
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
    ? "Fits within your recorded safe-to-spend money after savings, investments, expenses, upcoming bills, and emergency reserve."
    : "Exceeds your available safe-to-spend money once savings allocations, investments, expenses, upcoming bills, and protected reserves are subtracted.";
  return { affordable, remainingAfterMinor, explanation };
}

/** Full deterministic affordability facts fed to the UI and (read-only) to the AI necessity evaluator. */
export function evaluatePurchaseAffordability(input: {
  summary: FinancialSummary;
  balances: AccountBalances;
  purchaseMinor: number;
  monthlySavingsTargetMinor?: number;
}) {
  const { summary, balances, purchaseMinor } = input;
  const safeToSpendMinor = summary.safeToSpendMinor;
  const remainingAfterMinor = safeToSpendMinor - purchaseMinor;
  const affordable = remainingAfterMinor >= 0;
  const shortfallMinor = affordable ? 0 : Math.abs(remainingAfterMinor);
  const rawAfterExpenses = summary.remainingBeforeMonthEndMinor - purchaseMinor;
  const impactsBills = rawAfterExpenses < summary.upcomingBillsMinor;
  const impactsReserve = rawAfterExpenses - summary.upcomingBillsMinor < summary.emergencyReserveMinor;
  const saveCapacity = Math.max(
    0,
    input.monthlySavingsTargetMinor ?? summary.savingsAllocatedMinor,
  );
  const monthsToSaveIfShort =
    !affordable && saveCapacity > 0
      ? Math.ceil(shortfallMinor / saveCapacity)
      : null;

  return {
    purchaseAmountMinor: purchaseMinor,
    incomeMinor: summary.incomeMinor,
    savingsAllocatedMinor: summary.savingsAllocatedMinor,
    investmentAllocatedMinor: summary.investmentAllocatedMinor,
    expenseMinor: summary.expenseMinor,
    upcomingBillsMinor: summary.upcomingBillsMinor,
    emergencyReserveMinor: summary.emergencyReserveMinor,
    safeToSpendMinor,
    remainingAfterMinor,
    shortfallMinor,
    monthsToSaveIfShort,
    savingsAccountBalanceMinor: balances.savingsMinor,
    investmentsBalanceMinor: balances.investmentsMinor,
    impactsBills,
    impactsReserve,
    affordable,
  };
}

/** Clamp any AI-suggested verdict so it can NEVER override the deterministic affordability result. */
export function clampPurchaseVerdict(
  suggested: string,
  affordable: boolean,
  necessary: boolean,
): PurchaseVerdict {
  if (!affordable) {
    if (suggested === "necessary_but_unaffordable" || necessary) return "necessary_but_unaffordable";
    return "unaffordable";
  }
  if (
    suggested === "necessary_and_affordable" ||
    suggested === "not_necessary_now" ||
    suggested === "affordable_not_recommended"
  ) {
    return suggested;
  }
  return necessary ? "necessary_and_affordable" : "not_necessary_now";
}

/**
 * Distribute a savings amount across active goals WITHOUT double-counting any rupee.
 * Total assigned never exceeds `amountMinor` or the sum of remaining targets.
 */
export function computeGoalAllocations(
  amountMinor: number,
  goals: Pick<SavingsGoal, "id" | "status" | "priority" | "targetAmountMinor" | "currentAmountMinor" | "allocationPct">[],
  mode: "priority" | "percent" | "equal",
): { goalId: number; amountMinor: number }[] {
  const pool = Math.max(0, Math.round(amountMinor));
  if (pool <= 0) return [];
  const active = goals
    .filter((g) => g.status === "active" && g.targetAmountMinor > g.currentAmountMinor)
    .map((g) => ({ ...g, gap: g.targetAmountMinor - g.currentAmountMinor }));
  if (!active.length) return [];

  const result: { goalId: number; amountMinor: number }[] = [];

  if (mode === "percent" && active.some((g) => g.allocationPct > 0)) {
    let remaining = pool;
    const totalPct = active.reduce((sum, g) => sum + Math.max(0, g.allocationPct), 0);
    const scale = totalPct > 100 ? 100 / totalPct : 1;
    for (const g of active) {
      if (g.allocationPct <= 0 || remaining <= 0) continue;
      const share = Math.min(g.gap, remaining, Math.floor(pool * ((g.allocationPct * scale) / 100)));
      if (share > 0) {
        result.push({ goalId: g.id, amountMinor: share });
        remaining -= share;
      }
    }
    return result;
  }

  if (mode === "equal") {
    let remaining = pool;
    let eligible = [...active];
    while (remaining > 0 && eligible.length > 0) {
      const equalShare = Math.floor(remaining / eligible.length);
      if (equalShare <= 0) {
        for (const g of eligible) {
          if (remaining <= 0) break;
          const prev = result.find((r) => r.goalId === g.id);
          if (prev) prev.amountMinor += 1;
          else result.push({ goalId: g.id, amountMinor: 1 });
          remaining -= 1;
        }
        break;
      }
      const nextEligible: typeof eligible = [];
      for (const g of eligible) {
        const give = Math.min(g.gap, equalShare);
        if (give > 0) {
          const prev = result.find((r) => r.goalId === g.id);
          if (prev) prev.amountMinor += give;
          else result.push({ goalId: g.id, amountMinor: give });
          remaining -= give;
          g.gap -= give;
        }
        if (g.gap > 0) nextEligible.push(g);
      }
      eligible = nextEligible;
    }
    return result;
  }

  // Default: priority waterfall (high → med → low)
  const rank = (p: string) => (p === "high" ? 0 : p === "med" ? 1 : 2);
  const sorted = [...active].sort((a, b) => rank(a.priority) - rank(b.priority) || a.id - b.id);
  let remaining = pool;
  for (const g of sorted) {
    if (remaining <= 0) break;
    const give = Math.min(g.gap, remaining);
    if (give > 0) {
      result.push({ goalId: g.id, amountMinor: give });
      remaining -= give;
    }
  }
  return result;
}

export function buildTransactionsCsv(transactions: Txn[], summary?: FinancialSummary, closingBalanceMinor?: number): string {
  const escape = (v: string) => {
    const safe = String(v ?? "");
    return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const fmtMinor = (minor: number, currency: string) => {
    const divisor = currency === "JPY" ? 1 : 100;
    return (minor / divisor).toFixed(currency === "JPY" ? 0 : 2);
  };
  const header = ["Transaction ID", "Date", "Description", "Type", "Category", "Amount", "Currency", "Source Account", "Destination Account", "Status", "Reference"];
  const rows = transactions.map((t) => {
    const src = t.kind === "transfer" ? (t.counterpartyAccount || "main") : (t.account || "main");
    const dst = t.kind === "transfer" ? (t.account || "savings") : "";
    return [
      String(t.id),
      t.occurredOn,
      t.note || t.merchant || t.kind,
      t.kind,
      t.category,
      fmtMinor(t.amountMinor, t.currency),
      t.currency,
      src,
      dst,
      t.status || "completed",
      t.reference ?? "",
    ]
      .map(escape)
      .join(",");
  });
  const lines = [header.join(","), ...rows];
  if (summary) {
    const cur = summary.currency;
    lines.push("");
    lines.push(["Summary Metric", "Amount", "Currency"].join(","));
    lines.push(["Total Income", fmtMinor(summary.incomeMinor, cur), cur].join(","));
    lines.push(["Total Expenses", fmtMinor(summary.expenseMinor, cur), cur].join(","));
    lines.push(["Savings Contributions", fmtMinor(summary.savingsAllocatedMinor, cur), cur].join(","));
    lines.push(["Investment Contributions", fmtMinor(summary.investmentAllocatedMinor, cur), cur].join(","));
    lines.push(["Other Allocations", fmtMinor(summary.otherAllocatedMinor, cur), cur].join(","));
    lines.push(["Month-End Savings", fmtMinor(summary.monthEndSavingsMinor, cur), cur].join(","));
    if (closingBalanceMinor !== undefined) {
      lines.push(["Closing Available Balance", fmtMinor(closingBalanceMinor, cur), cur].join(","));
    }
  }
  return lines.join("\r\n");
}
