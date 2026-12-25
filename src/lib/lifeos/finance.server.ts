/**
 * Persistent Finance Ledger, Automated Salary/Savings/Investments/Month-End Engine,
 * and Savings Goals Server Service.
 *
 * Uses idempotency keys + unique SQL indexes so no salary credit, savings deduction,
 * investment allocation, goal contribution, or month-end transfer can ever execute twice.
 * All arithmetic delegates strictly to pure functions in `finance.ts`.
 */
import type { Sql } from "@/lib/db";
import {
  computeAccountBalances,
  computeFinancialSummary,
  computeGoalAllocations,
  effectiveSalaryDate,
  enumerateCycles,
  lastDayOfMonth,
  prevCycleId,
} from "@/lib/lifeos/finance";
import { clip, monthKey, todayKey, toMinor } from "@/lib/lifeos/logic";
import type {
  Bill,
  Budget,
  FinanceAccount,
  FinanceAuditLog,
  FinanceConfig,
  FinanceCycle,
  RecurringAllocation,
  Result,
  SavingsGoal,
  SavingsGoalContribution,
  Txn,
} from "@/lib/lifeos/types";

type Row = Record<string, unknown>;

function str(v: unknown): string {
  return v == null ? "" : String(v);
}
function num(v: unknown): number {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
}
function bool(v: unknown): boolean {
  return v === true || v === "t" || v === "true" || v === 1;
}
function iso(v: unknown): string | null {
  if (v == null || v === "") return null;
  if (v instanceof Date) return v.toISOString();
  return String(v);
}
function dateText(v: unknown): string {
  if (v == null || v === "") return "";
  if (typeof v === "string") return v.slice(0, 10);
  if (v instanceof Date) {
    const y = v.getFullYear();
    const m = String(v.getMonth() + 1).padStart(2, "0");
    const d = String(v.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  return String(v).slice(0, 10);
}

function mapTxnRow(t: Row): Txn {
  const occurredOn = dateText(t.occurred_on_text ?? t.occurred_on);
  return {
    id: num(t.id),
    kind: str(t.kind),
    amountMinor: num(t.amount_minor),
    currency: str(t.currency),
    category: str(t.category),
    subcategory: str(t.subcategory),
    paymentMethod: str(t.payment_method),
    merchant: str(t.merchant),
    recurrence: str(t.recurrence),
    note: str(t.note),
    occurredOn,
    source: str(t.source),
    account: str(t.account) || "main",
    counterpartyAccount: str(t.counterparty_account),
    direction: str(t.direction),
    cycleId: str(t.cycle_id) || occurredOn.slice(0, 7),
    reference: str(t.reference),
    status: str(t.status) || "completed",
  };
}

export async function logFinanceAudit(
  sql: Sql,
  userId: string,
  action: string,
  entityType: string,
  entityId: string | number,
  detail: string,
  amountMinor: number | null = null,
  currency = "INR",
) {
  try {
    await sql`
      insert into finance_audit_logs (user_id, action, entity_type, entity_id, detail, amount_minor, currency)
      values (${userId}, ${clip(action, 60)}, ${clip(entityType, 40)}, ${String(entityId)}, ${clip(detail, 300)}, ${amountMinor}, ${clip(currency, 8) || "INR"})
    `;
  } catch {
    // Audit logging must not crash finance mutations.
  }
}

export function defaultFinanceConfig(currency = "INR"): FinanceConfig {
  return {
    monthlySalaryMinor: 0,
    salaryDay: 1,
    salaryDescription: "Salary",
    effectiveFromCycle: "",
    currency: currency || "INR",
    destinationAccount: "main",
    autoSalaryEnabled: true,
    monthlySavingsMinor: 0,
    monthlyInvestmentMinor: 0,
    emergencyReserveMinor: 0,
    autoMonthEndTransfer: true,
    goalAllocationMode: "priority",
    updatedAt: "",
  };
}

export async function loadFinanceConfig(sql: Sql, userId: string, fallbackCurrency = "INR"): Promise<FinanceConfig> {
  const rows = await sql<Row>`select * from finance_configs where user_id = ${userId}`;
  const r = rows[0];
  if (!r) return defaultFinanceConfig(fallbackCurrency);
  const mode = str(r.goal_allocation_mode);
  return {
    monthlySalaryMinor: num(r.monthly_salary_minor),
    salaryDay: Math.max(1, Math.min(31, num(r.salary_day) || 1)),
    salaryDescription: str(r.salary_description) || "Salary",
    effectiveFromCycle: str(r.effective_from_cycle),
    currency: str(r.currency) || fallbackCurrency || "INR",
    destinationAccount: str(r.destination_account) || "main",
    autoSalaryEnabled: bool(r.auto_salary_enabled),
    monthlySavingsMinor: num(r.monthly_savings_minor),
    monthlyInvestmentMinor: num(r.monthly_investment_minor),
    emergencyReserveMinor: num(r.emergency_reserve_minor),
    autoMonthEndTransfer: bool(r.auto_month_end_transfer),
    goalAllocationMode: mode === "percent" || mode === "equal" ? mode : "priority",
    updatedAt: iso(r.updated_at) ?? "",
  };
}

/** Recompute authoritative separated balances (`main`, `savings`, `investments`) from the full ledger. */
export async function reconcileFinanceAccounts(sql: Sql, userId: string, currency: string): Promise<FinanceAccount[]> {
  const rows = await sql<Row>`
    select *, occurred_on::text as occurred_on_text
    from transactions
    where user_id = ${userId} and currency = ${currency}
  `;
  const txns = rows.map(mapTxnRow);
  const balances = computeAccountBalances(txns, currency);
  const entries: { account: "main" | "savings" | "investments"; balanceMinor: number }[] = [
    { account: "main", balanceMinor: balances.mainMinor },
    { account: "savings", balanceMinor: balances.savingsMinor },
    { account: "investments", balanceMinor: balances.investmentsMinor },
  ];
  for (const e of entries) {
    await sql`
      insert into finance_accounts (user_id, account, currency, balance_minor, updated_at)
      values (${userId}, ${e.account}, ${currency}, ${e.balanceMinor}, now())
      on conflict (user_id, account, currency)
      do update set balance_minor = excluded.balance_minor, updated_at = now()
    `;
  }
  return entries.map((e) => ({ ...e, currency }));
}

export async function loadFinanceState(sql: Sql, userId: string, fallbackCurrency = "INR") {
  const financeConfig = await loadFinanceConfig(sql, userId, fallbackCurrency);
  const [accountRows, cycleRows, goalRows, contribRows, allocRows, auditRows] = await Promise.all([
    sql<Row>`select account, currency, balance_minor from finance_accounts where user_id = ${userId} order by account`,
    sql<Row>`select * from finance_cycles where user_id = ${userId} order by cycle_id desc limit 24`,
    sql<Row>`select *, target_date::text as target_date_text from savings_goals where user_id = ${userId} order by status asc, priority asc, id desc`,
    sql<Row>`select *, contributed_on::text as contributed_on_text from savings_goal_contributions where user_id = ${userId} order by contributed_on desc, id desc limit 200`,
    sql<Row>`select * from recurring_allocations where user_id = ${userId} order by priority asc, id asc`,
    sql<Row>`select * from finance_audit_logs where user_id = ${userId} order by id desc limit 50`,
  ]);

  const financeAccounts: FinanceAccount[] = accountRows.length
    ? accountRows.map((a) => ({
        account: (str(a.account) === "savings" || str(a.account) === "investments" ? str(a.account) : "main") as FinanceAccount["account"],
        currency: str(a.currency),
        balanceMinor: num(a.balance_minor),
      }))
    : [
        { account: "main", currency: financeConfig.currency, balanceMinor: 0 },
        { account: "savings", currency: financeConfig.currency, balanceMinor: 0 },
        { account: "investments", currency: financeConfig.currency, balanceMinor: 0 },
      ];

  const financeCycles: FinanceCycle[] = cycleRows.map((c) => ({
    id: num(c.id),
    cycleId: str(c.cycle_id),
    currency: str(c.currency),
    salaryCreditedMinor: num(c.salary_credited_minor),
    salaryCreditedAt: iso(c.salary_credited_at),
    savingsAllocatedMinor: num(c.savings_allocated_minor),
    savingsAllocatedAt: iso(c.savings_allocated_at),
    investmentAllocatedMinor: num(c.investment_allocated_minor),
    investmentAllocatedAt: iso(c.investment_allocated_at),
    otherAllocatedMinor: num(c.other_allocated_minor),
    totalExpensesMinor: num(c.total_expenses_minor),
    monthEndTransferredMinor: num(c.month_end_transferred_minor),
    monthEndTransferredAt: iso(c.month_end_transferred_at),
    closingBalanceMinor: num(c.closing_balance_minor),
    status: str(c.status) || "open",
    detail: str(c.detail),
  }));

  const recurringAllocations: RecurringAllocation[] = allocRows.map((r) => ({
    id: num(r.id),
    name: str(r.name),
    category: str(r.category),
    amountMinor: num(r.amount_minor),
    currency: str(r.currency) || financeConfig.currency,
    cadence: str(r.cadence) || "monthly",
    priority: num(r.priority) || 1,
    destinationAccount: (str(r.destination_account) === "savings" || str(r.destination_account) === "investments" ? str(r.destination_account) : "main") as RecurringAllocation["destinationAccount"],
    enabled: bool(r.enabled),
  }));

  const financeAuditLogs: FinanceAuditLog[] = auditRows.map((r) => ({
    id: num(r.id),
    action: str(r.action),
    entityType: str(r.entity_type),
    entityId: str(r.entity_id),
    detail: str(r.detail),
    amountMinor: r.amount_minor == null ? null : num(r.amount_minor),
    currency: str(r.currency) || financeConfig.currency,
    createdAt: iso(r.created_at) ?? "",
  }));

  const contribsByGoal = new Map<number, SavingsGoalContribution[]>();
  for (const r of contribRows) {
    const item: SavingsGoalContribution = {
      id: num(r.id),
      goalId: num(r.goal_id),
      amountMinor: num(r.amount_minor),
      currency: str(r.currency),
      source: str(r.source),
      cycleId: str(r.cycle_id),
      note: str(r.note),
      contributedOn: dateText(r.contributed_on_text ?? r.contributed_on),
    };
    const list = contribsByGoal.get(item.goalId) ?? [];
    list.push(item);
    contribsByGoal.set(item.goalId, list);
  }

  const savingsGoals: SavingsGoal[] = goalRows.map((g) => {
    const target = num(g.target_amount_minor);
    const current = num(g.current_amount_minor);
    const pct = target > 0 ? Math.min(100, Math.round((current / target) * 1000) / 10) : 0;
    const p = str(g.priority);
    const st = str(g.status);
    return {
      id: num(g.id),
      name: str(g.name),
      category: str(g.category) || "Personal",
      description: str(g.description),
      targetAmountMinor: target,
      currentAmountMinor: current,
      currency: str(g.currency) || financeConfig.currency,
      targetDate: dateText(g.target_date_text ?? g.target_date) || null,
      priority: p === "high" || p === "low" ? p : "med",
      status: st === "paused" || st === "completed" ? st : "active",
      allocationPct: num(g.allocation_pct),
      progressPct: pct,
      remainingMinor: Math.max(0, target - current),
      contributions: contribsByGoal.get(num(g.id)) ?? [],
    };
  });

  return { financeConfig, financeAccounts, financeCycles, recurringAllocations, savingsGoals, financeAuditLogs };
}

export async function saveFinanceConfig(
  sql: Sql,
  userId: string,
  input: {
    monthlySalary: string;
    salaryDay: number;
    salaryDescription?: string;
    effectiveFromCycle?: string;
    currency?: string;
    destinationAccount?: string;
    autoSalaryEnabled?: boolean;
    monthlySavings: string;
    monthlyInvestment: string;
    emergencyReserve?: string;
    autoMonthEndTransfer?: boolean;
    goalAllocationMode?: string;
  },
): Promise<Result> {
  const currency = clip(input.currency, 8).toUpperCase() || "INR";
  const salaryMinor = toMinor(input.monthlySalary, currency);
  const savingsMinor = toMinor(input.monthlySavings || "0", currency);
  const investmentMinor = toMinor(input.monthlyInvestment || "0", currency);
  const reserveMinor = toMinor(input.emergencyReserve || "0", currency);

  if (salaryMinor === null) return { ok: false, error: "Enter a valid monthly salary amount." };
  if (savingsMinor === null) return { ok: false, error: "Enter a valid monthly savings amount." };
  if (investmentMinor === null) return { ok: false, error: "Enter a valid monthly investment amount." };
  if (reserveMinor === null) return { ok: false, error: "Enter a valid emergency reserve amount." };
  if (salaryMinor > 0 && savingsMinor + investmentMinor > salaryMinor) {
    return { ok: false, error: "Monthly savings plus investments cannot exceed your monthly salary." };
  }

  const salaryDay = Math.max(1, Math.min(31, Math.round(Number(input.salaryDay) || 1)));
  const salaryDesc = clip(input.salaryDescription, 80) || "Salary";
  const effectiveCycle = clip(input.effectiveFromCycle, 7);
  const dest = input.destinationAccount === "savings" ? "savings" : "main";
  const mode = input.goalAllocationMode === "percent" || input.goalAllocationMode === "equal" ? input.goalAllocationMode : "priority";

  await sql`
    insert into finance_configs (
      user_id, monthly_salary_minor, salary_day, salary_description, effective_from_cycle, currency, destination_account,
      auto_salary_enabled, monthly_savings_minor, monthly_investment_minor,
      emergency_reserve_minor, auto_month_end_transfer, goal_allocation_mode, updated_at
    )
    values (
      ${userId}, ${salaryMinor}, ${salaryDay}, ${salaryDesc}, ${effectiveCycle}, ${currency}, ${dest},
      ${input.autoSalaryEnabled !== false}, ${savingsMinor}, ${investmentMinor},
      ${reserveMinor}, ${input.autoMonthEndTransfer !== false}, ${mode}, now()
    )
    on conflict (user_id) do update set
      monthly_salary_minor = excluded.monthly_salary_minor,
      salary_day = excluded.salary_day,
      salary_description = excluded.salary_description,
      effective_from_cycle = excluded.effective_from_cycle,
      currency = excluded.currency,
      destination_account = excluded.destination_account,
      auto_salary_enabled = excluded.auto_salary_enabled,
      monthly_savings_minor = excluded.monthly_savings_minor,
      monthly_investment_minor = excluded.monthly_investment_minor,
      emergency_reserve_minor = excluded.emergency_reserve_minor,
      auto_month_end_transfer = excluded.auto_month_end_transfer,
      goal_allocation_mode = excluded.goal_allocation_mode,
      updated_at = now()
  `;

  await logFinanceAudit(sql, userId, "update_salary_config", "finance_config", userId, `${salaryDesc} day ${salaryDay}`, salaryMinor, currency);
  await reconcileFinanceAccounts(sql, userId, currency);
  return { ok: true };
}

export async function createRecurringAllocation(
  sql: Sql,
  userId: string,
  input: {
    name: string;
    category?: string;
    amount: string;
    currency?: string;
    cadence?: string;
    priority?: number;
    destinationAccount?: string;
  },
): Promise<Result<{ id: number }>> {
  const name = clip(input.name, 80);
  const currency = clip(input.currency, 8).toUpperCase() || "INR";
  const amountMinor = toMinor(input.amount, currency);
  if (!name) return { ok: false, error: "Allocation name is required." };
  if (!amountMinor || amountMinor <= 0) return { ok: false, error: "Enter a positive allocation amount." };
  const dest = input.destinationAccount === "savings" || input.destinationAccount === "investments" ? input.destinationAccount : "main";
  const cadence = input.cadence === "weekly" || input.cadence === "yearly" ? input.cadence : "monthly";
  const priority = Math.max(1, Math.min(99, Math.round(Number(input.priority) || 1)));
  const rows = await sql<{ id: number }>`
    insert into recurring_allocations (user_id, name, category, amount_minor, currency, cadence, priority, destination_account, enabled)
    values (${userId}, ${name}, ${clip(input.category, 40) || name}, ${amountMinor}, ${currency}, ${cadence}, ${priority}, ${dest}, true)
    returning id
  `;
  await logFinanceAudit(sql, userId, "create_allocation", "recurring_allocation", rows[0].id, name, amountMinor, currency);
  return { ok: true, id: rows[0].id };
}

export async function toggleRecurringAllocation(sql: Sql, userId: string, id: number, enabled: boolean): Promise<Result> {
  await sql`update recurring_allocations set enabled = ${enabled}, updated_at = now() where id = ${id} and user_id = ${userId}`;
  return { ok: true };
}

export async function deleteRecurringAllocation(sql: Sql, userId: string, id: number): Promise<Result> {
  await sql`delete from recurring_allocations where id = ${id} and user_id = ${userId}`;
  await logFinanceAudit(sql, userId, "delete_allocation", "recurring_allocation", id, "Removed recurring allocation");
  return { ok: true };
}

async function distributeSavingsToGoals(
  sql: Sql,
  userId: string,
  amountMinor: number,
  currency: string,
  source: "monthly_savings" | "month_end_savings",
  cycleId: string,
  occurredOn: string,
  transactionId: number | null,
  mode: "priority" | "percent" | "equal",
) {
  if (amountMinor <= 0) return;
  const goalRows = await sql<Row>`
    select id, status, priority, target_amount_minor, current_amount_minor, allocation_pct
    from savings_goals
    where user_id = ${userId} and currency = ${currency} and status = 'active'
  `;
  const goals = goalRows.map((g) => ({
    id: num(g.id),
    status: "active" as const,
    priority: (str(g.priority) === "high" ? "high" : str(g.priority) === "low" ? "low" : "med") as "low" | "med" | "high",
    targetAmountMinor: num(g.target_amount_minor),
    currentAmountMinor: num(g.current_amount_minor),
    allocationPct: num(g.allocation_pct),
  }));
  const allocations = computeGoalAllocations(amountMinor, goals, mode);
  for (const alloc of allocations) {
    const idem = `goal:${source}:${cycleId}:${alloc.goalId}`;
    const inserted = await sql<{ id: number }>`
      insert into savings_goal_contributions (
        user_id, goal_id, amount_minor, currency, source, cycle_id, note, transaction_id, contributed_on, idempotency_key
      )
      values (
        ${userId}, ${alloc.goalId}, ${alloc.amountMinor}, ${currency}, ${source}, ${cycleId},
        ${source === "month_end_savings" ? "Month-End Savings Transfer" : "Monthly Savings"},
        ${transactionId}, ${occurredOn}, ${idem}
      )
      on conflict (user_id, idempotency_key) where idempotency_key is not null do nothing
      returning id
    `;
    if (inserted.length > 0) {
      await sql`
        update savings_goals
        set
          current_amount_minor = current_amount_minor + ${alloc.amountMinor},
          status = case when current_amount_minor + ${alloc.amountMinor} >= target_amount_minor and target_amount_minor > 0 then 'completed' else status end,
          updated_at = now()
        where id = ${alloc.goalId} and user_id = ${userId}
      `;
    }
  }
}

/**
 * Idempotent monthly automation runner.
 * Processes salary credits, automatic monthly savings & investment deductions,
 * missed historical cycles after downtime, and month-end closing transfers.
 */
export async function runMonthlyFinanceAutomation(
  sql: Sql,
  userId: string,
  tz = "UTC",
  opts?: { forceSalaryCycle?: string; forceMonthEndCycle?: string; now?: Date },
): Promise<{
  ok: true;
  salaryCredits: number;
  savingsTransfers: number;
  investmentTransfers: number;
  monthEndTransfers: number;
}> {
  const cfg = await loadFinanceConfig(sql, userId);
  const currency = cfg.currency || "INR";
  const now = opts?.now ?? new Date();
  const today = todayKey(tz, now);
  const currentCycle = monthKey(tz, now);

  let salaryCredits = 0;
  let savingsTransfers = 0;
  let investmentTransfers = 0;
  let monthEndTransfers = 0;

  if (
    cfg.monthlySalaryMinor <= 0 &&
    !cfg.autoMonthEndTransfer &&
    !opts?.forceSalaryCycle &&
    !opts?.forceMonthEndCycle
  ) {
    await reconcileFinanceAccounts(sql, userId, currency);
    return { ok: true, salaryCredits, savingsTransfers, investmentTransfers, monthEndTransfers };
  }

  // Catch up open historical cycles since earliest cycle in DB (bounded to 12 months max).
  const earliestRows = await sql<{ earliest: string | null }>`
    select min(cycle_id) as earliest from finance_cycles where user_id = ${userId} and status = 'open'
  `;
  const configStart = cfg.updatedAt ? cfg.updatedAt.slice(0, 7) : currentCycle;
  const startCycle =
    earliestRows[0]?.earliest && earliestRows[0].earliest < currentCycle
      ? earliestRows[0].earliest
      : configStart < currentCycle && configStart >= prevCycleId(prevCycleId(prevCycleId(currentCycle)))
        ? configStart
        : currentCycle;

  const cycleSet = new Set(enumerateCycles(startCycle, currentCycle, 12));
  if (opts?.forceSalaryCycle) cycleSet.add(opts.forceSalaryCycle);
  if (opts?.forceMonthEndCycle) cycleSet.add(opts.forceMonthEndCycle);
  const cycles = [...cycleSet].sort();

  for (const cycleId of cycles) {
    const salDate = effectiveSalaryDate(cycleId, cfg.salaryDay);
    const cycleEnd = lastDayOfMonth(cycleId);
    const isForcedSalary = opts?.forceSalaryCycle === cycleId;
    const isForcedMonthEnd = opts?.forceMonthEndCycle === cycleId;

    const existingCycleRows = await sql<Row>`
      select * from finance_cycles where user_id = ${userId} and cycle_id = ${cycleId}
    `;
    const existing = existingCycleRows[0];
    if (existing && str(existing.status) === "closed" && !isForcedSalary) {
      continue;
    }

    // 1. Automatic Salary Credit
    const shouldCreditSalary =
      cfg.monthlySalaryMinor > 0 &&
      (isForcedSalary || (cfg.autoSalaryEnabled && today >= salDate));

    let creditedSalaryThisRun = false;
    if (shouldCreditSalary) {
      const salIdem = `salary:${cycleId}`;
      const salDesc = cfg.salaryDescription || "Salary";
      const inserted = await sql<{ id: number }>`
        insert into transactions (
          user_id, kind, amount_minor, currency, category, note, occurred_on, source,
          account, counterparty_account, direction, cycle_id, reference, idempotency_key
        )
        values (
          ${userId}, 'income', ${cfg.monthlySalaryMinor}, ${currency}, 'Salary', ${salDesc},
          ${salDate}, 'auto', ${cfg.destinationAccount || "main"}, '', 'credit', ${cycleId}, 'salary', ${salIdem}
        )
        on conflict (user_id, idempotency_key) where idempotency_key is not null do nothing
        returning id
      `;
      if (inserted.length > 0) {
        creditedSalaryThisRun = true;
        salaryCredits += 1;
        await logFinanceAudit(sql, userId, "auto_salary_credit", "transaction", inserted[0].id, `${salDesc} (${cycleId})`, cfg.monthlySalaryMinor, currency);
        await sql`
          insert into finance_cycles (user_id, cycle_id, currency, salary_credited_minor, salary_credited_at, status)
          values (${userId}, ${cycleId}, ${currency}, ${cfg.monthlySalaryMinor}, now(), 'open')
          on conflict (user_id, cycle_id) do update set
            salary_credited_minor = excluded.salary_credited_minor,
            salary_credited_at = now()
        `;
      }
    }

    // Check whether salary exists for this cycle (either just credited or previously credited).
    const hasSalaryRow = await sql<{ n: number }>`
      select count(*)::int as n from transactions
      where user_id = ${userId} and idempotency_key = ${`salary:${cycleId}`}
    `;
    const salaryExistsForCycle = creditedSalaryThisRun || (hasSalaryRow[0]?.n ?? 0) > 0;

    // 2. Automatic Monthly Savings Deduction (immediately after salary is credited)
    if (salaryExistsForCycle && cfg.monthlySavingsMinor > 0) {
      const savIdem = `monthly_savings:${cycleId}`;
      const inserted = await sql<{ id: number }>`
        insert into transactions (
          user_id, kind, amount_minor, currency, category, note, occurred_on, source,
          account, counterparty_account, direction, cycle_id, reference, idempotency_key
        )
        values (
          ${userId}, 'transfer', ${cfg.monthlySavingsMinor}, ${currency}, 'Savings', 'Monthly Savings',
          ${salDate}, 'auto', 'savings', 'main', 'credit', ${cycleId}, 'monthly_savings', ${savIdem}
        )
        on conflict (user_id, idempotency_key) where idempotency_key is not null do nothing
        returning id
      `;
      if (inserted.length > 0) {
        savingsTransfers += 1;
        await sql`
          update finance_cycles
          set savings_allocated_minor = ${cfg.monthlySavingsMinor}, savings_allocated_at = now()
          where user_id = ${userId} and cycle_id = ${cycleId}
        `;
        await distributeSavingsToGoals(
          sql,
          userId,
          cfg.monthlySavingsMinor,
          currency,
          "monthly_savings",
          cycleId,
          salDate,
          inserted[0].id,
          cfg.goalAllocationMode,
        );
      }
    }

    // 3. Automatic Monthly Investment Deduction (immediately after savings allocation)
    if (salaryExistsForCycle && cfg.monthlyInvestmentMinor > 0) {
      const invIdem = `monthly_investment:${cycleId}`;
      const inserted = await sql<{ id: number }>`
        insert into transactions (
          user_id, kind, amount_minor, currency, category, note, occurred_on, source,
          account, counterparty_account, direction, cycle_id, reference, idempotency_key
        )
        values (
          ${userId}, 'transfer', ${cfg.monthlyInvestmentMinor}, ${currency}, 'Investments', 'Monthly Investment',
          ${salDate}, 'auto', 'investments', 'main', 'credit', ${cycleId}, 'monthly_investment', ${invIdem}
        )
        on conflict (user_id, idempotency_key) where idempotency_key is not null do nothing
        returning id
      `;
      if (inserted.length > 0) {
        investmentTransfers += 1;
        await sql`
          update finance_cycles
          set investment_allocated_minor = ${cfg.monthlyInvestmentMinor}, investment_allocated_at = now()
          where user_id = ${userId} and cycle_id = ${cycleId}
        `;
      }
    }

    // 3b. User-defined other recurring allocations (Rent, Insurance, Family, etc.)
    if (salaryExistsForCycle) {
      const allocRows = await sql<Row>`
        select * from recurring_allocations
        where user_id = ${userId} and currency = ${currency} and enabled = true
        order by priority asc, id asc
      `;
      let totalOther = 0;
      for (const ar of allocRows) {
        const aId = num(ar.id);
        const aAmt = num(ar.amount_minor);
        if (aAmt <= 0) continue;
        const aIdem = `other_alloc:${cycleId}:${aId}`;
        const aDest = str(ar.destination_account) === "savings" || str(ar.destination_account) === "investments" ? str(ar.destination_account) : "savings";
        const inserted = await sql<{ id: number }>`
          insert into transactions (
            user_id, kind, amount_minor, currency, category, note, occurred_on, source,
            account, counterparty_account, direction, cycle_id, reference, idempotency_key
          )
          values (
            ${userId}, 'transfer', ${aAmt}, ${currency}, ${clip(str(ar.category), 40) || "Allocation"},
            ${clip(str(ar.name), 120) || "Recurring Allocation"}, ${salDate}, 'auto', ${aDest}, 'main', 'credit',
            ${cycleId}, 'other_allocation', ${aIdem}
          )
          on conflict (user_id, idempotency_key) where idempotency_key is not null do nothing
          returning id
        `;
        if (inserted.length > 0) {
          totalOther += aAmt;
          await logFinanceAudit(sql, userId, "auto_other_allocation", "transaction", inserted[0].id, `${str(ar.name)} (${cycleId})`, aAmt, currency);
        }
      }
      if (totalOther > 0) {
        await sql`
          update finance_cycles
          set other_allocated_minor = coalesce(other_allocated_minor, 0) + ${totalOther}
          where user_id = ${userId} and cycle_id = ${cycleId}
        `;
      }
    }

    // 4. Month-End Automatic Savings Transfer (only after month closes or explicit force on month-end)
    const shouldCloseMonth =
      (cfg.autoMonthEndTransfer && today > cycleEnd) ||
      isForcedMonthEnd;

    if (shouldCloseMonth) {
      const meIdem = `month_end_savings:${cycleId}`;
      const alreadySwept = await sql<{ n: number }>`
        select count(*)::int as n from transactions
        where user_id = ${userId} and idempotency_key = ${meIdem}
      `;
      if ((alreadySwept[0]?.n ?? 0) === 0) {
        const [txRows, billRows, budgetRows] = await Promise.all([
          sql<Row>`
            select *, occurred_on::text as occurred_on_text
            from transactions
            where user_id = ${userId} and currency = ${currency}
          `,
          sql<Row>`
            select *, next_due::text as next_due_text
            from bills where user_id = ${userId} and active = true and currency = ${currency}
          `,
          sql<Row>`
            select * from budgets where user_id = ${userId} and currency = ${currency} and month = ${cycleId}
          `,
        ]);
        const txns = txRows.map(mapTxnRow);
        const bills: Bill[] = billRows.map((b) => ({
          id: num(b.id),
          name: str(b.name),
          amountMinor: num(b.amount_minor),
          currency: str(b.currency),
          cadence: str(b.cadence),
          nextDue: dateText(b.next_due_text ?? b.next_due),
          category: str(b.category),
          active: bool(b.active),
          source: str(b.source),
          status: str(b.status) || "upcoming",
          paymentAccount: str(b.payment_account) || "main",
          lastPaidOn: dateText(b.last_paid_on) || null,
          reminderDays: num(b.reminder_days) || 3,
          notes: str(b.notes),
        }));
        const budgets: Budget[] = budgetRows.map((b) => ({
          id: num(b.id),
          category: str(b.category),
          amountMinor: num(b.amount_minor),
          currency: str(b.currency),
          month: str(b.month),
          warningPct: num(b.warning_pct) || 70,
          criticalPct: num(b.critical_pct) || 90,
        }));

        const summary = computeFinancialSummary({
          transactions: txns,
          budgets,
          bills,
          currency,
          month: cycleId,
          today: cycleEnd,
          emergencyReserveMinor: cfg.emergencyReserveMinor,
        });

        const transferMinor = summary.eligibleMonthEndTransferMinor;
        let txId: number | null = null;
        if (transferMinor > 0) {
          const inserted = await sql<{ id: number }>`
            insert into transactions (
              user_id, kind, amount_minor, currency, category, note, occurred_on, source,
              account, counterparty_account, direction, cycle_id, reference, idempotency_key
            )
            values (
              ${userId}, 'transfer', ${transferMinor}, ${currency}, 'Savings', 'Month-End Savings Transfer',
              ${cycleEnd}, 'auto', 'savings', 'main', 'credit', ${cycleId}, 'month_end_savings', ${meIdem}
            )
            on conflict (user_id, idempotency_key) where idempotency_key is not null do nothing
            returning id
          `;
          if (inserted.length > 0) {
            txId = inserted[0].id;
            monthEndTransfers += 1;
            await distributeSavingsToGoals(
              sql,
              userId,
              transferMinor,
              currency,
              "month_end_savings",
              cycleId,
              cycleEnd,
              txId,
              cfg.goalAllocationMode,
            );
          }
        }

        const closingBal = Math.max(0, summary.remainingBeforeMonthEndMinor - transferMinor);
        await sql`
          insert into finance_cycles (
            user_id, cycle_id, currency, other_allocated_minor, total_expenses_minor,
            month_end_transferred_minor, month_end_transferred_at, closing_balance_minor, status, detail
          )
          values (
            ${userId}, ${cycleId}, ${currency}, ${summary.otherAllocatedMinor}, ${summary.expenseMinor},
            ${transferMinor}, now(), ${closingBal}, 'closed', 'Month-end eligible balance swept to Savings'
          )
          on conflict (user_id, cycle_id) do update set
            other_allocated_minor = excluded.other_allocated_minor,
            total_expenses_minor = excluded.total_expenses_minor,
            month_end_transferred_minor = excluded.month_end_transferred_minor,
            month_end_transferred_at = now(),
            closing_balance_minor = excluded.closing_balance_minor,
            status = 'closed',
            detail = excluded.detail
        `;
        await logFinanceAudit(sql, userId, "month_end_close", "finance_cycle", cycleId, `Swept ${transferMinor} to Savings`, transferMinor, currency);
      }
    }
  }

  await reconcileFinanceAccounts(sql, userId, currency);
  return { ok: true, salaryCredits, savingsTransfers, investmentTransfers, monthEndTransfers };
}

export async function createSavingsGoal(
  sql: Sql,
  userId: string,
  input: {
    name: string;
    category?: string;
    description?: string;
    targetAmount: string;
    currentAmount?: string;
    currency?: string;
    targetDate?: string | null;
    priority?: string;
    allocationPct?: number;
  },
): Promise<Result<{ id: number }>> {
  const name = clip(input.name, 120);
  const currency = clip(input.currency, 8).toUpperCase() || "INR";
  const target = toMinor(input.targetAmount, currency);
  const current = input.currentAmount ? toMinor(input.currentAmount, currency) ?? 0 : 0;
  if (!name) return { ok: false, error: "Goal name is required." };
  if (!target || target <= 0) return { ok: false, error: "Enter a positive target amount." };
  const priority = input.priority === "high" || input.priority === "low" ? input.priority : "med";
  const allocationPct = Math.max(0, Math.min(100, Math.round(Number(input.allocationPct) || 0)));

  const rows = await sql<{ id: number }>`
    insert into savings_goals (
      user_id, name, category, description, target_amount_minor, current_amount_minor, currency,
      target_date, priority, status, allocation_pct
    )
    values (
      ${userId}, ${name}, ${clip(input.category, 40) || "Personal"}, ${clip(input.description, 400)}, ${target}, ${current}, ${currency},
      ${input.targetDate || null}, ${priority}, ${current >= target ? "completed" : "active"}, ${allocationPct}
    )
    returning id
  `;
  await logFinanceAudit(sql, userId, "create_savings_goal", "savings_goal", rows[0].id, name, target, currency);
  return { ok: true, id: rows[0].id };
}

export async function updateSavingsGoal(
  sql: Sql,
  userId: string,
  input: {
    id: number;
    name?: string;
    category?: string;
    description?: string;
    targetAmount?: string;
    currency?: string;
    targetDate?: string | null;
    priority?: string;
    status?: string;
    allocationPct?: number;
  },
): Promise<Result> {
  const rows = await sql<Row>`select * from savings_goals where id = ${input.id} and user_id = ${userId}`;
  const g = rows[0];
  if (!g) return { ok: false, error: "Savings goal not found." };
  const currency = clip(input.currency, 8).toUpperCase() || str(g.currency) || "INR";
  const target = input.targetAmount ? toMinor(input.targetAmount, currency) : num(g.target_amount_minor);
  if (!target || target <= 0) return { ok: false, error: "Enter a positive target amount." };
  const status = input.status === "paused" || input.status === "completed" || input.status === "active"
    ? input.status
    : str(g.status) || "active";
  const priority = input.priority === "high" || input.priority === "low" || input.priority === "med"
    ? input.priority
    : str(g.priority) || "med";
  const pct = input.allocationPct === undefined
    ? num(g.allocation_pct)
    : Math.max(0, Math.min(100, Math.round(Number(input.allocationPct) || 0)));

  await sql`
    update savings_goals
    set
      name = ${clip(input.name, 120) || str(g.name)},
      category = ${input.category !== undefined ? (clip(input.category, 40) || "Personal") : (str(g.category) || "Personal")},
      description = ${input.description !== undefined ? clip(input.description, 400) : str(g.description)},
      target_amount_minor = ${target},
      target_date = ${input.targetDate === undefined ? (g.target_date ?? null) : (input.targetDate || null)},
      priority = ${priority},
      status = ${status},
      allocation_pct = ${pct},
      updated_at = now()
    where id = ${input.id} and user_id = ${userId}
  `;
  return { ok: true };
}

export async function contributeToSavingsGoal(
  sql: Sql,
  userId: string,
  tz: string,
  input: {
    goalId: number;
    amount: string;
    note?: string;
    recordTransfer?: boolean;
  },
): Promise<Result> {
  const rows = await sql<Row>`select * from savings_goals where id = ${input.goalId} and user_id = ${userId}`;
  const g = rows[0];
  if (!g) return { ok: false, error: "Savings goal not found." };
  const currency = str(g.currency) || "INR";
  const minor = toMinor(input.amount, currency);
  if (!minor || minor <= 0) return { ok: false, error: "Enter a positive contribution amount." };
  const today = todayKey(tz);
  const cycleId = today.slice(0, 7);
  let txId: number | null = null;

  if (input.recordTransfer) {
    const txRows = await sql<{ id: number }>`
      insert into transactions (
        user_id, kind, amount_minor, currency, category, note, occurred_on, source,
        account, counterparty_account, direction, cycle_id, reference
      )
      values (
        ${userId}, 'transfer', ${minor}, ${currency}, 'Savings',
        ${clip(input.note, 200) || `Savings Goal: ${str(g.name)}`},
        ${today}, 'user', 'savings', 'main', 'credit', ${cycleId}, 'savings_manual'
      )
      returning id
    `;
    txId = txRows[0]?.id ?? null;
    await reconcileFinanceAccounts(sql, userId, currency);
  }

  await sql`
    insert into savings_goal_contributions (
      user_id, goal_id, amount_minor, currency, source, cycle_id, note, transaction_id, contributed_on
    )
    values (
      ${userId}, ${input.goalId}, ${minor}, ${currency}, 'manual', ${cycleId},
      ${clip(input.note, 240) || "Manual contribution"}, ${txId}, ${today}
    )
  `;

  await sql`
    update savings_goals
    set
      current_amount_minor = current_amount_minor + ${minor},
      status = case when current_amount_minor + ${minor} >= target_amount_minor and target_amount_minor > 0 then 'completed' else status end,
      updated_at = now()
    where id = ${input.goalId} and user_id = ${userId}
  `;
  return { ok: true };
}

export async function deleteSavingsGoal(sql: Sql, userId: string, id: number): Promise<Result> {
  await sql`delete from savings_goals where id = ${id} and user_id = ${userId}`;
  return { ok: true };
}
