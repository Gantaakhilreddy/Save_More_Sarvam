import { createFileRoute, useNavigate } from "@tanstack/react-router";
import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  Building2,
  Calculator,
  Check,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Edit3,
  FileSearch,
  FileSpreadsheet,
  FileText,
  Landmark,
  ListFilter,
  PiggyBank,
  PlusCircle,
  Receipt,
  Search,
  ShieldAlert,
  ShieldCheck,
  Target,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { lazy, Suspense, useMemo, useState } from "react";
import { toast } from "sonner";
import { ConfirmAction, ConfirmButton } from "@/components/life/confirm-action";
import { FundieMoneyHub } from "@/components/life/fundie-money-hub";
import { BachatSaathiPanel } from "@/components/life/intel-bachat-saathi";
import { BhavSafetyPanel } from "@/components/life/intel-bhav";
import { BillFeeHunterPanel } from "@/components/life/intel-bill-hunter";
import { ImpulseGuardPanel } from "@/components/life/intel-impulse-guard";
import { MoneyTabBar, type MoneyTab } from "@/components/life/money-tab-bar";
import { SectionIntro, type IntroTone } from "@/components/life/section-intro";
import { PurchaseNecessityCard, SalaryDistributionCard, SavingsGoalsPanel } from "@/components/life/money-panels";
import { SmartEmiPlanner } from "@/components/life/smart-emi-planner";
import { Badge, Button, Card, Field, Modal, Sample, Select, TextInput, WorkspaceSkeleton } from "@/components/life/ui";
import { useI18n } from "@/components/life/i18n-provider";
import { DictateButton, ReceiptScanButton } from "@/components/life/voice-controls";
import {
  createBill,
  createTransaction,
  deleteBill,
  deleteBudget,
  deleteTransaction,
  markBillPaid,
  updateBill,
  updateTransaction,
  upsertBudget,
} from "@/lib/lifeos/api";
import {
  computeAccountBalances,
  computeBillStatus,
  computeFinancialSummary,
  nextCycleId,
  prevCycleId,
} from "@/lib/lifeos/finance";
import { downloadMoneyExcel, downloadMoneyPdf } from "@/lib/lifeos/money-export";
import { CURRENCIES, formatMoney, monthKey, todayKey } from "@/lib/lifeos/logic";
import { commit, useLife } from "@/lib/lifeos/store";
import type { Bill, Txn } from "@/lib/lifeos/types";
import { cn } from "@/lib/utils";

const MoneyChart = lazy(() => import("@/components/life/money-chart"));

const VALID_MONEY_TABS = new Set<MoneyTab>([
  "overview",
  "add",
  "history",
  "salary",
  "goals",
  "bills",
  "affordability",
  "emi",
  "bill_hunter",
  "impulse_guard",
  "bachat_saathi",
  "bhav",
]);

const MONEY_INTROS: Record<MoneyTab, { badge: string; title: string; description: string; tone: IntroTone; icon: typeof Wallet; showMonth?: boolean; showExport?: boolean }> = {
  overview: {
    badge: "Save More Money",
    title: "Money Overview",
    description: "See your savings, spending bubbles, level progress, streaks, badges, and smart money tools in one place.",
    tone: "lime",
    icon: Wallet,
    showMonth: true,
    showExport: true,
  },
  add: {
    badge: "Quick Entry",
    title: "Add & Scan",
    description: "Record an expense, income, transfer, or refund — type it, speak it, or scan a bill or receipt.",
    tone: "sun",
    icon: PlusCircle,
    showMonth: true,
  },
  history: {
    badge: "Your Ledger",
    title: "Transaction History",
    description: "Search and filter all your saved transactions by date, type, or category, and edit or delete entries anytime.",
    tone: "peri",
    icon: ListFilter,
    showMonth: true,
  },
  salary: {
    badge: "Auto Split",
    title: "Monthly Salary",
    description: "Set your monthly salary, auto-savings, and investment splits, plus review past monthly cycles.",
    tone: "sky",
    icon: Banknote,
    showMonth: true,
  },
  goals: {
    badge: "Targets",
    title: "Savings Goals",
    description: "Track your savings goals, contribute toward targets, and see a visual chart of your spending by category.",
    tone: "pink",
    icon: Target,
    showMonth: true,
  },
  bills: {
    badge: "Recurring",
    title: "Budgets & Bills",
    description: "Set monthly spending limits with alerts and keep track of upcoming bills and subscriptions.",
    tone: "violet",
    icon: Receipt,
    showMonth: true,
  },
  affordability: {
    badge: "Smart Check",
    title: "Can I Afford It?",
    description: "Check whether a planned purchase fits your safe-to-spend balance after bills and savings reserves.",
    tone: "coral",
    icon: ShieldCheck,
    showMonth: true,
  },
  emi: {
    badge: "Calculator",
    title: "Loan & EMI",
    description: "Calculate EMIs, total interest, and safe borrowing limits using simple rules for home, car, or personal loans.",
    tone: "mint",
    icon: Calculator,
  },
  bill_hunter: {
    badge: "Overcharge Check",
    title: "Bill Checker",
    description: "Upload or scan a bill to catch hidden fees, GST mistakes, and duplicate charges, and draft a polite dispute.",
    tone: "pink",
    icon: FileSearch,
  },
  impulse_guard: {
    badge: "Pause & Think",
    title: "Buy or Wait?",
    description: "Test if a purchase or EMI is safe right now, practice saying no to sales pressure, or set a 48-hour reminder.",
    tone: "sun",
    icon: ShieldAlert,
  },
  bachat_saathi: {
    badge: "Rewards",
    title: "Best Card Finder",
    description: "Save your card reward rules (never card numbers or CVVs) to see which card gives the best real cashback.",
    tone: "peri",
    icon: CreditCard,
  },
  bhav: {
    badge: "Stock Research",
    title: "Company Report Check",
    description: "Upload a company filing or enter reported figures to review growth, debt, cash flow, and risk in plain English.",
    tone: "lime",
    icon: Building2,
  },
};

export const Route = createFileRoute("/_authenticated/money")({
  validateSearch: (search: Record<string, unknown>): { tab?: MoneyTab } => {
    const raw = typeof search.tab === "string" ? search.tab : "";
    return VALID_MONEY_TABS.has(raw as MoneyTab) ? { tab: raw as MoneyTab } : {};
  },
  component: MoneyPage,
});

function MoneyPage() {
  const navigate = useNavigate();
  const { tab: routeTab } = Route.useSearch();
  const activeTab: MoneyTab = routeTab ?? "overview";
  const setActiveTab = (next: MoneyTab) => {
    void navigate({
      to: "/money",
      search: next === "overview" ? {} : { tab: next },
      replace: true,
    });
  };
  const ws = useLife((s) => s.ws);
  const { t, tCat } = useI18n();
  const [entryType, setEntryType] = useState("expense");
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState("General");
  const [note, setNote] = useState("");
  const [when, setWhen] = useState("");
  const [fromAccount, setFromAccount] = useState("main");
  const [toAccount, setToAccount] = useState("savings");

  const [selectedMonth, setSelectedMonth] = useState("");
  const [search, setSearch] = useState("");
  const [kindFilter, setKindFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");

  const [editingTx, setEditingTx] = useState<Txn | null>(null);
  const [txEditForm, setTxEditForm] = useState({ kind: "expense", amount: "", category: "", note: "", occurredOn: "" });

  const [bill, setBill] = useState({ name: "", amount: "", nextDue: "", cadence: "monthly", category: "Bills", paymentAccount: "main", reminderDays: "3" });
  const [editingBill, setEditingBill] = useState<Bill | null>(null);
  const [billEditForm, setBillEditForm] = useState({ name: "", amount: "", nextDue: "", cadence: "monthly", category: "Bills" });

  const [budget, setBudget] = useState({ category: "Food", amount: "", warningPct: "70", criticalPct: "90" });
  const [paidFlash, setPaidFlash] = useState<Record<number, boolean>>({});

  const activeCurrency = ws?.financeConfig.currency || ws?.profile.currency || "INR";
  const currentMonth = ws ? monthKey(ws.profile.timezone) : "";
  const month = selectedMonth || currentMonth;
  const today = ws ? todayKey(ws.profile.timezone) : "";

  const summary = useMemo(() => {
    if (!ws) return null;
    return computeFinancialSummary({
      transactions: ws.transactions,
      budgets: ws.budgets,
      bills: ws.bills,
      currency: activeCurrency,
      month,
      today,
      emergencyReserveMinor: ws.financeConfig.emergencyReserveMinor,
    });
  }, [ws, activeCurrency, month, today]);

  const balances = useMemo(() => {
    if (!ws) return { mainMinor: 0, savingsMinor: 0, investmentsMinor: 0 };
    return computeAccountBalances(ws.transactions, activeCurrency);
  }, [ws, activeCurrency]);

  const availableMonths = useMemo(() => {
    if (!ws) return [];
    const set = new Set<string>([currentMonth, month]);
    for (const t of ws.transactions) {
      if (t.occurredOn) set.add(t.occurredOn.slice(0, 7));
    }
    for (const c of ws.financeCycles) set.add(c.cycleId);
    return [...set].filter(Boolean).sort().reverse();
  }, [ws, currentMonth, month]);

  const allCategories = useMemo(() => {
    if (!ws) return [];
    const set = new Set<string>();
    for (const t of ws.transactions) if (t.category) set.add(t.category);
    return [...set].sort();
  }, [ws]);

  if (!ws || !summary) return <WorkspaceSkeleton />;

  const fmt = (m: number, cur = activeCurrency) => formatMoney(m, cur, ws.profile.locale);

  const monthTx = ws.transactions.filter((t) => t.cycleId === month || t.occurredOn.startsWith(month));

  const filteredTx = monthTx.filter((t) => {
    if (kindFilter === "savings") {
      if (!(t.kind === "transfer" && (t.account === "savings" || t.category.toLowerCase() === "savings"))) return false;
    } else if (kindFilter === "investments") {
      if (!(t.kind === "transfer" && (t.account === "investments" || t.category.toLowerCase() === "investments"))) return false;
    } else if (kindFilter !== "all" && t.kind !== kindFilter) {
      return false;
    }
    if (categoryFilter !== "all" && t.category !== categoryFilter) return false;
    const q = search.trim().toLowerCase();
    if (q && !`${t.category} ${t.note} ${t.merchant} ${t.account} ${t.occurredOn}`.toLowerCase().includes(q)) return false;
    return true;
  });

  const recordedIncomeTx = monthTx.filter((t) => t.kind === "income");

  const chart = summary.categories
    .filter((c) => c.spentMinor > 0)
    .map((c) => ({ name: c.category, value: c.spentMinor / (activeCurrency === "JPY" ? 1 : 100) }));

  const billStatuses = ws.bills.map((b) => ({ bill: b, status: computeBillStatus(b, today) }));
  const overdueBills = billStatuses.filter((x) => x.status === "overdue");
  const dueSoonBills = billStatuses.filter((x) => x.status === "due_soon");
  const budgetAlerts = summary.categories.filter((c) => c.alertLevel !== "ok");

  const [downloading, setDownloading] = useState<"" | "pdf" | "excel">("");

  async function handleExport(format: "pdf" | "excel") {
    if (!ws || !summary) return;
    setDownloading(format);
    try {
      const payload = {
        month,
        currency: activeCurrency,
        ownerName: ws.profile.preferredName || undefined,
        balances,
        summary,
        transactions: monthTx,
        bills: billStatuses,
        goals: ws.savingsGoals,
      };
      if (format === "pdf") {
        await downloadMoneyPdf(payload);
        toast.success(`Downloaded PDF statement for ${month}`);
      } else {
        await downloadMoneyExcel(payload);
        toast.success(`Downloaded Excel workbook for ${month}`);
      }
    } catch {
      toast.error(`Could not export ${format.toUpperCase()} right now. Please try again.`);
    } finally {
      setDownloading("");
    }
  }

  function openTxEdit(t: Txn) {
    setEditingTx(t);
    setTxEditForm({
      kind: t.kind,
      amount: t.currency === "JPY" ? String(t.amountMinor) : String(t.amountMinor / 100),
      category: t.category,
      note: t.note,
      occurredOn: t.occurredOn,
    });
  }

  const intro = MONEY_INTROS[activeTab] ?? MONEY_INTROS.overview;

  return (
    <div key={`tab-${activeTab}`} className="space-y-6">
      <SectionIntro
        icon={intro.icon}
        badge={intro.badge}
        title={intro.title}
        description={intro.description}
        tone={intro.tone}
        action={
          intro.showMonth || intro.showExport ? (
            <div className="flex flex-wrap items-center gap-1.5">
              {intro.showMonth ? (
                <>
                  <Button size="sm" intent="quiet" onClick={() => setSelectedMonth(prevCycleId(month))} aria-label="Previous month">
                    <ChevronLeft className="size-4" />
                  </Button>
                  <Select value={month} onChange={(e) => setSelectedMonth(e.target.value)} className="h-auto w-32 rounded-full py-2 text-xs leading-none">
                    {availableMonths.map((m) => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </Select>
                  <Button size="sm" intent="quiet" onClick={() => setSelectedMonth(nextCycleId(month))} aria-label="Next month">
                    <ChevronRight className="size-4" />
                  </Button>
                </>
              ) : null}
              {intro.showExport ? (
                <>
                  <Button
                    size="sm"
                    intent="pink"
                    disabled={downloading !== ""}
                    onClick={() => void handleExport("pdf")}
                  >
                    <FileText className="size-4" />
                    {downloading === "pdf" ? "Preparing…" : "PDF"}
                  </Button>
                  <Button
                    size="sm"
                    intent="lime"
                    disabled={downloading !== ""}
                    onClick={() => void handleExport("excel")}
                  >
                    <FileSpreadsheet className="size-4" />
                    {downloading === "excel" ? "Preparing…" : "Excel"}
                  </Button>
                </>
              ) : null}
            </div>
          ) : undefined
        }
      />

      {/* Quick section buttons — shown only on Overview */}
      {activeTab === "overview" ? (
        <MoneyTabBar
          active={activeTab}
          onChange={setActiveTab}
          counts={{
            txns: monthTx.length,
            goals: ws.savingsGoals.length,
            overdueBills: overdueBills.length,
            budgetsAndBills: ws.bills.length,
          }}
        />
      ) : null}

      <div className="route-enter mt-6 space-y-6 pt-1">
        {activeTab === "overview" ? (
          <>
            {/* Vibrant Fundie-style Playful Savings & Gamification Hub (100% live Supabase data) */}
            <FundieMoneyHub
              savingsBalanceMinor={balances.savingsMinor}
              investmentsBalanceMinor={balances.investmentsMinor}
              summary={summary}
              transactions={ws.transactions}
              goals={ws.savingsGoals}
              habits={ws.habits}
              overdueBillsCount={overdueBills.length}
              month={month}
              today={today}
              currency={activeCurrency}
              locale={ws.profile.locale}
              onJumpToGoal={() => setActiveTab("goals")}
              onJumpToSpend={() => setActiveTab("add")}
              onJumpToEmi={() => setActiveTab("emi")}
            />

            {/* Separated Financial Accounts */}
            <div className="stagger grid gap-3 md:grid-cols-3">
              <AccountCard
                icon={Wallet}
                label={t("money.availableBalance")}
                value={fmt(balances.mainMinor)}
                sub={`${t("money.safeToSpend")} (${month}): ${fmt(summary.safeToSpendMinor)}`}
              />
              <AccountCard
                icon={PiggyBank}
                label={t("money.savingsBalance")}
                value={fmt(balances.savingsMinor)}
                sub={`${t("money.monthlySavings")} (${month}): ${fmt(summary.totalSavingsAddedThisMonthMinor)}`}
                tone="good"
              />
              <AccountCard
                icon={TrendingUp}
                label="Investments Account"
                value={fmt(balances.investmentsMinor)}
                sub="Allocation ledger only · not live market value"
                tone="accent"
              />
            </div>

            {/* Monthly KPI Strip */}
            <div className="stagger grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Stat
                label={`Recorded income (${month})`}
                value={fmt(summary.incomeMinor)}
                sub={`Salary: ${fmt(summary.salaryIncomeMinor)} · Other: ${fmt(summary.otherIncomeMinor)}`}
                tone="good"
              />
              <Stat
                label="Recorded expenses (net)"
                value={fmt(summary.expenseMinor)}
                sub={`Projected month-end: ${fmt(summary.projectedMonthEndExpenseMinor)}`}
              />
              <Stat
                label="Safe-to-spend"
                value={fmt(summary.safeToSpendMinor)}
                sub={`After bills (${fmt(summary.upcomingBillsMinor)}) & reserve (${fmt(summary.emergencyReserveMinor)})`}
              />
              <Stat
                label="Savings rate"
                value={summary.savingsRatePct === null ? "—" : `${summary.savingsRatePct}%`}
                sub={`Investments (${fmt(summary.investmentAllocatedMinor)}) tracked separately`}
              />
            </div>

            {/* Alerts & Recurring Burn */}
            <Card className="p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-lg">Alerts & Recurring Burn</h2>
                <p className="text-xs text-muted">
                  Estimated monthly recurring bills: <span className="num font-medium text-ink">{fmt(summary.estimatedRecurringMonthlyMinor)}</span>
                </p>
              </div>
              {summary.unusualExpenses.length === 0 && overdueBills.length === 0 && dueSoonBills.length === 0 && budgetAlerts.length === 0 ? (
                <p className="mt-2 text-xs text-good">All clear — no overdue bills, budget warnings, or unusual spending spikes.</p>
              ) : (
                <ul className="mt-2.5 space-y-1.5 text-xs">
                  {overdueBills.map(({ bill: b }) => (
                    <li key={`od-${b.id}`} className="flex items-center gap-2 text-danger">
                      <AlertTriangle className="size-3.5 shrink-0" />
                      <span>Overdue bill: <strong>{b.name}</strong> ({fmt(b.amountMinor, b.currency)} due {b.nextDue}) — mark paid only after payment.</span>
                    </li>
                  ))}
                  {dueSoonBills.map(({ bill: b }) => (
                    <li key={`ds-${b.id}`} className="flex items-center gap-2 text-warn">
                      <AlertTriangle className="size-3.5 shrink-0" />
                      <span>Due soon: <strong>{b.name}</strong> ({fmt(b.amountMinor, b.currency)} on {b.nextDue}).</span>
                    </li>
                  ))}
                  {budgetAlerts.map((c) => (
                    <li key={`ba-${c.category}`} className={cn("flex items-center gap-2", c.alertLevel === "exceeded" ? "text-danger" : "text-warn")}>
                      <AlertTriangle className="size-3.5 shrink-0" />
                      <span>Budget {c.alertLevel}: <strong>{c.category}</strong> is at {c.utilizationPct}% ({fmt(c.spentMinor)} / {fmt(c.budgetMinor!)}).</span>
                    </li>
                  ))}
                  {summary.unusualExpenses.slice(0, 3).map((u) => (
                    <li key={`ue-${u.id}`} className="flex items-center gap-2 text-warn">
                      <AlertTriangle className="size-3.5 shrink-0" />
                      <span>Spending spike: {u.category} {fmt(u.amountMinor)} ({u.ratio}× category average).</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            {/* Four Advanced Financial Intelligence Feature Cards */}
            <section className="space-y-3" aria-label="Financial intelligence tools">
              <div>
                <h2 className="font-display text-2xl font-bold">Smart Money Tools</h2>
                <p className="text-xs text-muted">Pick any tool below to check a bill, decide on a purchase, find your best card, or review a company report.</p>
              </div>
              <div className="stagger grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  {
                    tab: "bill_hunter" as const,
                    name: "Bill Checker",
                    blurb: "Find extra fees, GST mistakes & duplicate charges on any bill.",
                    cta: "Check a Bill",
                    icon: FileSearch,
                    chip: "bg-danger/15 text-danger",
                    btn: "pink" as const,
                  },
                  {
                    tab: "impulse_guard" as const,
                    name: "Buy or Wait?",
                    blurb: "Check if you can afford a purchase or EMI before spending.",
                    cta: "Check Purchase",
                    icon: ShieldAlert,
                    chip: "bg-[var(--sun)] text-[#452b00]",
                    btn: "sun" as const,
                  },
                  {
                    tab: "bachat_saathi" as const,
                    name: "Best Card Finder",
                    blurb: "Compare your saved cards to get the highest cashback.",
                    cta: "Find Best Card",
                    icon: CreditCard,
                    chip: "bg-accent-soft text-accent",
                    btn: "primary" as const,
                  },
                  {
                    tab: "bhav" as const,
                    name: "Company Report Check",
                    blurb: "Understand company earnings, debt, and risk before investing.",
                    cta: "Check Company",
                    icon: Building2,
                    chip: "bg-good-soft text-good",
                    btn: "lime" as const,
                  },
                ].map(({ tab, name, blurb, cta, icon: Icon, chip, btn }) => (
                  <div key={tab} className="fundie-card card-interactive flex flex-col justify-between p-4">
                    <div>
                      <span className={cn("grid size-10 place-items-center rounded-2xl", chip)}>
                        <Icon className="size-5" />
                      </span>
                      <h3 className="mt-3 font-display text-lg font-bold">{name}</h3>
                      <p className="mt-1 text-xs leading-relaxed text-muted">{blurb}</p>
                    </div>
                    <Button size="sm" intent={btn} className="mt-4 w-full" onClick={() => setActiveTab(tab)}>
                      {cta} <ArrowRight className="size-3.5" />
                    </Button>
                  </div>
                ))}
              </div>
            </section>
          </>
        ) : null}

        {activeTab === "bill_hunter" ? (
          <BillFeeHunterPanel
            currency={activeCurrency}
            locale={ws.profile.locale}
            voiceLang={ws.profile.aiVoiceLang || "en-IN"}
            speaker={ws.profile.aiVoiceSpeaker || "shubh"}
          />
        ) : null}

        {activeTab === "impulse_guard" ? (
          <ImpulseGuardPanel
            currency={activeCurrency}
            locale={ws.profile.locale}
            voiceLang={ws.profile.aiVoiceLang || "en-IN"}
            speaker={ws.profile.aiVoiceSpeaker || "shubh"}
          />
        ) : null}

        {activeTab === "bachat_saathi" ? (
          <BachatSaathiPanel
            currency={activeCurrency}
            locale={ws.profile.locale}
            voiceLang={ws.profile.aiVoiceLang || "en-IN"}
            speaker={ws.profile.aiVoiceSpeaker || "shubh"}
          />
        ) : null}

        {activeTab === "bhav" ? (
          <BhavSafetyPanel
            voiceLang={ws.profile.aiVoiceLang || "en-IN"}
            speaker={ws.profile.aiVoiceSpeaker || "shubh"}
          />
        ) : null}

        {activeTab === "salary" ? (
          <SalaryDistributionCard
            config={ws.financeConfig}
            summary={summary}
            cycles={ws.financeCycles}
            allocations={ws.recurringAllocations}
            transactions={ws.transactions}
            month={month}
            locale={ws.profile.locale}
          />
        ) : null}

        {activeTab === "affordability" ? (
          <PurchaseNecessityCard summary={summary} currency={activeCurrency} locale={ws.profile.locale} />
        ) : null}

        {activeTab === "emi" ? (
          <div id="smart-emi-planner" className="scroll-mt-24">
            <SmartEmiPlanner
              defaultMonthlyIncome={ws.financeConfig.monthlySalaryMinor || summary.incomeMinor}
              defaultMonthlyExpenses={summary.expenseMinor}
              defaultCurrentSavings={balances.savingsMinor}
              defaultInvestments={balances.investmentsMinor}
              savingsRatePct={summary.savingsRatePct}
              upcomingBillsMinor={summary.upcomingBillsMinor}
              totalGoals={ws.savingsGoals.length}
              completedGoals={ws.savingsGoals.filter((g) => g.status === "completed").length}
              overdueBillsCount={overdueBills.length}
              transactionCount={ws.transactions.length}
              currency={activeCurrency}
              locale={ws.profile.locale}
            />
          </div>
        ) : null}

        {activeTab === "goals" ? (
          <div className="space-y-5">
            <div id="money-savings-goals" className="scroll-mt-24">
              <SavingsGoalsPanel
                goals={ws.savingsGoals}
                monthlySavingsCapacityMinor={ws.financeConfig.monthlySavingsMinor || summary.savingsAllocatedMinor}
                today={today}
                currency={activeCurrency}
                locale={ws.profile.locale}
              />
            </div>
            {chart.length ? (
              <Suspense fallback={<div className="h-56 rounded-2xl bg-card p-4 shadow-card" aria-hidden="true" />}>
                <MoneyChart data={chart} />
              </Suspense>
            ) : (
              <Card className="p-6 text-center text-sm text-muted">
                No spending chart data for {month} yet — log an expense in <strong>Add & Scan</strong> to see your breakdown.
              </Card>
            )}
          </div>
        ) : null}

        {activeTab === "add" ? (
          <div className="space-y-5">
            {/* Add Transaction Form */}
            <div id="money-add-entry" className="flex scroll-mt-24 flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-medium text-muted">Record a transaction manually, dictate a description, or scan a receipt/bill for review.</p>
              <div className="flex flex-wrap items-center gap-2">
                <DictateButton
                  languageCode={ws.profile.aiVoiceLang || "en-IN"}
                  contextTerms={allCategories}
                  label="Dictate note"
                  onDictated={(text) => {
                    setNote(text);
                    toast.success("Dictated note inserted — review before saving.");
                  }}
                />
                <ReceiptScanButton
                  onExtracted={(ext) => {
                    setEntryType("expense");
                    if (ext.amount) setAmount(ext.amount);
                    if (ext.date) setWhen(ext.date);
                    if (ext.category) setCategory(ext.category);
                    if (ext.merchant) setNote(ext.merchant);
                  }}
                />
              </div>
            </div>
            <form
              className="fundie-card grid gap-3 p-5 md:grid-cols-7"
              onSubmit={(e) => {
                e.preventDefault();
                const effDate = when || today;
                let kind = entryType;
                let effCat = category.trim();
                let acc = "main";
                let counterparty = "";

                if (entryType === "savings_transfer") {
                  kind = "transfer";
                  effCat = effCat || "Savings";
                  acc = "savings";
                  counterparty = "main";
                } else if (entryType === "investment_allocation") {
                  kind = "transfer";
                  effCat = effCat || "Investments";
                  acc = "investments";
                  counterparty = "main";
                } else if (entryType === "internal_transfer") {
                  kind = "transfer";
                  effCat = effCat || "Transfer";
                  acc = toAccount;
                  counterparty = fromAccount;
                } else if (entryType === "income") {
                  effCat = effCat || "Income";
                } else {
                  effCat = effCat || "General";
                }

                void commit(
                  () =>
                    createTransaction({
                      data: {
                        kind,
                        amount,
                        category: effCat,
                        note,
                        occurredOn: effDate,
                        currency: activeCurrency,
                        account: acc,
                        counterpartyAccount: counterparty,
                      },
                    }),
                  kind === "income" ? "Income recorded" : "Transaction recorded",
                ).then((ok) => {
                  if (ok) {
                    setAmount("");
                    setNote("");
                    if (!effDate.startsWith(month)) setSelectedMonth(effDate.slice(0, 7));
                  }
                });
              }}
            >
              <Field label="Type">
                <Select
                  value={entryType}
                  onChange={(e) => {
                    const v = e.target.value;
                    setEntryType(v);
                    if (v === "income") setCategory("Income");
                    else if (v === "savings_transfer") setCategory("Savings");
                    else if (v === "investment_allocation") setCategory("Investments");
                    else if (v === "internal_transfer") setCategory("Transfer");
                    else setCategory("General");
                  }}
                >
                  <option value="expense">Expense</option>
                  <option value="income">Income</option>
                  <option value="savings_transfer">Savings Transfer</option>
                  <option value="investment_allocation">Investment Allocation</option>
                  <option value="internal_transfer">Internal Transfer</option>
                  <option value="refund">Refund</option>
                </Select>
              </Field>
              <Field label={`Amount (${activeCurrency})`}><TextInput value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder="1000" /></Field>
              <Field label="Category"><TextInput value={category} onChange={(e) => setCategory(e.target.value)} /></Field>
              <Field label="Description / Note"><TextInput value={note} onChange={(e) => setNote(e.target.value)} placeholder={entryType === "income" ? "Freelance Payment" : "Lunch"} /></Field>
              <Field label="Date"><TextInput type="date" value={when || today} onChange={(e) => setWhen(e.target.value)} /></Field>
              {entryType === "internal_transfer" ? (
                <Field label="From → To">
                  <div className="flex gap-1">
                    <Select value={fromAccount} onChange={(e) => setFromAccount(e.target.value)} className="text-xs">
                      <option value="main">Main</option>
                      <option value="savings">Savings</option>
                      <option value="investments">Invest</option>
                    </Select>
                    <Select value={toAccount} onChange={(e) => setToAccount(e.target.value)} className="text-xs">
                      <option value="savings">Savings</option>
                      <option value="main">Main</option>
                      <option value="investments">Invest</option>
                    </Select>
                  </div>
                </Field>
              ) : (
                <div className="hidden md:block" />
              )}
              <div className="flex items-end"><Button type="submit" intent="lime" className="w-full font-bold">Add</Button></div>
            </form>

            {/* Recorded Income Audit Section */}
            <Card className="p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-xl">Recorded Income ({month})</h2>
                  <p className="text-xs text-muted">
                    Manual income and auto-credited Salary transactions persisted in the database. Internal transfers are excluded.
                  </p>
                </div>
                <Badge tone="good" className="num px-3 py-1">{fmt(summary.incomeMinor)}</Badge>
              </div>
              {recordedIncomeTx.length === 0 ? (
                <p className="mt-3 text-xs text-muted">No income recorded for {month} yet. Add one above or run your monthly salary credit in Salary Cycle.</p>
              ) : (
                <ul className="mt-3 space-y-2">
                  {recordedIncomeTx.map((t) => (
                    <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-paper/70 px-3 py-2 text-sm">
                      <span className="flex min-w-0 flex-wrap items-center gap-2">
                        <span className="num text-xs text-muted">{t.occurredOn}</span>
                        <Badge tone="good">{t.category}</Badge>
                        <span className="font-medium">{t.note || "Income"}</span>
                        {t.reference === "salary" ? <Badge tone="accent">Salary Cycle {t.cycleId}</Badge> : null}
                      </span>
                      <span className="num font-semibold text-good">+{fmt(t.amountMinor, t.currency)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        ) : null}

        {activeTab === "history" ? (
          <div className="space-y-4">
            {/* Filters */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-full min-w-0 flex-1 sm:min-w-48 sm:max-w-xs">
                <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search transactions…"
                  className="h-10 w-full rounded-full border-2 border-line bg-card ps-9 pe-3 text-sm outline-none focus-visible:border-accent"
                />
              </div>
              {(["all", "income", "expense", "savings", "investments", "transfer"] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setKindFilter(k)}
                  className={cn(
                    "h-9 rounded-full px-3.5 text-xs font-bold capitalize motion-control",
                    kindFilter === k ? "bg-ink text-paper" : "bg-card text-muted shadow-card hover:text-ink",
                  )}
                >
                  {k}
                </button>
              ))}
              <Select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} className="h-9 w-full rounded-full text-xs sm:w-40">
                <option value="all">All categories</option>
                {allCategories.map((c) => <option key={c} value={c}>{c}</option>)}
              </Select>
            </div>

            <ul className="space-y-2">
              {filteredTx.length === 0 ? (
                <li className="rounded-2xl bg-card px-4 py-6 text-center text-xs text-muted shadow-card">No transactions match this filter for {month}.</li>
              ) : (
                filteredTx.slice(0, 80).map((t) => (
                  <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line/60 bg-card px-4 py-3 text-sm shadow-card">
                    <span className="flex min-w-0 flex-wrap items-center gap-2">
                      <span className="num text-xs text-muted">{t.occurredOn}</span>
                      <Badge tone={t.kind === "income" ? "good" : t.kind === "transfer" ? "accent" : "neutral"}>{t.category}</Badge>
                      <span className="font-medium">{t.note || t.merchant || t.kind}</span>
                      {t.account && t.account !== "main" ? (
                        <Badge tone="neutral" className="text-[10px]">
                          <Landmark className="size-2.5" /> {t.account}
                        </Badge>
                      ) : null}
                      <Sample source={t.source} />
                    </span>
                    <div className="flex items-center gap-2">
                      <span className={cn("num font-bold", t.kind === "income" || t.kind === "refund" ? "text-good" : t.kind === "transfer" ? "text-accent" : "")}>
                        {t.kind === "expense" ? "−" : t.kind === "transfer" ? "→ " : "+"}{fmt(t.amountMinor, t.currency)}
                      </span>
                      <Button size="sm" intent="ghost" onClick={() => openTxEdit(t)} aria-label="Edit transaction">
                        <Edit3 className="size-3.5" />
                      </Button>
                      <ConfirmButton size="sm" intent="ghost" confirmTitle="Delete transaction?" onConfirm={() => commit(() => deleteTransaction({ data: { id: t.id } }), "Transaction deleted")}>Delete</ConfirmButton>
                    </div>
                  </li>
                ))
              )}
            </ul>
          </div>
        ) : null}

        {activeTab === "bills" ? (
          <div className="grid gap-4 lg:grid-cols-2">
            <form
              className="fundie-card space-y-3 p-5"
              onSubmit={(e) => {
                e.preventDefault();
                void commit(
                  () =>
                    upsertBudget({
                      data: {
                        category: budget.category,
                        amount: budget.amount,
                        month,
                        currency: activeCurrency,
                        warningPct: Number(budget.warningPct) || 70,
                        criticalPct: Number(budget.criticalPct) || 90,
                      },
                    }),
                  "Budget saved",
                );
              }}
            >
              <h2 className="font-display text-2xl">Budgets for {month}</h2>
              <div className="grid gap-2 sm:grid-cols-4">
                <Field label="Category"><TextInput value={budget.category} onChange={(e) => setBudget({ ...budget, category: e.target.value })} /></Field>
                <Field label="Amount"><TextInput value={budget.amount} onChange={(e) => setBudget({ ...budget, amount: e.target.value })} inputMode="decimal" /></Field>
                <Field label="Warn %"><TextInput type="number" min={10} max={99} value={budget.warningPct} onChange={(e) => setBudget({ ...budget, warningPct: e.target.value })} /></Field>
                <Field label="Critical %"><TextInput type="number" min={10} max={100} value={budget.criticalPct} onChange={(e) => setBudget({ ...budget, criticalPct: e.target.value })} /></Field>
              </div>
              <Button type="submit" intent="primary">Save budget</Button>
              <ul className="mt-2 space-y-2.5 text-sm">
                {summary.categories.filter((c) => c.budgetMinor !== null).map((c) => {
                  const bRow = ws.budgets.find((x) => x.month === month && x.category.toLowerCase() === c.category.toLowerCase());
                  return (
                    <li key={c.category}>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="flex items-center gap-1.5 font-medium">
                          {c.category}
                          {c.alertLevel !== "ok" ? (
                            <Badge tone={c.alertLevel === "exceeded" ? "danger" : "warn"}>{c.alertLevel}</Badge>
                          ) : null}
                        </span>
                        <span className="flex items-center gap-2">
                          <span className={cn("num", c.overspent ? "font-semibold text-danger" : "text-muted")}>
                            {fmt(c.spentMinor)} / {fmt(c.budgetMinor!)} ({c.utilizationPct}%) · {fmt(Math.max(0, c.remainingMinor ?? 0))} left
                          </span>
                          {bRow ? (
                            <ConfirmButton size="sm" intent="ghost" confirmTitle="Delete budget?" onConfirm={() => commit(() => deleteBudget({ data: { id: bRow.id } }), "Budget deleted")}>×</ConfirmButton>
                          ) : null}
                        </span>
                      </div>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-line">
                        <div
                          className={cn("h-full rounded-full", c.alertLevel === "exceeded" ? "bg-danger" : c.alertLevel === "critical" || c.alertLevel === "warning" ? "bg-warn" : "bg-accent")}
                          style={{ width: `${Math.min(100, c.utilizationPct ?? 0)}%` }}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            </form>

            <form
              className="fundie-card space-y-3 p-5"
              onSubmit={(e) => {
                e.preventDefault();
                void commit(
                  () =>
                    createBill({
                      data: {
                        name: bill.name,
                        amount: bill.amount,
                        nextDue: bill.nextDue,
                        cadence: bill.cadence,
                        category: bill.category,
                        paymentAccount: bill.paymentAccount,
                        reminderDays: Number(bill.reminderDays) || 3,
                        currency: activeCurrency,
                      },
                    }),
                  "Bill added",
                ).then((ok) => ok && setBill({ name: "", amount: "", nextDue: "", cadence: "monthly", category: "Bills", paymentAccount: "main", reminderDays: "3" }));
              }}
            >
              <h2 className="font-display text-2xl">Bills and subscriptions</h2>
              <div className="grid gap-2 sm:grid-cols-3">
                <Field label="Name"><TextInput value={bill.name} onChange={(e) => setBill({ ...bill, name: e.target.value })} /></Field>
                <Field label="Amount"><TextInput value={bill.amount} onChange={(e) => setBill({ ...bill, amount: e.target.value })} inputMode="decimal" /></Field>
                <Field label="Next due"><TextInput type="date" value={bill.nextDue} onChange={(e) => setBill({ ...bill, nextDue: e.target.value })} /></Field>
                <Field label="Cadence">
                  <Select value={bill.cadence} onChange={(e) => setBill({ ...bill, cadence: e.target.value })}>
                    <option value="weekly">Weekly</option><option value="monthly">Monthly</option><option value="yearly">Yearly</option>
                  </Select>
                </Field>
                <Field label="Category"><TextInput value={bill.category} onChange={(e) => setBill({ ...bill, category: e.target.value })} /></Field>
                <Field label="Pay from">
                  <Select value={bill.paymentAccount} onChange={(e) => setBill({ ...bill, paymentAccount: e.target.value })}>
                    <option value="main">Main</option><option value="savings">Savings</option>
                  </Select>
                </Field>
              </div>
              <Button type="submit" intent="primary">Add bill</Button>
              <ul className="space-y-2 text-sm">
                {billStatuses.map(({ bill: b, status }) => (
                  <li key={b.id} className={cn("flex flex-wrap items-center justify-between gap-2 rounded-xl bg-paper/70 px-3 py-2.5", paidFlash[b.id] && "is-done-card")}>
                    <span className="flex min-w-0 flex-wrap items-center gap-2">
                      <span className="font-medium">{b.name}</span>
                      <span className="num text-xs text-muted">{fmt(b.amountMinor, b.currency)} · {b.nextDue}</span>
                      <Badge tone={status === "overdue" ? "danger" : status === "due_soon" ? "warn" : status === "paid" ? "good" : status === "cancelled" ? "neutral" : "accent"}>
                        {status.replace("_", " ")}
                      </Badge>
                      <Sample source={b.source} />
                      {paidFlash[b.id] ? <Badge tone="good"><Check className="size-3" />Paid</Badge> : null}
                    </span>
                    <span className="flex flex-wrap gap-1.5">
                      <ConfirmAction
                        title="Record bill payment?"
                        description="Creates a confirmed expense transaction and advances the due date safely."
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
                      <Button
                        size="sm"
                        intent="ghost"
                        onClick={() => {
                          setEditingBill(b);
                          setBillEditForm({
                            name: b.name,
                            amount: b.currency === "JPY" ? String(b.amountMinor) : String(b.amountMinor / 100),
                            nextDue: b.nextDue,
                            cadence: b.cadence,
                            category: b.category,
                          });
                        }}
                      >
                        Edit
                      </Button>
                      <Button
                        size="sm"
                        intent="ghost"
                        onClick={() =>
                          void commit(
                            () => updateBill({ data: { id: b.id, active: !b.active, status: b.active ? "cancelled" : "upcoming" } }),
                            b.active ? "Bill paused" : "Bill resumed",
                          )
                        }
                      >
                        {b.active ? "Pause" : "Resume"}
                      </Button>
                      <ConfirmButton size="sm" intent="ghost" confirmTitle="Delete bill?" onConfirm={() => commit(() => deleteBill({ data: { id: b.id } }), "Bill deleted")}>Delete</ConfirmButton>
                    </span>
                  </li>
                ))}
              </ul>
            </form>
          </div>
        ) : null}
      </div>

      <p className="text-xs text-muted">
        Supported currencies: {CURRENCIES.join(", ")}. Internal transfers never count as income or expenses. Investment allocations represent recorded contributions, not external brokerage purchases.
      </p>

      {/* Edit Transaction Modal */}
      <Modal open={Boolean(editingTx)} onClose={() => setEditingTx(null)} title="Edit transaction">
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!editingTx) return;
            void commit(
              () => updateTransaction({ data: { id: editingTx.id, ...txEditForm, currency: editingTx.currency } }),
              "Transaction updated",
            ).then((ok) => ok && setEditingTx(null));
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Type">
              <Select value={txEditForm.kind} onChange={(e) => setTxEditForm({ ...txEditForm, kind: e.target.value })}>
                <option value="expense">Expense</option>
                <option value="income">Income</option>
                <option value="refund">Refund</option>
                <option value="transfer">Transfer</option>
              </Select>
            </Field>
            <Field label="Amount"><TextInput value={txEditForm.amount} onChange={(e) => setTxEditForm({ ...txEditForm, amount: e.target.value })} inputMode="decimal" /></Field>
            <Field label="Category"><TextInput value={txEditForm.category} onChange={(e) => setTxEditForm({ ...txEditForm, category: e.target.value })} /></Field>
            <Field label="Date"><TextInput type="date" value={txEditForm.occurredOn} onChange={(e) => setTxEditForm({ ...txEditForm, occurredOn: e.target.value })} /></Field>
          </div>
          <Field label="Description"><TextInput value={txEditForm.note} onChange={(e) => setTxEditForm({ ...txEditForm, note: e.target.value })} /></Field>
          <div className="flex justify-end gap-2">
            <Button type="button" intent="ghost" onClick={() => setEditingTx(null)}>Cancel</Button>
            <Button type="submit" intent="primary">Save changes</Button>
          </div>
        </form>
      </Modal>

      {/* Edit Bill Modal */}
      <Modal open={Boolean(editingBill)} onClose={() => setEditingBill(null)} title="Edit bill">
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!editingBill) return;
            void commit(
              () => updateBill({ data: { id: editingBill.id, ...billEditForm } }),
              "Bill updated",
            ).then((ok) => ok && setEditingBill(null));
          }}
        >
          <Field label="Name"><TextInput value={billEditForm.name} onChange={(e) => setBillEditForm({ ...billEditForm, name: e.target.value })} /></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Amount"><TextInput value={billEditForm.amount} onChange={(e) => setBillEditForm({ ...billEditForm, amount: e.target.value })} inputMode="decimal" /></Field>
            <Field label="Next due"><TextInput type="date" value={billEditForm.nextDue} onChange={(e) => setBillEditForm({ ...billEditForm, nextDue: e.target.value })} /></Field>
            <Field label="Category"><TextInput value={billEditForm.category} onChange={(e) => setBillEditForm({ ...billEditForm, category: e.target.value })} /></Field>
            <Field label="Cadence">
              <Select value={billEditForm.cadence} onChange={(e) => setBillEditForm({ ...billEditForm, cadence: e.target.value })}>
                <option value="weekly">Weekly</option><option value="monthly">Monthly</option><option value="yearly">Yearly</option>
              </Select>
            </Field>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" intent="ghost" onClick={() => setEditingBill(null)}>Cancel</Button>
            <Button type="submit" intent="primary">Save changes</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

function AccountCard({
  icon: Icon,
  label,
  value,
  sub,
  tone,
}: {
  icon: typeof Wallet;
  label: string;
  value: string;
  sub: string;
  tone?: "good" | "accent";
}) {
  return (
    <div className="card-interactive group rounded-2xl border border-line/65 bg-card p-4 shadow-card">
      <div className="flex items-center gap-2 text-xs text-muted">
        <span className={cn("grid size-8 place-items-center rounded-xl transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-3", tone === "good" ? "bg-good-soft text-good" : tone === "accent" ? "bg-accent-soft text-accent" : "bg-paper text-ink")}>
          <Icon className="size-4" />
        </span>
        <span>{label}</span>
      </div>
      <p className={cn("num mt-2 font-display text-3xl", tone === "good" && "text-good", tone === "accent" && "text-accent")}>{value}</p>
      <p className="mt-1 text-[11px] text-muted">{sub}</p>
    </div>
  );
}

function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "good" }) {
  return (
    <div className="card-interactive rounded-2xl border border-line/65 bg-card p-4 shadow-card">
      <p className="text-xs text-muted">{label}</p>
      <p className={cn("num mt-1 font-display text-2xl", tone === "good" && "text-good")}>{value}</p>
      {sub ? <p className="mt-1 text-[11px] text-muted">{sub}</p> : null}
    </div>
  );
}
