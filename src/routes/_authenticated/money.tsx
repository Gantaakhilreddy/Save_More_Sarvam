import { createFileRoute } from "@tanstack/react-router";
import { AlertTriangle, Check, Download, Search } from "lucide-react";
import { lazy, Suspense, useMemo, useState } from "react";
import { toast } from "sonner";
import { ConfirmAction, ConfirmButton } from "@/components/life/confirm-action";
import { Badge, Button, Card, Field, PageHead, Sample, Select, TextInput } from "@/components/life/ui";
import { createBill, createTransaction, deleteBill, deleteTransaction, markBillPaid, upsertBudget } from "@/lib/lifeos/api";
import { buildTransactionsCsv, checkAffordability, computeFinancialSummary } from "@/lib/lifeos/finance";
import { CURRENCIES, formatMoney, monthKey, todayKey, toMinor } from "@/lib/lifeos/logic";
import { commit, useLife } from "@/lib/lifeos/store";
import { cn } from "@/lib/utils";

const MoneyChart = lazy(() => import("@/components/life/money-chart"));

export const Route = createFileRoute("/_authenticated/money")({ component: MoneyPage });

function MoneyPage() {
  const ws = useLife((s) => s.ws);
  const [kind, setKind] = useState("expense");
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState("General");
  const [note, setNote] = useState("");
  const [when, setWhen] = useState("");
  const [search, setSearch] = useState("");
  const [kindFilter, setKindFilter] = useState("all");
  const [bill, setBill] = useState({ name: "", amount: "", nextDue: "", cadence: "monthly" });
  const [budget, setBudget] = useState({ category: "Food", amount: "" });
  const [purchaseCheck, setPurchaseCheck] = useState("");
  const [paidFlash, setPaidFlash] = useState<Record<number, boolean>>({});

  const summary = useMemo(() => {
    if (!ws) return null;
    return computeFinancialSummary({
      transactions: ws.transactions,
      budgets: ws.budgets,
      bills: ws.bills,
      currency: ws.profile.currency,
      month: monthKey(ws.profile.timezone),
      today: todayKey(ws.profile.timezone),
    });
  }, [ws]);

  if (!ws || !summary) return null;

  const month = summary.month;
  const chart = summary.categories
    .filter((c) => c.spentMinor > 0)
    .map((c) => ({ name: c.category, value: c.spentMinor / (ws.profile.currency === "JPY" ? 1 : 100) }));

  const filteredTx = ws.transactions.filter((t) => {
    if (kindFilter !== "all" && t.kind !== kindFilter) return false;
    const q = search.trim().toLowerCase();
    if (q && !`${t.category} ${t.note} ${t.merchant} ${t.occurredOn}`.toLowerCase().includes(q)) return false;
    return true;
  });

  const affordMinor = toMinor(purchaseCheck, ws.profile.currency);
  const affordability = affordMinor !== null && affordMinor > 0 ? checkAffordability(summary, affordMinor) : null;

  function exportCsv() {
    const csv = buildTransactionsCsv(ws!.transactions);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `lifeos-transactions-${month}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${ws!.transactions.length} transaction(s) to CSV`);
  }

  return (
    <div>
      <PageHead
        title="Money"
        lede="Deterministic calculations from what you enter yourself. LifeOS is not connected to a bank and never shows a verified balance."
        action={
          <Button intent="quiet" onClick={exportCsv}>
            <Download className="size-4" />
            Export CSV
          </Button>
        }
      />

      {/* Financial Intelligence Summary */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Recorded income" value={formatMoney(summary.incomeMinor, ws.profile.currency, ws.profile.locale)} />
        <Stat label="Recorded spending" value={formatMoney(summary.expenseMinor, ws.profile.currency, ws.profile.locale)} />
        <Stat
          label="Safe-to-spend estimate"
          value={formatMoney(summary.safeToSpendMinor, ws.profile.currency, ws.profile.locale)}
          sub={`After ${formatMoney(summary.upcomingBillsMinor, ws.profile.currency, ws.profile.locale)} upcoming bills`}
        />
        <Stat
          label="Savings rate"
          value={summary.savingsRatePct === null ? "—" : `${summary.savingsRatePct}%`}
          sub={`Projected spend: ${formatMoney(summary.projectedMonthEndExpenseMinor, ws.profile.currency, ws.profile.locale)}`}
        />
      </div>

      {/* Unusual Expense Warnings + Affordability Checker */}
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card className="p-4">
          <h2 className="font-display text-lg">Purchase Affordability Check</h2>
          <p className="mt-0.5 text-xs text-muted">Deterministic check against your recorded safe-to-spend estimate this month.</p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <TextInput
              value={purchaseCheck}
              onChange={(e) => setPurchaseCheck(e.target.value)}
              placeholder={`Amount (${ws.profile.currency})`}
              inputMode="decimal"
              className="max-w-44"
            />
            {affordability ? (
              <Badge tone={affordability.affordable ? "good" : "danger"} className="px-3 py-1">
                {affordability.affordable ? "Affordable" : "Over safe-to-spend"} · {formatMoney(affordability.remainingAfterMinor, ws.profile.currency, ws.profile.locale)} left
              </Badge>
            ) : null}
          </div>
          {affordability ? <p className="mt-2 text-xs text-muted">{affordability.explanation}</p> : null}
        </Card>

        <Card className="p-4">
          <h2 className="font-display text-lg">Alerts & Recurring Burn</h2>
          <p className="mt-0.5 text-xs text-muted">
            Estimated monthly recurring bills: <span className="num font-medium text-ink">{formatMoney(summary.estimatedRecurringMonthlyMinor, ws.profile.currency, ws.profile.locale)}</span>
          </p>
          {summary.unusualExpenses.length === 0 ? (
            <p className="mt-3 text-xs text-good">No unusual expense spikes detected this month.</p>
          ) : (
            <ul className="mt-2 space-y-1.5 text-xs">
              {summary.unusualExpenses.slice(0, 3).map((u) => (
                <li key={u.id} className="flex items-center gap-2 text-warn">
                  <AlertTriangle className="size-3.5 shrink-0" />
                  <span>{u.category}: {formatMoney(u.amountMinor, ws.profile.currency, ws.profile.locale)} ({u.ratio}× category average)</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {chart.length ? (
        <Suspense fallback={<div className="mt-4 h-56 rounded-2xl bg-card p-4 shadow-card" aria-hidden="true" />}>
          <MoneyChart data={chart} />
        </Suspense>
      ) : null}

      {/* Add Transaction Form */}
      <form
        className="mt-6 grid gap-3 rounded-2xl bg-card p-4 shadow-card md:grid-cols-6"
        onSubmit={(e) => {
          e.preventDefault();
          void commit(
            () => createTransaction({ data: { kind, amount, category, note, occurredOn: when || undefined, currency: ws.profile.currency } }),
            "Recorded",
          ).then((ok) => { if (ok) { setAmount(""); setNote(""); } });
        }}
      >
        <Field label="Type">
          <Select value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="expense">Expense</option>
            <option value="income">Income</option>
            <option value="refund">Refund</option>
            <option value="transfer">Transfer</option>
          </Select>
        </Field>
        <Field label={`Amount (${ws.profile.currency})`}><TextInput value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" /></Field>
        <Field label="Category"><TextInput value={category} onChange={(e) => setCategory(e.target.value)} /></Field>
        <Field label="Note"><TextInput value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        <Field label="Date"><TextInput type="date" value={when} onChange={(e) => setWhen(e.target.value)} /></Field>
        <div className="flex items-end"><Button type="submit" intent="primary" className="w-full">Add</Button></div>
      </form>

      {/* Filters */}
      <div className="mt-5 flex flex-wrap items-center gap-2">
        <div className="relative min-w-48 flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search transactions…"
            className="h-10 w-full rounded-full border border-line bg-card ps-9 pe-3 text-sm outline-none focus-visible:border-accent"
          />
        </div>
        {(["all", "expense", "income", "refund", "transfer"] as const).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => setKindFilter(k)}
            className={cn(
              "h-9 rounded-full px-3.5 text-xs font-medium capitalize motion-control",
              kindFilter === k ? "bg-ink text-paper" : "bg-card text-muted shadow-card hover:text-ink",
            )}
          >
            {k}
          </button>
        ))}
      </div>

      <ul className="mt-3 space-y-2">
        {filteredTx.slice(0, 40).map((t) => (
          <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-card px-4 py-3 text-sm shadow-card">
            <span className="flex flex-wrap items-center gap-2">
              <span className="num text-xs text-muted">{t.occurredOn}</span>
              <Badge tone="neutral">{t.category}</Badge>
              <span>{t.note || t.merchant || t.kind}</span>
              <Sample source={t.source} />
            </span>
            <div className="flex items-center gap-3">
              <span className={cn("num font-medium", t.kind === "income" || t.kind === "refund" ? "text-good" : "")}>
                {t.kind === "expense" ? "−" : t.kind === "transfer" ? "↔ " : "+"}{formatMoney(t.amountMinor, t.currency, ws.profile.locale)}
              </span>
              <ConfirmButton size="sm" intent="ghost" confirmTitle="Delete transaction?" onConfirm={() => commit(() => deleteTransaction({ data: { id: t.id } }), "Transaction deleted")}>Delete</ConfirmButton>
            </div>
          </li>
        ))}
      </ul>

      {/* Budgets & Bills */}
      <div className="mt-8 grid gap-4 lg:grid-cols-2">
        <form className="space-y-3 rounded-2xl bg-card p-5 shadow-card" onSubmit={(e) => { e.preventDefault(); void commit(() => upsertBudget({ data: { ...budget, month, currency: ws.profile.currency } }), "Budget saved"); }}>
          <h2 className="font-display text-2xl">Budgets for {month}</h2>
          <div className="grid gap-2 sm:grid-cols-2">
            <Field label="Category"><TextInput value={budget.category} onChange={(e) => setBudget({ ...budget, category: e.target.value })} /></Field>
            <Field label="Amount"><TextInput value={budget.amount} onChange={(e) => setBudget({ ...budget, amount: e.target.value })} inputMode="decimal" /></Field>
          </div>
          <Button type="submit">Save budget</Button>
          <ul className="mt-2 space-y-2.5 text-sm">
            {summary.categories.filter((c) => c.budgetMinor !== null).map((c) => (
              <li key={c.category}>
                <div className="flex justify-between text-xs">
                  <span className="font-medium">{c.category}</span>
                  <span className={cn("num", c.overspent ? "font-semibold text-danger" : "text-muted")}>
                    {formatMoney(c.spentMinor, ws.profile.currency, ws.profile.locale)} / {formatMoney(c.budgetMinor!, ws.profile.currency, ws.profile.locale)} ({c.utilizationPct}%)
                  </span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-line">
                  <div className={cn("h-full rounded-full", c.overspent ? "bg-danger" : "bg-accent")} style={{ width: `${Math.min(100, c.utilizationPct ?? 0)}%` }} />
                </div>
              </li>
            ))}
          </ul>
        </form>

        <form className="space-y-3 rounded-2xl bg-card p-5 shadow-card" onSubmit={(e) => { e.preventDefault(); void commit(() => createBill({ data: { ...bill, currency: ws.profile.currency } }), "Bill added").then((ok) => ok && setBill({ name: "", amount: "", nextDue: "", cadence: "monthly" })); }}>
          <h2 className="font-display text-2xl">Bills and subscriptions</h2>
          <div className="grid gap-2 sm:grid-cols-2">
            <Field label="Name"><TextInput value={bill.name} onChange={(e) => setBill({ ...bill, name: e.target.value })} /></Field>
            <Field label="Amount"><TextInput value={bill.amount} onChange={(e) => setBill({ ...bill, amount: e.target.value })} inputMode="decimal" /></Field>
            <Field label="Next due"><TextInput type="date" value={bill.nextDue} onChange={(e) => setBill({ ...bill, nextDue: e.target.value })} /></Field>
            <Field label="Cadence">
              <Select value={bill.cadence} onChange={(e) => setBill({ ...bill, cadence: e.target.value })}>
                <option value="weekly">Weekly</option><option value="monthly">Monthly</option><option value="yearly">Yearly</option>
              </Select>
            </Field>
          </div>
          <Button type="submit">Add bill</Button>
          <ul className="space-y-2 text-sm">
            {ws.bills.map((b) => (
              <li key={b.id} className={cn("flex flex-wrap items-center justify-between gap-2 rounded-xl bg-paper/70 px-3 py-2.5", paidFlash[b.id] && "is-done-card")}>
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{b.name}</span>
                  <span className="num text-xs text-muted">{formatMoney(b.amountMinor, b.currency, ws.profile.locale)} · {b.nextDue}</span>
                  <Sample source={b.source} />
                  {paidFlash[b.id] ? <Badge tone="good"><Check className="size-3" />Paid</Badge> : null}
                </span>
                <span className="flex gap-2">
                  <ConfirmAction
                    title="Record bill payment?"
                    description="This adds a ledger expense and advances the due date. No money is transferred."
                    confirmLabel="Mark paid"
                    trigger={<Button size="sm" intent="quiet" className="hover:bg-good-soft hover:text-good">Mark paid</Button>}
                    onConfirm={async () => {
                      const ok = await commit(() => markBillPaid({ data: { id: b.id } }), "Marked paid in your ledger");
                      if (ok) {
                        setPaidFlash((m) => ({ ...m, [b.id]: true }));
                        window.setTimeout(() => setPaidFlash((m) => ({ ...m, [b.id]: false })), 2500);
                      }
                      return ok;
                    }}
                  />
                  <ConfirmButton size="sm" intent="ghost" confirmTitle="Delete bill?" onConfirm={() => commit(() => deleteBill({ data: { id: b.id } }), "Bill deleted")}>Delete</ConfirmButton>
                </span>
              </li>
            ))}
          </ul>
        </form>
      </div>

      <p className="mt-4 text-xs text-muted">Supported currencies: {CURRENCIES.join(", ")}. Marking a bill paid writes a ledger entry only.</p>
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-2xl bg-card p-4 shadow-card">
      <p className="text-xs text-muted">{label}</p>
      <p className="num mt-1 font-display text-2xl">{value}</p>
      {sub ? <p className="mt-1 text-[11px] text-muted">{sub}</p> : null}
    </div>
  );
}
