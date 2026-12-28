import { Link } from "@tanstack/react-router";
import {
  AlertTriangle,
  Award,
  Briefcase,
  Calculator,
  Car,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CreditCard,
  GraduationCap,
  Home,
  ShieldCheck,
  Sparkles,
  User,
  Wallet,
} from "lucide-react";
import { useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Badge, Button, Card, Field, Select, TextInput } from "@/components/life/ui";
import {
  analyzeLoanAndRules,
  computeFinancialHealthAndBadges,
  LOAN_TYPES,
  type LoanType,
  type RuleStatus,
} from "@/lib/lifeos/emi-planner";
import { formatMoney } from "@/lib/lifeos/logic";
import { cn } from "@/lib/utils";

const LOAN_ICONS: Record<LoanType, typeof Home> = {
  home: Home,
  car: Car,
  personal: User,
  education: GraduationCap,
  business: Briefcase,
  credit_card: CreditCard,
  custom: Calculator,
};

const RULE_STYLES: Record<RuleStatus, { border: string; bg: string; badge: "good" | "warn" | "danger"; bar: string; label: string }> = {
  green: { border: "border-good/35", bg: "bg-good-soft/35", badge: "good", bar: "bg-good", label: "Within limit" },
  yellow: { border: "border-warn/40", bg: "bg-warn-soft/35", badge: "warn", bar: "bg-warn", label: "Approaching limit" },
  red: { border: "border-danger/35", bg: "bg-danger/8", badge: "danger", bar: "bg-danger", label: "Exceeds limit" },
};

const PIE_COLORS = ["#245b87", "#e08e2f"];

export function SmartEmiPlanner({
  defaultMonthlyIncome,
  defaultMonthlyExpenses,
  defaultCurrentSavings,
  defaultInvestments,
  savingsRatePct,
  upcomingBillsMinor,
  totalGoals,
  completedGoals,
  overdueBillsCount,
  transactionCount,
  currency,
  locale,
}: {
  defaultMonthlyIncome: number;
  defaultMonthlyExpenses: number;
  defaultCurrentSavings: number;
  defaultInvestments: number;
  savingsRatePct: number | null;
  upcomingBillsMinor: number;
  totalGoals: number;
  completedGoals: number;
  overdueBillsCount: number;
  transactionCount: number;
  currency: string;
  locale: string;
}) {
  const toMajor = (minor: number) => (currency === "JPY" ? Math.round(minor) : Math.round(minor / 100));
  const fmtMajor = (val: number) => {
    const minor = currency === "JPY" ? Math.round(val) : Math.round(val * 100);
    return formatMoney(minor, currency, locale);
  };

  const [loanType, setLoanType] = useState<LoanType>("home");
  const [income, setIncome] = useState(() => String(toMajor(defaultMonthlyIncome) || 100000));
  const [amount, setAmount] = useState("4000000");
  const [rate, setRate] = useState("8.5");
  const [tenureUnit, setTenureUnit] = useState<"years" | "months">("years");
  const [tenureVal, setTenureVal] = useState("20");
  const [downPayment, setDownPayment] = useState("800000");
  const [existingEmis, setExistingEmis] = useState("0");
  const [cardDues, setCardDues] = useState("0");
  const [expenses, setExpenses] = useState(() => String(toMajor(defaultMonthlyExpenses) || 25000));
  const [regTaxes, setRegTaxes] = useState("0");
  const [carFuel, setCarFuel] = useState("4500");
  const [carInsurance, setCarInsurance] = useState("1500");
  const [carMaintenance, setCarMaintenance] = useState("1000");
  const [foirLimit, setFoirLimit] = useState("45");
  const [cardConversion, setCardConversion] = useState(false);
  const [showSchedule, setShowSchedule] = useState(false);

  const currentSavingsMajor = toMajor(defaultCurrentSavings);

  function selectLoanType(next: LoanType) {
    setLoanType(next);
    const meta = LOAN_TYPES.find((l) => l.id === next);
    if (!meta) return;
    setRate(String(meta.defaultRate));
    setTenureUnit("years");
    setTenureVal(String(meta.defaultTenureYears));
    if (next === "home") {
      setAmount("4000000");
      setDownPayment("800000");
    } else if (next === "car") {
      setAmount("1200000");
      setDownPayment("240000");
    } else if (next === "personal") {
      setAmount("500000");
      setDownPayment("0");
    } else if (next === "education") {
      setAmount("1000000");
      setDownPayment("0");
    } else if (next === "credit_card") {
      setAmount("100000");
      setDownPayment("0");
      setCardConversion(true);
    } else {
      setDownPayment("0");
    }
  }

  const tenureMonths = useMemo(() => {
    const n = Number(tenureVal) || 0;
    return tenureUnit === "years" ? Math.round(n * 12) : Math.round(n);
  }, [tenureVal, tenureUnit]);

  const analysis = useMemo(
    () =>
      analyzeLoanAndRules({
        loanType,
        monthlyIncome: Number(income) || 0,
        assetOrLoanAmount: Number(amount) || 0,
        annualInterestRate: Number(rate) || 0,
        tenureMonths,
        downPayment: Number(downPayment) || 0,
        existingEmis: Number(existingEmis) || 0,
        creditCardMinDues: Number(cardDues) || 0,
        monthlyExpenses: Number(expenses) || 0,
        currentSavings: currentSavingsMajor,
        registrationAndTaxes: Number(regTaxes) || 0,
        carMonthlyFuel: Number(carFuel) || 0,
        carMonthlyInsurance: Number(carInsurance) || 0,
        carMonthlyMaintenance: Number(carMaintenance) || 0,
        lenderFoirLimitPct: Number(foirLimit) || 45,
        isCreditCardConversion: cardConversion,
      }),
    [
      loanType,
      income,
      amount,
      rate,
      tenureMonths,
      downPayment,
      existingEmis,
      cardDues,
      expenses,
      currentSavingsMajor,
      regTaxes,
      carFuel,
      carInsurance,
      carMaintenance,
      foirLimit,
      cardConversion,
    ],
  );

  const health = useMemo(
    () =>
      computeFinancialHealthAndBadges({
        monthlyIncomeMinor: defaultMonthlyIncome,
        monthlyExpenseMinor: defaultMonthlyExpenses,
        savingsBalanceMinor: defaultCurrentSavings,
        investmentsBalanceMinor: defaultInvestments,
        savingsRatePct,
        upcomingBillsMinor,
        totalGoals,
        completedGoals,
        overdueBillsCount,
        transactionCount,
      }),
    [
      defaultMonthlyIncome,
      defaultMonthlyExpenses,
      defaultCurrentSavings,
      defaultInvestments,
      savingsRatePct,
      upcomingBillsMinor,
      totalGoals,
      completedGoals,
      overdueBillsCount,
      transactionCount,
    ],
  );

  const pieData = [
    { name: "Principal", value: Math.round(analysis.principal) },
    { name: "Total Interest", value: Math.round(analysis.totalInterest) },
  ];

  const scoreTone =
    analysis.affordabilityScore >= 75 ? "text-good" : analysis.affordabilityScore >= 50 ? "text-warn" : "text-danger";

  return (
    <div className="space-y-5">
      {/* Smart EMI Calculator & 5-Rule Borrowing Engine */}
      <Card className="space-y-5 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="home-eyebrow inline-flex items-center gap-1.5">
              <Calculator className="size-3.5" /> Smart Financial Planner
            </p>
            <h2 className="mt-1 font-display text-2xl">Smart EMI Calculator & 5-Rule Borrowing Engine</h2>
            <p className="mt-1 text-xs text-muted">
              Deterministic reducing-balance math using your monthly take-home income as the basis. Zero AI guesswork.
            </p>
          </div>
          <Link to="/assistant">
            <Button size="sm" intent="primary">
              <Sparkles className="size-3.5" /> Ask AI Financial Advisor
            </Button>
          </Link>
        </div>

        {/* Loan Type Pills */}
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Loan type">
          {LOAN_TYPES.map((lt) => {
            const Icon = LOAN_ICONS[lt.id];
            const active = loanType === lt.id;
            return (
              <button
                key={lt.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => selectLoanType(lt.id)}
                className={cn(
                  "motion-control btn-tactile inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-medium",
                  active ? "bg-ink text-paper shadow-sm" : "border border-line bg-paper text-muted hover:text-ink",
                )}
              >
                <Icon className="size-3.5" />
                {lt.label}
              </button>
            );
          })}
        </div>

        {/* Inputs Grid */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Monthly take-home salary" hint={currency}>
            <TextInput value={income} onChange={(e) => setIncome(e.target.value)} inputMode="decimal" />
          </Field>
          <Field label={loanType === "home" ? "Home price" : loanType === "car" ? "Car price" : "Loan amount"} hint={currency}>
            <TextInput value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" />
          </Field>
          <Field label="Annual interest rate (%)" hint="0 allowed">
            <TextInput value={rate} onChange={(e) => setRate(e.target.value)} inputMode="decimal" />
          </Field>
          <Field label="Loan tenure">
            <div className="flex gap-1.5">
              <TextInput value={tenureVal} onChange={(e) => setTenureVal(e.target.value)} inputMode="numeric" />
              <Select value={tenureUnit} onChange={(e) => setTenureUnit(e.target.value as "years" | "months")} className="w-28 shrink-0">
                <option value="years">Years</option>
                <option value="months">Months</option>
              </Select>
            </div>
          </Field>
          <Field label="Down payment" hint={analysis.downPaymentPct ? `${analysis.downPaymentPct}%` : ""}>
            <TextInput value={downPayment} onChange={(e) => setDownPayment(e.target.value)} inputMode="decimal" />
          </Field>
          <Field label="Existing monthly EMIs">
            <TextInput value={existingEmis} onChange={(e) => setExistingEmis(e.target.value)} inputMode="decimal" />
          </Field>
          <Field label="Credit card min. dues">
            <TextInput value={cardDues} onChange={(e) => setCardDues(e.target.value)} inputMode="decimal" />
          </Field>
          <Field label="Monthly living expenses">
            <TextInput value={expenses} onChange={(e) => setExpenses(e.target.value)} inputMode="decimal" />
          </Field>

          {loanType === "home" ? (
            <Field label="Registration & taxes (optional)">
              <TextInput value={regTaxes} onChange={(e) => setRegTaxes(e.target.value)} inputMode="decimal" />
            </Field>
          ) : null}

          {loanType === "car" ? (
            <>
              <Field label="Monthly fuel">
                <TextInput value={carFuel} onChange={(e) => setCarFuel(e.target.value)} inputMode="decimal" />
              </Field>
              <Field label="Monthly insurance">
                <TextInput value={carInsurance} onChange={(e) => setCarInsurance(e.target.value)} inputMode="decimal" />
              </Field>
              <Field label="Monthly maintenance">
                <TextInput value={carMaintenance} onChange={(e) => setCarMaintenance(e.target.value)} inputMode="decimal" />
              </Field>
            </>
          ) : null}

          <Field label="Lender FOIR target (%)" hint="40–50% range">
            <TextInput value={foirLimit} onChange={(e) => setFoirLimit(e.target.value)} inputMode="decimal" />
          </Field>

          {loanType === "credit_card" ? (
            <label className="flex items-center gap-2 self-end pb-2 text-xs text-ink sm:col-span-2">
              <input type="checkbox" checked={cardConversion} onChange={(e) => setCardConversion(e.target.checked)} className="accent-accent" />
              Converting existing card balance (avoids double-counting card min dues)
            </label>
          ) : null}
        </div>

        {/* Live Output KPI Strip */}
        {!analysis.valid ? (
          <p className="rounded-xl bg-warn-soft/50 px-4 py-3 text-sm text-warn">{analysis.error}</p>
        ) : (
          <>
            <div className="stagger grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="card-interactive rounded-2xl border border-line/70 bg-paper/70 p-4">
                <p className="text-xs text-muted">Monthly EMI</p>
                <p className="num mt-1 font-display text-3xl text-accent">{fmtMajor(analysis.monthlyEmi)}</p>
                <p className="mt-1 text-[11px] text-muted">Principal: {fmtMajor(analysis.principal)}</p>
              </div>
              <div className="card-interactive rounded-2xl border border-line/70 bg-paper/70 p-4">
                <p className="text-xs text-muted">Total Interest Payable</p>
                <p className="num mt-1 font-display text-2xl">{fmtMajor(analysis.totalInterest)}</p>
                <p className="mt-1 text-[11px] text-muted">Total repayment: {fmtMajor(analysis.totalRepayment)}</p>
              </div>
              <div className="card-interactive rounded-2xl border border-line/70 bg-paper/70 p-4">
                <p className="text-xs text-muted">Remaining Monthly Income</p>
                <p className={cn("num mt-1 font-display text-2xl", analysis.remainingMonthlyIncome < 0 ? "text-danger" : "text-good")}>
                  {fmtMajor(analysis.remainingMonthlyIncome)}
                </p>
                <p className="mt-1 text-[11px] text-muted">DTI: {analysis.debtToIncomePct}% · FOIR: {analysis.foirPct}%</p>
              </div>
              <div className="card-interactive rounded-2xl border border-line/70 bg-paper/70 p-4">
                <p className="text-xs text-muted">Affordability Score</p>
                <p className={cn("num mt-1 font-display text-3xl", scoreTone)}>{analysis.affordabilityScore}/100</p>
                <p className="mt-1 text-[11px] text-muted">
                  Max loan: {fmtMajor(analysis.recommendedMaxLoan)} · Rec: {Math.round(analysis.recommendedTenureMonths / 12)}y
                </p>
              </div>
            </div>

            {loanType === "car" ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-accent/25 bg-accent-soft/45 px-4 py-2.5 text-xs">
                <span className="font-medium text-ink">Estimated Monthly Car Ownership Cost (EMI + Fuel + Insurance + Maintenance)</span>
                <span className="num text-base font-semibold text-accent">{fmtMajor(analysis.monthlyOwnershipCost)} / mo</span>
              </div>
            ) : null}

            {/* Interactive Charts */}
            <div className="grid gap-4 lg:grid-cols-[0.9fr_1.5fr]">
              <div className="rounded-2xl border border-line/70 bg-paper/50 p-4">
                <h3 className="font-display text-base">Principal vs Total Interest</h3>
                <div className="mt-2 h-52">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={pieData} dataKey="value" nameKey="name" innerRadius={52} outerRadius={78} paddingAngle={3}>
                        {pieData.map((_, idx) => (
                          <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(v: number) => fmtMajor(v)} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="mt-1 flex justify-center gap-4 text-xs">
                  <span className="inline-flex items-center gap-1.5"><i className="size-2.5 rounded-full bg-[#245b87]" /> Principal</span>
                  <span className="inline-flex items-center gap-1.5"><i className="size-2.5 rounded-full bg-[#e08e2f]" /> Interest</span>
                </div>
              </div>

              <div className="rounded-2xl border border-line/70 bg-paper/50 p-4">
                <h3 className="font-display text-base">Yearly Repayment Schedule</h3>
                <div className="mt-2 h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={analysis.yearlySchedule.slice(0, 30)}>
                      <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                      <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} width={56} tickFormatter={(v: number) => (v >= 100000 ? `${(v / 100000).toFixed(1)}L` : v >= 1000 ? `${Math.round(v / 1000)}k` : String(v))} />
                      <Tooltip formatter={(v: number) => fmtMajor(v)} />
                      <Bar dataKey="principalPaid" stackId="a" fill="#245b87" name="Principal" radius={[0, 0, 4, 4]} />
                      <Bar dataKey="interestPaid" stackId="a" fill="#e08e2f" name="Interest" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            {/* 5 Intelligent Financial Rules Engine */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="inline-flex items-center gap-2 font-display text-xl">
                  <ShieldCheck className="size-5 text-accent" /> Financial Rules Engine
                </h3>
                <span className="text-xs text-muted">Basis: {fmtMajor(analysis.monthlyIncome)} / mo take-home</span>
              </div>
              <div className="stagger grid gap-3 md:grid-cols-2">
                {analysis.rules.map((rule) => {
                  const st = RULE_STYLES[rule.status];
                  const fillPct = Math.min(100, Math.round((rule.currentPct / Math.max(1, rule.limitPct)) * 100));
                  return (
                    <div key={rule.id} className={cn("rounded-2xl border p-4 transition-all", st.border, st.bg)}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-sm text-ink">{rule.title}</span>
                        <Badge tone={st.badge}>
                          {rule.status === "green" ? <CheckCircle2 className="size-3" /> : <AlertTriangle className="size-3" />}
                          {st.label}
                        </Badge>
                      </div>
                      <div className="mt-2.5 flex items-baseline justify-between text-xs">
                        <span className="num font-semibold text-ink">{rule.currentPct}%</span>
                        <span className="text-muted">Limit: {rule.limitPct}%</span>
                      </div>
                      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-card">
                        <div className={cn("progress-sheen h-full rounded-full", st.bar)} style={{ width: `${fillPct}%` }} />
                      </div>
                      <p className="mt-2 text-xs text-ink/90">{rule.summary}</p>
                      <p className="mt-1 text-xs text-muted">{rule.recommendation}</p>
                      <p className="num mt-1.5 text-[11px] font-medium text-muted">
                        {rule.remainingCapacity >= 0
                          ? `Remaining capacity: ${fmtMajor(rule.remainingCapacity)}`
                          : `Over limit by: ${fmtMajor(Math.abs(rule.remainingCapacity))}`}
                      </p>
                    </div>
                  );
                })}
              </div>
              <p className="text-[11px] text-muted">{analysis.disclaimer}</p>
            </div>

            {/* Collapsible Monthly Schedule */}
            <div>
              <Button size="sm" intent="quiet" onClick={() => setShowSchedule((v) => !v)}>
                {showSchedule ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
                {showSchedule ? "Hide monthly schedule" : `View monthly schedule (${analysis.monthlySchedule.length} months)`}
              </Button>
              {showSchedule ? (
                <div className="mt-3 max-h-64 overflow-auto rounded-2xl border border-line">
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 bg-card text-muted">
                      <tr>
                        <th className="px-3 py-2">Month</th>
                        <th className="px-3 py-2">EMI</th>
                        <th className="px-3 py-2">Principal</th>
                        <th className="px-3 py-2">Interest</th>
                        <th className="px-3 py-2">Balance</th>
                      </tr>
                    </thead>
                    <tbody>
                      {analysis.monthlySchedule.slice(0, 60).map((row) => (
                        <tr key={row.month} className="border-t border-line/60">
                          <td className="num px-3 py-1.5">{row.month}</td>
                          <td className="num px-3 py-1.5 font-medium">{fmtMajor(row.emi)}</td>
                          <td className="num px-3 py-1.5 text-accent">{fmtMajor(row.principalPaid)}</td>
                          <td className="num px-3 py-1.5 text-warn">{fmtMajor(row.interestPaid)}</td>
                          <td className="num px-3 py-1.5 text-muted">{fmtMajor(row.balance)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </div>
          </>
        )}
      </Card>

      {/* Financial Health Score & Savings Gamification Badges */}
      <Card className="space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="home-eyebrow inline-flex items-center gap-1.5">
              <Award className="size-3.5" /> Financial Health & Savings Gamification
            </p>
            <h2 className="mt-1 font-display text-2xl">Health Score & Achievement Badges</h2>
          </div>
          <div className="flex items-center gap-3 rounded-2xl border border-line bg-paper px-4 py-2">
            <Wallet className="size-5 text-accent" />
            <div>
              <p className="num font-display text-2xl leading-none">{health.healthScore}/100</p>
              <p className="text-[11px] font-medium text-muted">{health.grade}</p>
            </div>
          </div>
        </div>

        <div className="stagger grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {health.badges.map((b) => (
            <div
              key={b.id}
              className={cn(
                "card-interactive rounded-2xl border p-4",
                b.unlocked ? "is-done-card border-good/35" : "border-line/70 bg-paper/50",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className={cn(
                      "grid size-8 shrink-0 place-items-center rounded-xl",
                      b.unlocked ? "bg-good text-white" : "bg-ink/8 text-muted",
                    )}
                  >
                    <Award className="size-4" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-ink">{b.title}</p>
                    <p className="text-[11px] text-muted">{b.metric}</p>
                  </div>
                </div>
                <Badge tone={b.unlocked ? "good" : "neutral"}>{b.unlocked ? "Unlocked" : `${b.progressPct}%`}</Badge>
              </div>
              <p className="mt-2 text-xs text-muted">{b.description}</p>
              <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-line/70">
                <div
                  className={cn("progress-sheen h-full rounded-full", b.unlocked ? "bg-good" : "bg-accent")}
                  style={{ width: `${b.progressPct}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
