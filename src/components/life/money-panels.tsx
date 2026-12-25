import {
  AlertCircle,
  CalendarClock,
  Check,
  CheckCircle2,
  Edit3,
  PauseCircle,
  PiggyBank,
  PlayCircle,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ConfirmAction, ConfirmButton } from "@/components/life/confirm-action";
import { Badge, Button, Card, Field, Modal, Select, TextArea, TextInput } from "@/components/life/ui";
import {
  assessPurchaseAffordability,
  contributeToSavingsGoal,
  createRecurringAllocation,
  createSavingsGoal,
  deleteRecurringAllocation,
  deleteSavingsGoal,
  runFinanceCycles,
  saveFinanceConfig,
  toggleRecurringAllocation,
  updateSavingsGoal,
} from "@/lib/lifeos/api";
import { computeSavingsGoalInsights, type FinancialSummary } from "@/lib/lifeos/finance";
import { CURRENCIES, formatMoney, toMinor } from "@/lib/lifeos/logic";
import { commit, useLife } from "@/lib/lifeos/store";
import type {
  FinanceConfig,
  FinanceCycle,
  PurchaseAssessment,
  RecurringAllocation,
  SavingsGoal,
  Txn,
} from "@/lib/lifeos/types";
import { cn } from "@/lib/utils";

function minorToInput(minor: number, currency: string): string {
  if (!minor) return "";
  return currency === "JPY" ? String(minor) : String(minor / 100);
}

export function SalaryDistributionCard({
  config,
  summary,
  cycles,
  allocations,
  transactions,
  month,
  locale,
}: {
  config: FinanceConfig;
  summary: FinancialSummary;
  cycles: FinanceCycle[];
  allocations: RecurringAllocation[];
  transactions: Txn[];
  month: string;
  locale: string;
}) {
  const [editing, setEditing] = useState(config.monthlySalaryMinor === 0);
  const [salary, setSalary] = useState(minorToInput(config.monthlySalaryMinor, config.currency));
  const [salaryDay, setSalaryDay] = useState(String(config.salaryDay || 1));
  const [salaryDesc, setSalaryDesc] = useState(config.salaryDescription || "Salary");
  const [currency, setCurrency] = useState(config.currency || "INR");
  const [dest, setDest] = useState(config.destinationAccount || "main");
  const [autoSalary, setAutoSalary] = useState(config.autoSalaryEnabled);
  const [savings, setSavings] = useState(minorToInput(config.monthlySavingsMinor, config.currency));
  const [investment, setInvestment] = useState(minorToInput(config.monthlyInvestmentMinor, config.currency));
  const [reserve, setReserve] = useState(minorToInput(config.emergencyReserveMinor, config.currency));
  const [autoMonthEnd, setAutoMonthEnd] = useState(config.autoMonthEndTransfer);
  const [goalMode, setGoalMode] = useState(config.goalAllocationMode || "priority");
  const [running, setRunning] = useState(false);

  const [allocModal, setAllocModal] = useState(false);
  const [newAlloc, setNewAlloc] = useState({ name: "", category: "Rent", amount: "", destinationAccount: "savings" });
  const [inspectCycle, setInspectCycle] = useState<FinanceCycle | null>(null);

  useEffect(() => {
    setSalary(minorToInput(config.monthlySalaryMinor, config.currency));
    setSalaryDay(String(config.salaryDay || 1));
    setSalaryDesc(config.salaryDescription || "Salary");
    setCurrency(config.currency || "INR");
    setDest(config.destinationAccount || "main");
    setAutoSalary(config.autoSalaryEnabled);
    setSavings(minorToInput(config.monthlySavingsMinor, config.currency));
    setInvestment(minorToInput(config.monthlyInvestmentMinor, config.currency));
    setReserve(minorToInput(config.emergencyReserveMinor, config.currency));
    setAutoMonthEnd(config.autoMonthEndTransfer);
    setGoalMode(config.goalAllocationMode || "priority");
  }, [config]);

  const fmt = (m: number, cur = config.currency) => formatMoney(m, cur, locale);
  const currentCycle = cycles.find((c) => c.cycleId === month);
  const configuredOtherTotal = allocations.filter((a) => a.enabled).reduce((s, a) => s + a.amountMinor, 0);

  const cfgRemaining = Math.max(
    0,
    config.monthlySalaryMinor - config.monthlySavingsMinor - config.monthlyInvestmentMinor - configuredOtherTotal,
  );

  const isClosed = currentCycle?.status === "closed";

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const ok = await commit(
      () =>
        saveFinanceConfig({
          data: {
            monthlySalary: salary || "0",
            salaryDay: Number(salaryDay) || 1,
            salaryDescription: salaryDesc.trim() || "Salary",
            effectiveFromCycle: isClosed ? "" : month,
            currency,
            destinationAccount: dest,
            autoSalaryEnabled: autoSalary,
            monthlySavings: savings || "0",
            monthlyInvestment: investment || "0",
            emergencyReserve: reserve || "0",
            autoMonthEndTransfer: autoMonthEnd,
            goalAllocationMode: goalMode,
          },
        }),
      "Salary & automation settings saved",
    );
    if (ok) setEditing(false);
  }

  async function triggerRun(opts?: { forceSalaryCycle?: string; forceMonthEndCycle?: string }, label = "Processed monthly cycles") {
    setRunning(true);
    try {
      const res = await runFinanceCycles({ data: opts ?? {} });
      await useLife.getState().refresh();
      const parts: string[] = [];
      if (res.salaryCredits) parts.push(`${res.salaryCredits} salary credit(s)`);
      if (res.savingsTransfers) parts.push(`${res.savingsTransfers} savings transfer(s)`);
      if (res.investmentTransfers) parts.push(`${res.investmentTransfers} investment allocation(s)`);
      if (res.monthEndTransfers) parts.push(`${res.monthEndTransfers} month-end transfer(s)`);
      toast.success(parts.length ? `${label}: ${parts.join(", ")}` : "All cycles are already up to date (no duplicates created).");
    } catch {
      toast.error("Could not process monthly cycle right now.");
    } finally {
      setRunning(false);
    }
  }

  const cycleTx = inspectCycle
    ? transactions.filter((t) => t.cycleId === inspectCycle.cycleId || t.occurredOn.startsWith(inspectCycle.cycleId))
    : [];

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-accent">Automated Monthly Flow</p>
          <h2 className="mt-1 font-display text-2xl">Monthly Salary Distribution</h2>
          <p className="mt-0.5 text-xs text-muted">
            Day {config.salaryDay} · {config.currency} · {config.autoSalaryEnabled ? "Auto-credit enabled" : "Manual trigger"} ·{" "}
            {config.autoMonthEndTransfer ? "Month-end sweep on" : "Month-end sweep off"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" intent="quiet" disabled={running} onClick={() => void triggerRun()}>
            <RefreshCw className={cn("size-3.5", running && "animate-spin")} />
            Process due
          </Button>
          {config.monthlySalaryMinor > 0 && !currentCycle?.salaryCreditedAt ? (
            <Button
              size="sm"
              intent="quiet"
              disabled={running}
              onClick={() => void triggerRun({ forceSalaryCycle: month }, `Credited ${month}`)}
            >
              <CalendarClock className="size-3.5 text-good" />
              Credit {month} now
            </Button>
          ) : null}
          {!currentCycle?.monthEndTransferredAt && summary.eligibleMonthEndTransferMinor > 0 ? (
            <ConfirmAction
              title={`Close ${month} and sweep unspent balance?`}
              description={`Transfers ${fmt(summary.eligibleMonthEndTransferMinor)} eligible unspent balance (excluding upcoming bills and emergency reserve) to your Savings Account.`}
              confirmLabel="Sweep to Savings"
              trigger={
                <Button size="sm" intent="quiet" disabled={running}>
                  <PiggyBank className="size-3.5 text-accent" />
                  Close month
                </Button>
              }
              onConfirm={async () => {
                await triggerRun({ forceMonthEndCycle: month }, `Closed ${month}`);
                return true;
              }}
            />
          ) : null}
          <Button size="sm" intent={editing ? "ghost" : "primary"} onClick={() => setEditing((v) => !v)}>
            {editing ? "Close" : "Configure"}
          </Button>
        </div>
      </div>

      {/* Distribution breakdown matching §2.6 */}
      <div className="mt-4 grid gap-4 lg:grid-cols-[1.15fr_1fr]">
        <div className="rounded-2xl border border-line bg-paper/70 p-4">
          <div className="flex items-baseline justify-between gap-2">
            <div>
              <p className="text-xs text-muted">Credited to Recorded Income ({month})</p>
              <p className="num mt-0.5 font-display text-3xl text-good">
                {fmt(isClosed ? currentCycle!.salaryCreditedMinor : (summary.salaryIncomeMinor || config.monthlySalaryMinor))}
              </p>
              <p className="text-[11px] text-muted">
                {summary.salaryIncomeMinor > 0
                  ? `Recorded in ledger as ${config.salaryDescription || "Salary"}`
                  : config.monthlySalaryMinor > 0
                    ? `Configured target · credits on day ${config.salaryDay}`
                    : "Configure your salary to automate monthly credits"}
              </p>
            </div>
            {isClosed ? (
              <Badge tone="good"><CheckCircle2 className="size-3" /> Month closed</Badge>
            ) : currentCycle?.salaryCreditedAt ? (
              <Badge tone="accent">Salary credited</Badge>
            ) : (
              <Badge tone="neutral">Pending</Badge>
            )}
          </div>

          <div className="mt-4 space-y-2 border-t border-line pt-3 text-sm">
            <Row label="Salary credited" value={fmt(isClosed ? currentCycle!.salaryCreditedMinor : summary.salaryIncomeMinor)} />
            <Row
              label="Savings Account allocation"
              value={`−${fmt(isClosed ? currentCycle!.savingsAllocatedMinor : summary.savingsAllocatedMinor)}`}
              tone="good"
            />
            <Row
              label="Investment allocation"
              value={`−${fmt(isClosed ? currentCycle!.investmentAllocatedMinor : summary.investmentAllocatedMinor)}`}
              tone="good"
            />
            <Row
              label="Other recurring allocations"
              value={`−${fmt(isClosed ? currentCycle!.otherAllocatedMinor : summary.otherAllocatedMinor)}`}
            />
            <Row
              label="Available before expenses"
              value={fmt(
                isClosed
                  ? Math.max(0, currentCycle!.salaryCreditedMinor - currentCycle!.savingsAllocatedMinor - currentCycle!.investmentAllocatedMinor - currentCycle!.otherAllocatedMinor)
                  : summary.salaryIncomeMinor > 0
                    ? summary.salaryIncomeMinor - summary.savingsAllocatedMinor - summary.investmentAllocatedMinor - summary.otherAllocatedMinor
                    : cfgRemaining,
              )}
              bold
            />
          </div>

          <div className="mt-3 space-y-2 border-t border-line pt-3 text-sm">
            <Row label="Other recorded expenses (net)" value={`−${fmt(isClosed ? currentCycle!.totalExpensesMinor : summary.expenseMinor)}`} />
            <Row label="Upcoming bills & emergency reserve" value={`−${fmt(summary.upcomingBillsMinor + summary.emergencyReserveMinor)}`} />
            <Row
              label={isClosed ? "Transferred to Savings at month-end" : "Eligible month-end sweep"}
              value={fmt(isClosed ? currentCycle!.monthEndTransferredMinor : summary.eligibleMonthEndTransferMinor)}
              tone="good"
            />
          </div>

          <div className="mt-3 flex items-center justify-between border-t border-line pt-3">
            <div>
              <p className="text-sm font-semibold">Total savings added ({month})</p>
              <p className="text-[11px] text-muted">
                {fmt(isClosed ? currentCycle!.savingsAllocatedMinor : summary.savingsAllocatedMinor)} monthly +{" "}
                {fmt(isClosed ? currentCycle!.monthEndTransferredMinor : summary.monthEndSavingsMinor)} month-end
              </p>
            </div>
            <p className="num font-display text-2xl text-good">
              {fmt(
                isClosed
                  ? currentCycle!.savingsAllocatedMinor + currentCycle!.monthEndTransferredMinor
                  : summary.totalSavingsAddedThisMonthMinor,
              )}
            </p>
          </div>
        </div>

        {/* Editable config form OR Cycle History + Other Recurring Allocations */}
        {editing ? (
          <form onSubmit={(e) => void save(e)} className="grid gap-3 rounded-2xl border border-line bg-card p-4 sm:grid-cols-2">
            <p className="text-[11px] text-muted sm:col-span-2">
              {isClosed
                ? `${month} is already closed. Changes apply starting next cycle — closed history is never recalculated.`
                : "Changes apply to uncredited current cycles and all future monthly cycles."}
            </p>
            <Field label={`Monthly salary (${currency})`}>
              <TextInput value={salary} onChange={(e) => setSalary(e.target.value)} inputMode="decimal" placeholder="50000" />
            </Field>
            <Field label="Salary day (1–31)">
              <TextInput type="number" min={1} max={31} value={salaryDay} onChange={(e) => setSalaryDay(e.target.value)} />
            </Field>
            <Field label="Salary description">
              <TextInput value={salaryDesc} onChange={(e) => setSalaryDesc(e.target.value)} placeholder="Salary" />
            </Field>
            <Field label="Currency">
              <Select value={currency} onChange={(e) => setCurrency(e.target.value)}>
                {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </Select>
            </Field>
            <Field label="Monthly savings">
              <TextInput value={savings} onChange={(e) => setSavings(e.target.value)} inputMode="decimal" placeholder="10000" />
            </Field>
            <Field label="Monthly investments">
              <TextInput value={investment} onChange={(e) => setInvestment(e.target.value)} inputMode="decimal" placeholder="5000" />
            </Field>
            <Field label="Emergency reserve (protected)">
              <TextInput value={reserve} onChange={(e) => setReserve(e.target.value)} inputMode="decimal" placeholder="0" />
            </Field>
            <Field label="Destination account">
              <Select value={dest} onChange={(e) => setDest(e.target.value)}>
                <option value="main">Main Available Account</option>
                <option value="savings">Savings Account</option>
              </Select>
            </Field>
            <Field label="Goal auto-split rule">
              <Select value={goalMode} onChange={(e) => setGoalMode(e.target.value as "priority" | "percent" | "equal")}>
                <option value="priority">By priority (High → Low)</option>
                <option value="percent">By allocation %</option>
                <option value="equal">Split equally</option>
              </Select>
            </Field>
            <label className="flex items-center gap-2 text-xs text-ink sm:col-span-2">
              <input type="checkbox" checked={autoSalary} onChange={(e) => setAutoSalary(e.target.checked)} className="accent-accent" />
              Automatically credit salary & run deductions on salary day
            </label>
            <label className="flex items-center gap-2 text-xs text-ink sm:col-span-2">
              <input type="checkbox" checked={autoMonthEnd} onChange={(e) => setAutoMonthEnd(e.target.checked)} className="accent-accent" />
              Automatically transfer eligible unspent balance to Savings at month-end
            </label>
            <div className="sm:col-span-2 flex justify-end gap-2">
              <Button type="button" intent="ghost" onClick={() => setEditing(false)}>Cancel</Button>
              <Button type="submit" intent="primary">Save configuration</Button>
            </div>
          </form>
        ) : (
          <div className="space-y-3">
            {/* Cycle History */}
            <div className="rounded-2xl border border-line bg-paper/50 p-4">
              <h3 className="text-xs font-medium uppercase tracking-[0.14em] text-muted">Cycle History</h3>
              {cycles.length === 0 ? (
                <p className="mt-2.5 text-xs text-muted">
                  No automated cycles recorded yet. Save your salary configuration or click <strong>Process due</strong>.
                </p>
              ) : (
                <ul className="mt-2.5 space-y-2 text-xs">
                  {cycles.slice(0, 5).map((c) => (
                    <li key={c.cycleId}>
                      <button
                        type="button"
                        onClick={() => setInspectCycle(c)}
                        className="w-full rounded-xl bg-card p-3 text-start shadow-xs transition-colors hover:bg-paper"
                      >
                        <div className="flex items-center justify-between">
                          <span className="num font-semibold">{c.cycleId}</span>
                          <Badge tone={c.status === "closed" ? "good" : "accent"}>{c.status}</Badge>
                        </div>
                        <div className="mt-1.5 grid grid-cols-2 gap-1 text-[11px] text-muted">
                          <span>Salary: <strong className="num text-ink">{fmt(c.salaryCreditedMinor, c.currency)}</strong></span>
                          <span>Savings: <strong className="num text-ink">{fmt(c.savingsAllocatedMinor, c.currency)}</strong></span>
                          <span>Invest: <strong className="num text-ink">{fmt(c.investmentAllocatedMinor, c.currency)}</strong></span>
                          <span>Month-end: <strong className="num text-good">{fmt(c.monthEndTransferredMinor, c.currency)}</strong></span>
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Other Recurring Allocations */}
            <div className="rounded-2xl border border-line bg-paper/50 p-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-medium uppercase tracking-[0.14em] text-muted">Other Recurring Allocations</h3>
                <Button size="sm" intent="quiet" onClick={() => setAllocModal(true)}><Plus className="size-3" /> Add</Button>
              </div>
              {allocations.length === 0 ? (
                <p className="mt-2 text-xs text-muted">Optional fixed reserves like Rent, Insurance, Education, or Family expenses.</p>
              ) : (
                <ul className="mt-2 space-y-1.5 text-xs">
                  {allocations.map((a) => (
                    <li key={a.id} className="flex items-center justify-between gap-2 rounded-lg bg-card px-2.5 py-2">
                      <span className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={a.enabled}
                          onChange={(e) => void commit(() => toggleRecurringAllocation({ data: { id: a.id, enabled: e.target.checked } }))}
                          className="accent-accent"
                        />
                        <span className={cn("font-medium", !a.enabled && "text-muted line-through")}>{a.name}</span>
                        <Badge tone="neutral">{a.destinationAccount}</Badge>
                      </span>
                      <span className="flex items-center gap-2">
                        <span className="num font-medium">{fmt(a.amountMinor, a.currency)}</span>
                        <ConfirmButton size="sm" intent="ghost" confirmTitle="Delete allocation?" onConfirm={() => commit(() => deleteRecurringAllocation({ data: { id: a.id } }), "Removed")}>
                          <Trash2 className="size-3" />
                        </ConfirmButton>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Add Recurring Allocation Modal */}
      <Modal open={allocModal} onClose={() => setAllocModal(false)} title="Add recurring allocation">
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void commit(
              () => createRecurringAllocation({ data: { ...newAlloc, currency: config.currency } }),
              "Allocation added",
            ).then((ok) => {
              if (ok) {
                setAllocModal(false);
                setNewAlloc({ name: "", category: "Rent", amount: "", destinationAccount: "savings" });
              }
            });
          }}
        >
          <Field label="Name"><TextInput value={newAlloc.name} onChange={(e) => setNewAlloc({ ...newAlloc, name: e.target.value })} placeholder="Rent Reserve" /></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Category"><TextInput value={newAlloc.category} onChange={(e) => setNewAlloc({ ...newAlloc, category: e.target.value })} placeholder="Rent / Insurance / Family" /></Field>
            <Field label={`Amount (${config.currency})`}><TextInput value={newAlloc.amount} onChange={(e) => setNewAlloc({ ...newAlloc, amount: e.target.value })} inputMode="decimal" placeholder="5000" /></Field>
          </div>
          <Field label="Destination account">
            <Select value={newAlloc.destinationAccount} onChange={(e) => setNewAlloc({ ...newAlloc, destinationAccount: e.target.value })}>
              <option value="savings">Savings Account</option>
              <option value="investments">Investments Account</option>
              <option value="main">Main Reserved</option>
            </Select>
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" intent="ghost" onClick={() => setAllocModal(false)}>Cancel</Button>
            <Button type="submit" intent="primary">Add allocation</Button>
          </div>
        </form>
      </Modal>

      {/* Cycle Breakdown Modal */}
      <Modal open={Boolean(inspectCycle)} onClose={() => setInspectCycle(null)} title={`Cycle ${inspectCycle?.cycleId || ""} breakdown`}>
        {inspectCycle ? (
          <div className="space-y-3 text-sm">
            <div className="grid grid-cols-2 gap-2 rounded-xl bg-paper p-3 text-xs">
              <span>Salary credited: <strong className="num text-good">{fmt(inspectCycle.salaryCreditedMinor, inspectCycle.currency)}</strong></span>
              <span>Savings allocated: <strong className="num">{fmt(inspectCycle.savingsAllocatedMinor, inspectCycle.currency)}</strong></span>
              <span>Investments: <strong className="num">{fmt(inspectCycle.investmentAllocatedMinor, inspectCycle.currency)}</strong></span>
              <span>Other allocations: <strong className="num">{fmt(inspectCycle.otherAllocatedMinor, inspectCycle.currency)}</strong></span>
              <span>Expenses: <strong className="num">{fmt(inspectCycle.totalExpensesMinor, inspectCycle.currency)}</strong></span>
              <span>Month-end sweep: <strong className="num text-good">{fmt(inspectCycle.monthEndTransferredMinor, inspectCycle.currency)}</strong></span>
              <span>Closing balance: <strong className="num">{fmt(inspectCycle.closingBalanceMinor, inspectCycle.currency)}</strong></span>
              <span>Status: <Badge tone={inspectCycle.status === "closed" ? "good" : "accent"}>{inspectCycle.status}</Badge></span>
            </div>
            <p className="text-xs font-medium text-muted">Transactions in this cycle ({cycleTx.length})</p>
            <ul className="max-h-60 space-y-1.5 overflow-y-auto text-xs">
              {cycleTx.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-2 rounded-lg bg-paper/70 px-3 py-2">
                  <span><span className="num text-muted">{t.occurredOn}</span> · {t.note || t.category}</span>
                  <span className={cn("num font-medium", t.kind === "income" ? "text-good" : "")}>
                    {t.kind === "expense" ? "−" : t.kind === "transfer" ? "→ " : "+"}{fmt(t.amountMinor, t.currency)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </Modal>
    </Card>
  );
}

function Row({ label, value, tone, bold }: { label: string; value: string; tone?: "good"; bold?: boolean }) {
  return (
    <div className={cn("flex items-center justify-between gap-2", bold && "font-semibold")}>
      <span className={cn(tone === "good" ? "text-good" : "text-muted", bold && "text-ink")}>{label}</span>
      <span className={cn("num", tone === "good" && "text-good", bold && "text-ink")}>{value}</span>
    </div>
  );
}

export function PurchaseNecessityCard({
  summary,
  currency,
  locale,
}: {
  summary: FinancialSummary;
  currency: string;
  locale: string;
}) {
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState("Electronics");
  const [description, setDescription] = useState("");
  const [deadline, setDeadline] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<PurchaseAssessment | null>(null);

  const minor = toMinor(amount, currency);
  const liveRemaining = minor !== null && minor > 0 ? summary.safeToSpendMinor - minor : null;
  const fmt = (m: number) => formatMoney(m, currency, locale);

  async function evaluate(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !minor || minor <= 0) {
      toast.error("Enter a purchase name and positive amount.");
      return;
    }
    setBusy(true);
    try {
      const res = await assessPurchaseAffordability({
        data: { name: name.trim(), amount, category, description, deadline },
      });
      if (!res.ok) toast.error(res.error);
      else setResult(res.assessment);
    } catch {
      toast.error("Sorry, I'm temporarily unavailable. Please try again later.");
    } finally {
      setBusy(false);
    }
  }

  const toneForVerdict = (v: PurchaseAssessment["verdict"]) => {
    if (v === "necessary_and_affordable") return "good" as const;
    if (v === "necessary_but_unaffordable" || v === "unaffordable") return "danger" as const;
    return "warn" as const;
  };

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-2xl">Purchase Affordability & Necessity Check</h2>
          <p className="mt-0.5 text-xs text-muted">
            Deterministic math decides affordability; AI evaluates timing, urgency, and whether you truly need it now.
          </p>
        </div>
        <Badge tone="good"><ShieldCheck className="size-3" /> Safe-to-spend: {fmt(summary.safeToSpendMinor)}</Badge>
      </div>

      <form onSubmit={(e) => void evaluate(e)} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Field label="Purchase name"><TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder="New Laptop" /></Field>
        <Field label={`Amount (${currency})`}><TextInput value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder="15000" /></Field>
        <Field label="Category"><TextInput value={category} onChange={(e) => setCategory(e.target.value)} placeholder="Electronics" /></Field>
        <Field label="Target date (optional)"><TextInput type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} /></Field>
        <div className="flex items-end">
          <Button type="submit" intent="primary" disabled={busy} className="w-full">
            <Sparkles className="size-4" />
            {busy ? "Checking…" : "Check"}
          </Button>
        </div>
        <div className="sm:col-span-2 lg:col-span-5">
          <Field label="Why are you considering it? (optional)">
            <TextInput value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Work laptop battery died / upgrade for study / weekend treat…" />
          </Field>
        </div>
      </form>

      {liveRemaining !== null && !result ? (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
          <Badge tone={liveRemaining >= 0 ? "good" : "danger"}>
            {liveRemaining >= 0 ? "Fits safe-to-spend" : "Exceeds safe-to-spend"} · {fmt(Math.abs(liveRemaining))} {liveRemaining >= 0 ? "remaining" : "shortfall"}
          </Badge>
          <span className="text-muted">Click Check for full necessity analysis & alternatives.</span>
        </div>
      ) : null}

      {result ? (
        <div className="mt-4 rounded-2xl border border-line bg-paper/70 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={toneForVerdict(result.verdict)} className="px-3 py-1 text-xs">{result.verdictLabel}</Badge>
              <Badge tone={result.affordable ? "good" : "danger"}>{result.affordable ? "Affordable" : "Unaffordable"}</Badge>
              <Badge tone={result.necessary ? "accent" : "neutral"}>{result.necessary ? "Necessary" : "Optional"}</Badge>
              <Badge tone={result.goodTimeNow ? "good" : "warn"}>{result.goodTimeNow ? "Good time now" : "Consider waiting"}</Badge>
            </div>
            {!result.aiAvailable ? (
              <span className="text-[11px] text-muted">Deterministic assessment (commentary temporarily unavailable)</span>
            ) : null}
          </div>

          <p className="mt-3 text-sm leading-relaxed text-ink">{result.recommendation}</p>
          <div className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
            <div className="rounded-xl bg-card p-3">
              <p className="font-semibold text-ink">Timing & Waiting Advice</p>
              <p className="mt-1 text-muted">{result.waitingAdvice}</p>
            </div>
            <div className="rounded-xl bg-card p-3">
              <p className="font-semibold text-ink">Lower-Cost Alternative</p>
              <p className="mt-1 text-muted">{result.alternativeSuggestion}</p>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2 border-t border-line pt-3 text-[11px] sm:grid-cols-4">
            <span>Income: <strong className="num">{fmt(result.deterministic.incomeMinor)}</strong></span>
            <span>Savings + Inv: <strong className="num">{fmt(result.deterministic.savingsAllocatedMinor + result.deterministic.investmentAllocatedMinor)}</strong></span>
            <span>Expenses + Bills: <strong className="num">{fmt(result.deterministic.expenseMinor + result.deterministic.upcomingBillsMinor)}</strong></span>
            <span className={result.deterministic.remainingAfterMinor >= 0 ? "text-good" : "text-danger"}>
              After purchase: <strong className="num">{fmt(result.deterministic.remainingAfterMinor)}</strong>
            </span>
          </div>
          {result.deterministic.impactsBills || result.deterministic.impactsReserve ? (
            <p className="mt-2 flex items-center gap-1.5 text-xs text-danger">
              <AlertCircle className="size-3.5" />
              {result.deterministic.impactsBills
                ? "This purchase would cut into money reserved for upcoming bills."
                : "This purchase would cut into your protected emergency reserve."}
            </p>
          ) : null}
        </div>
      ) : null}
    </Card>
  );
}

export function SavingsGoalsPanel({
  goals,
  monthlySavingsCapacityMinor,
  today,
  currency,
  locale,
}: {
  goals: SavingsGoal[];
  monthlySavingsCapacityMinor: number;
  today: string;
  currency: string;
  locale: string;
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<SavingsGoal | null>(null);
  const [contribGoal, setContribGoal] = useState<SavingsGoal | null>(null);
  const [contribAmount, setContribAmount] = useState("");
  const [contribNote, setContribNote] = useState("");
  const [recordTransfer, setRecordTransfer] = useState(false);
  const [historyGoalId, setHistoryGoalId] = useState<number | null>(null);
  const [form, setForm] = useState({
    name: "",
    category: "Personal",
    targetAmount: "",
    currentAmount: "",
    targetDate: "",
    priority: "med",
    allocationPct: "0",
    description: "",
  });

  const fmt = (m: number, cur = currency) => formatMoney(m, cur, locale);
  const totalPct = goals.filter((g) => g.status === "active").reduce((s, g) => s + g.allocationPct, 0);

  function openNew() {
    setEditingGoal(null);
    setForm({ name: "", category: "Personal", targetAmount: "", currentAmount: "", targetDate: "", priority: "med", allocationPct: "0", description: "" });
    setModalOpen(true);
  }

  function openEdit(g: SavingsGoal) {
    setEditingGoal(g);
    setForm({
      name: g.name,
      category: g.category || "Personal",
      targetAmount: minorToInput(g.targetAmountMinor, g.currency),
      currentAmount: minorToInput(g.currentAmountMinor, g.currency),
      targetDate: g.targetDate || "",
      priority: g.priority,
      allocationPct: String(g.allocationPct || 0),
      description: g.description || "",
    });
    setModalOpen(true);
  }

  async function saveGoalForm(e: React.FormEvent) {
    e.preventDefault();
    const ok = await commit(
      () =>
        editingGoal
          ? updateSavingsGoal({
              data: {
                id: editingGoal.id,
                name: form.name,
                category: form.category,
                description: form.description,
                targetAmount: form.targetAmount,
                currency: editingGoal.currency,
                targetDate: form.targetDate || null,
                priority: form.priority,
                allocationPct: Number(form.allocationPct) || 0,
              },
            })
          : createSavingsGoal({
              data: {
                ...form,
                currency,
                targetDate: form.targetDate || null,
                allocationPct: Number(form.allocationPct) || 0,
              },
            }),
      editingGoal ? "Savings goal updated" : "Savings goal created",
    );
    if (ok) {
      setModalOpen(false);
      setEditingGoal(null);
    }
  }

  async function submitContribution(e: React.FormEvent) {
    e.preventDefault();
    if (!contribGoal) return;
    const ok = await commit(
      () =>
        contributeToSavingsGoal({
          data: {
            goalId: contribGoal.id,
            amount: contribAmount,
            note: contribNote,
            recordTransfer,
          },
        }),
      "Contribution added to goal",
    );
    if (ok) {
      setContribGoal(null);
      setContribAmount("");
      setContribNote("");
      setRecordTransfer(false);
    }
  }

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl">Savings Goals</h2>
          <p className="mt-0.5 text-xs text-muted">
            Track targets like Emergency Fund, Laptop, or Vacation. Active allocation total: <strong className={cn("num", totalPct > 100 && "text-danger")}>{totalPct}%</strong>
          </p>
        </div>
        <Button intent="primary" size="sm" onClick={openNew}>
          <Plus className="size-4" />
          New goal
        </Button>
      </div>

      {goals.length === 0 ? (
        <p className="mt-4 rounded-xl bg-paper/60 p-4 text-xs text-muted">
          No savings goals yet. Create a goal like <strong>Emergency Fund — {fmt(currency === "INR" ? 10_000_000 : 500_000)}</strong> to automatically distribute monthly savings without double-counting.
        </p>
      ) : (
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {goals.map((g) => {
            const ins = computeSavingsGoalInsights(g, monthlySavingsCapacityMinor, today);
            return (
              <div key={g.id} className={cn("rounded-2xl border border-line bg-paper/70 p-4", g.status === "completed" && "is-done-card")}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h3 className="font-semibold text-ink">{g.name}</h3>
                      <Badge tone="neutral">{g.category || "Personal"}</Badge>
                      <Badge tone={g.status === "completed" ? "good" : g.status === "paused" ? "warn" : "neutral"}>{g.status}</Badge>
                      <Badge tone={g.priority === "high" ? "danger" : "neutral"}>{g.priority}</Badge>
                      {g.allocationPct > 0 ? <Badge tone="accent" className="num">{g.allocationPct}% split</Badge> : null}
                    </div>
                    {g.description ? <p className="mt-0.5 text-xs text-muted">{g.description}</p> : null}
                  </div>
                  <span className="num font-display text-xl text-good">{Math.min(100, g.progressPct)}%</span>
                </div>

                <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-line">
                  <div
                    className={cn("h-full rounded-full transition-[width] duration-700 ease-out", g.status === "completed" ? "bg-good" : "bg-accent")}
                    style={{ width: `${Math.min(100, g.progressPct)}%` }}
                  />
                </div>

                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                  <span className="num">
                    <strong className="text-ink">{fmt(g.currentAmountMinor, g.currency)}</strong> / {fmt(g.targetAmountMinor, g.currency)}
                  </span>
                  <span className="num">{fmt(g.remainingMinor, g.currency)} left{g.targetDate ? ` · target ${g.targetDate}` : ""}</span>
                </div>

                {g.status !== "completed" && (ins.monthlyNeededMinor || ins.expectedCompletionCycle) ? (
                  <p className="mt-2 rounded-lg bg-card px-2.5 py-1.5 text-[11px] text-muted">
                    {ins.monthlyNeededMinor ? <>Need <strong className="num text-ink">{fmt(ins.monthlyNeededMinor, g.currency)}/mo</strong> for target date. </> : null}
                    {ins.expectedCompletionCycle ? <>At current pace: <strong className="num text-ink">{ins.expectedCompletionCycle}</strong>. </> : null}
                    {ins.realistic === false ? <span className="text-warn">Stretch target — consider adding income or extending the date.</span> : null}
                    {ins.realistic === true ? <span className="text-good">On track.</span> : null}
                  </p>
                ) : null}

                <div className="mt-3 flex flex-wrap gap-1.5">
                  {g.status !== "completed" ? (
                    <Button size="sm" intent="quiet" onClick={() => setContribGoal(g)}>
                      <Plus className="size-3.5" /> Add contribution
                    </Button>
                  ) : null}
                  <Button size="sm" intent="ghost" onClick={() => openEdit(g)}>
                    <Edit3 className="size-3.5" /> Edit
                  </Button>
                  <Button
                    size="sm"
                    intent="ghost"
                    onClick={() =>
                      void commit(
                        () => updateSavingsGoal({ data: { id: g.id, status: g.status === "paused" ? "active" : "paused" } }),
                        g.status === "paused" ? "Goal resumed" : "Goal paused",
                      )
                    }
                  >
                    {g.status === "paused" ? <PlayCircle className="size-3.5" /> : <PauseCircle className="size-3.5" />}
                    {g.status === "paused" ? "Resume" : "Pause"}
                  </Button>
                  {g.status !== "completed" ? (
                    <Button
                      size="sm"
                      intent="ghost"
                      onClick={() => void commit(() => updateSavingsGoal({ data: { id: g.id, status: "completed" } }), "Goal marked complete")}
                    >
                      <Check className="size-3.5 text-good" /> Complete
                    </Button>
                  ) : null}
                  <Button size="sm" intent="ghost" onClick={() => setHistoryGoalId(historyGoalId === g.id ? null : g.id)}>
                    History ({g.contributions.length})
                  </Button>
                  <ConfirmButton size="sm" intent="ghost" confirmTitle="Delete savings goal?" onConfirm={() => commit(() => deleteSavingsGoal({ data: { id: g.id } }), "Goal deleted")}>
                    <Trash2 className="size-3.5" />
                  </ConfirmButton>
                </div>

                {historyGoalId === g.id ? (
                  <ul className="mt-3 space-y-1.5 border-t border-line pt-2.5 text-xs">
                    {g.contributions.length === 0 ? (
                      <li className="text-muted">No contributions yet.</li>
                    ) : (
                      g.contributions.slice(0, 8).map((c) => (
                        <li key={c.id} className="flex items-center justify-between gap-2">
                          <span className="text-muted">
                            <span className="num">{c.contributedOn}</span> · {c.note || c.source}
                          </span>
                          <span className="num font-medium text-good">+{fmt(c.amountMinor, c.currency)}</span>
                        </li>
                      ))
                    )}
                  </ul>
                ) : null}
              </div>
            );
          })}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editingGoal ? "Edit savings goal" : "Create savings goal"}>
        <form onSubmit={(e) => void saveGoalForm(e)} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Goal name"><TextInput value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Emergency Fund" /></Field>
            <Field label="Category"><TextInput value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} placeholder="Emergency / Electronics / Travel" /></Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={`Target (${currency})`}><TextInput value={form.targetAmount} onChange={(e) => setForm({ ...form, targetAmount: e.target.value })} inputMode="decimal" placeholder="100000" /></Field>
            {!editingGoal ? (
              <Field label="Already saved (optional)"><TextInput value={form.currentAmount} onChange={(e) => setForm({ ...form, currentAmount: e.target.value })} inputMode="decimal" placeholder="0" /></Field>
            ) : (
              <Field label="Target date"><TextInput type="date" value={form.targetDate} onChange={(e) => setForm({ ...form, targetDate: e.target.value })} /></Field>
            )}
            {!editingGoal ? (
              <Field label="Target date"><TextInput type="date" value={form.targetDate} onChange={(e) => setForm({ ...form, targetDate: e.target.value })} /></Field>
            ) : null}
            <Field label="Priority">
              <Select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
                <option value="high">High</option>
                <option value="med">Medium</option>
                <option value="low">Low</option>
              </Select>
            </Field>
          </div>
          <Field label="Auto-allocation % (used when split mode is 'By allocation %')">
            <TextInput type="number" min={0} max={100} value={form.allocationPct} onChange={(e) => setForm({ ...form, allocationPct: e.target.value })} />
          </Field>
          <Field label="Description"><TextArea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="6 months of essentials" /></Field>
          <div className="flex justify-end gap-2">
            <Button type="button" intent="ghost" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" intent="primary">{editingGoal ? "Save changes" : "Create goal"}</Button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(contribGoal)} onClose={() => setContribGoal(null)} title={`Contribute to ${contribGoal?.name || "goal"}`}>
        <form onSubmit={(e) => void submitContribution(e)} className="space-y-3">
          <Field label={`Amount (${contribGoal?.currency || currency})`}>
            <TextInput value={contribAmount} onChange={(e) => setContribAmount(e.target.value)} inputMode="decimal" placeholder="5000" />
          </Field>
          <Field label="Note">
            <TextInput value={contribNote} onChange={(e) => setContribNote(e.target.value)} placeholder="Bonus savings" />
          </Field>
          <label className="flex items-center gap-2 text-xs text-ink">
            <input type="checkbox" checked={recordTransfer} onChange={(e) => setRecordTransfer(e.target.checked)} className="accent-accent" />
            Also record an internal transfer from Main Available to Savings Account
          </label>
          <div className="flex justify-end gap-2">
            <Button type="button" intent="ghost" onClick={() => setContribGoal(null)}>Cancel</Button>
            <Button type="submit" intent="primary">Add contribution</Button>
          </div>
        </form>
      </Modal>
    </Card>
  );
}
