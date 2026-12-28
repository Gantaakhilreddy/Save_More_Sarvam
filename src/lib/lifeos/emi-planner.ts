/**
 * Deterministic Smart EMI Calculator, Intelligent 5-Rule Borrowing Engine,
 * Financial Health Score & Savings Gamification Badges.
 *
 * Pure TypeScript math — ZERO LLM arithmetic, ZERO database calls.
 * Always distinguishes indicative lender eligibility from personal financial
 * comfort and never guarantees loan approval.
 */

export type LoanType =
  | "home"
  | "car"
  | "personal"
  | "education"
  | "business"
  | "credit_card"
  | "custom";

export type RuleStatus = "green" | "yellow" | "red";

export type LoanMeta = {
  id: LoanType;
  label: string;
  defaultRate: number;
  defaultTenureYears: number;
  maxTenureYears: number;
  defaultDownPaymentPct: number;
  description: string;
};

export const LOAN_TYPES: readonly LoanMeta[] = [
  {
    id: "home",
    label: "Home Loan",
    defaultRate: 8.5,
    defaultTenureYears: 20,
    maxTenureYears: 30,
    defaultDownPaymentPct: 20,
    description: "Validated with the 20-30-40 Home Loan Rule + FOIR.",
  },
  {
    id: "car",
    label: "Car Loan",
    defaultRate: 9.25,
    defaultTenureYears: 4,
    maxTenureYears: 7,
    defaultDownPaymentPct: 20,
    description: "Validated with the 20/4/10 Car Loan Rule + ownership cost.",
  },
  {
    id: "personal",
    label: "Personal Loan",
    defaultRate: 13.5,
    defaultTenureYears: 3,
    maxTenureYears: 5,
    defaultDownPaymentPct: 0,
    description: "Unsecured loan checked against 30% core & 40% total EMI caps.",
  },
  {
    id: "education",
    label: "Education Loan",
    defaultRate: 9.5,
    defaultTenureYears: 7,
    maxTenureYears: 15,
    defaultDownPaymentPct: 0,
    description: "Checked against sustainable take-home repayment limits.",
  },
  {
    id: "business",
    label: "Business Loan",
    defaultRate: 14.0,
    defaultTenureYears: 5,
    maxTenureYears: 10,
    defaultDownPaymentPct: 10,
    description: "Evaluated conservatively on personal take-home cash flow.",
  },
  {
    id: "credit_card",
    label: "Credit Card EMI",
    defaultRate: 16.0,
    defaultTenureYears: 1,
    maxTenureYears: 3,
    defaultDownPaymentPct: 0,
    description: "Avoids double-counting existing card minimum dues.",
  },
  {
    id: "custom",
    label: "Custom Loan",
    defaultRate: 10.0,
    defaultTenureYears: 5,
    maxTenureYears: 30,
    defaultDownPaymentPct: 0,
    description: "Flexible custom loan terms evaluated by the full rules engine.",
  },
] as const;

export type EmiInput = {
  loanType: LoanType;
  monthlyIncome: number; // Take-home salary / income (major currency units)
  assetOrLoanAmount: number; // Property/car price OR principal loan amount
  annualInterestRate: number; // % p.a. (0 allowed)
  tenureMonths: number; // >= 1
  downPayment: number; // Upfront amount (for asset loans like home/car)
  existingEmis: number; // Other monthly loan EMIs already being paid
  creditCardMinDues: number; // Current minimum dues on cards
  monthlyExpenses: number; // Regular living expenses (non-EMI)
  currentSavings: number; // Saved cash available (used for down payment gap)
  // Optional extras
  registrationAndTaxes?: number; // Home loan registration/stamp duty/taxes
  carMonthlyFuel?: number;
  carMonthlyInsurance?: number;
  carMonthlyMaintenance?: number;
  lenderFoirLimitPct?: number; // Indicative lender range 40–50% (default 45%)
  isCreditCardConversion?: boolean; // When true, avoids double-counting card min dues
};

export type AmortizationPoint = {
  month: number;
  year: number;
  emi: number;
  principalPaid: number;
  interestPaid: number;
  balance: number;
};

export type YearlyAmortizationPoint = {
  year: number;
  label: string;
  principalPaid: number;
  interestPaid: number;
  balance: number;
};

export type FinancialRuleResult = {
  id: string;
  title: string;
  status: RuleStatus;
  currentPct: number;
  limitPct: number;
  remainingCapacity: number; // Major currency units (>= 0) or shortfall (<= 0)
  passed: boolean;
  summary: string;
  recommendation: string;
  details?: Record<string, number | string | boolean>;
};

export type EmiAnalysis = {
  valid: boolean;
  error?: string;
  loanType: LoanType;
  monthlyIncome: number;
  principal: number;
  downPayment: number;
  downPaymentPct: number;
  annualInterestRate: number;
  tenureMonths: number;
  monthlyEmi: number;
  totalInterest: number;
  totalRepayment: number;
  remainingMonthlyIncome: number; // income - existingEmis - effectiveCardDues - proposedEmi - monthlyExpenses
  debtToIncomePct: number; // total monthly debt / income * 100
  foirPct: number;
  lenderFoirLimitPct: number;
  affordabilityScore: number; // 0..100 deterministic score
  recommendedMaxEmi: number; // Min of 30% core & remaining 40% total headroom
  recommendedMaxLoan: number;
  recommendedTenureMonths: number;
  monthlyOwnershipCost: number; // For car loans includes fuel/insurance/maintenance
  additionalSavingsNeeded: number; // Home/car down payment + registration gap
  rules: FinancialRuleResult[];
  monthlySchedule: AmortizationPoint[];
  yearlySchedule: YearlyAmortizationPoint[];
  disclaimer: string;
};

function round2(n: number): number {
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function safeNonNeg(n: number | undefined): number {
  return typeof n === "number" && Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * Standard reducing-balance EMI formula:
 *   EMI = P × r × (1 + r)^n / ((1 + r)^n − 1)
 * Cleanly handles zero-interest loans (EMI = P / n) and invalid inputs.
 */
export function calculateMonthlyEmi(principal: number, annualRatePct: number, tenureMonths: number): number {
  const p = safeNonNeg(principal);
  const n = Math.floor(safeNonNeg(tenureMonths));
  if (p <= 0 || n <= 0) return 0;
  const r = safeNonNeg(annualRatePct) / 12 / 100;
  if (r === 0) return round2(p / n);
  const factor = Math.pow(1 + r, n);
  if (!Number.isFinite(factor) || factor <= 1) return round2(p / n);
  return round2((p * r * factor) / (factor - 1));
}

/** Inverse formula: maximum principal affordable for a target monthly EMI. */
export function maxPrincipalFromEmi(maxEmi: number, annualRatePct: number, tenureMonths: number): number {
  const emi = safeNonNeg(maxEmi);
  const n = Math.floor(safeNonNeg(tenureMonths));
  if (emi <= 0 || n <= 0) return 0;
  const r = safeNonNeg(annualRatePct) / 12 / 100;
  if (r === 0) return round2(emi * n);
  const factor = Math.pow(1 + r, n);
  if (!Number.isFinite(factor) || factor <= 1) return round2(emi * n);
  return round2((emi * (factor - 1)) / (r * factor));
}

/** Recommend shortest sustainable tenure (months) whose EMI fits `targetMaxEmi`. */
export function recommendTenureMonths(
  principal: number,
  annualRatePct: number,
  targetMaxEmi: number,
  maxAllowedMonths = 360,
): number {
  const p = safeNonNeg(principal);
  const cap = safeNonNeg(targetMaxEmi);
  if (p <= 0 || cap <= 0) return 0;
  for (let m = 12; m <= maxAllowedMonths; m += 12) {
    if (calculateMonthlyEmi(p, annualRatePct, m) <= cap) return m;
  }
  return maxAllowedMonths;
}

function buildSchedules(principal: number, annualRatePct: number, tenureMonths: number, emi: number) {
  const monthlySchedule: AmortizationPoint[] = [];
  const yearlyMap = new Map<number, YearlyAmortizationPoint>();
  const r = safeNonNeg(annualRatePct) / 12 / 100;
  let balance = safeNonNeg(principal);
  const n = Math.floor(safeNonNeg(tenureMonths));

  for (let m = 1; m <= n; m += 1) {
    const interestPaid = r === 0 ? 0 : round2(balance * r);
    const principalPaid =
      m === n ? round2(balance) : round2(Math.min(balance, Math.max(0, emi - interestPaid)));
    const actualEmi = round2(principalPaid + interestPaid);
    balance = round2(Math.max(0, balance - principalPaid));
    const year = Math.ceil(m / 12);

    monthlySchedule.push({ month: m, year, emi: actualEmi, principalPaid, interestPaid, balance });

    const prev = yearlyMap.get(year) ?? {
      year,
      label: `Y${year}`,
      principalPaid: 0,
      interestPaid: 0,
      balance,
    };
    prev.principalPaid = round2(prev.principalPaid + principalPaid);
    prev.interestPaid = round2(prev.interestPaid + interestPaid);
    prev.balance = balance;
    yearlyMap.set(year, prev);
  }

  return { monthlySchedule, yearlySchedule: [...yearlyMap.values()] };
}

function statusFromRatio(pct: number, limit: number, warnBuffer = 0.85): RuleStatus {
  if (pct > limit) return "red";
  if (pct >= limit * warnBuffer) return "yellow";
  return "green";
}

export function analyzeLoanAndRules(raw: EmiInput): EmiAnalysis {
  const income = safeNonNeg(raw.monthlyIncome);
  const assetAmount = safeNonNeg(raw.assetOrLoanAmount);
  const downPayment = Math.min(assetAmount, safeNonNeg(raw.downPayment));
  const rate = clamp(Number.isFinite(raw.annualInterestRate) ? raw.annualInterestRate : 0, 0, 60);
  const tenureMonths = Math.floor(safeNonNeg(raw.tenureMonths));
  const existingEmis = safeNonNeg(raw.existingEmis);
  const cardDues = safeNonNeg(raw.creditCardMinDues);
  const expenses = safeNonNeg(raw.monthlyExpenses);
  const savings = safeNonNeg(raw.currentSavings);
  const regTaxes = safeNonNeg(raw.registrationAndTaxes);
  const lenderFoirLimitPct = clamp(raw.lenderFoirLimitPct ?? 45, 35, 60);

  const disclaimer =
    "Indicative financial planning estimate based on your entered take-home income and obligations. Lender eligibility differs from personal comfort and never guarantees loan approval.";

  if (income <= 0 || tenureMonths <= 0) {
    return {
      valid: false,
      error: income <= 0 ? "Enter a valid monthly take-home income greater than 0." : "Enter a valid loan tenure.",
      loanType: raw.loanType,
      monthlyIncome: income,
      principal: 0,
      downPayment,
      downPaymentPct: 0,
      annualInterestRate: rate,
      tenureMonths,
      monthlyEmi: 0,
      totalInterest: 0,
      totalRepayment: 0,
      remainingMonthlyIncome: 0,
      debtToIncomePct: 0,
      foirPct: 0,
      lenderFoirLimitPct,
      affordabilityScore: 0,
      recommendedMaxEmi: 0,
      recommendedMaxLoan: 0,
      recommendedTenureMonths: 0,
      monthlyOwnershipCost: 0,
      additionalSavingsNeeded: 0,
      rules: [],
      monthlySchedule: [],
      yearlySchedule: [],
      disclaimer,
    };
  }

  const isAssetBacked = raw.loanType === "home" || raw.loanType === "car";
  const principal = round2(Math.max(0, isAssetBacked ? assetAmount - downPayment : assetAmount));
  const downPaymentPct = assetAmount > 0 ? round2((downPayment / assetAmount) * 100) : 0;
  const emi = calculateMonthlyEmi(principal, rate, tenureMonths);
  const { monthlySchedule, yearlySchedule } = buildSchedules(principal, rate, tenureMonths, emi);
  const totalInterest = round2(monthlySchedule.reduce((s, p) => s + p.interestPaid, 0));
  const totalRepayment = round2(principal + totalInterest);

  // Avoid double-counting credit card minimum dues when converting card balance into a card EMI
  const effectiveCardDues = raw.loanType === "credit_card" && raw.isCreditCardConversion ? 0 : cardDues;
  const totalMonthlyDebt = round2(existingEmis + effectiveCardDues + emi);
  const remainingMonthlyIncome = round2(income - totalMonthlyDebt - expenses);

  const coreEmiPct = round2((emi / income) * 100);
  const totalEmiPct = round2((totalMonthlyDebt / income) * 100);
  const foirPct = totalEmiPct;

  const maxCoreEmi = round2(income * 0.3);
  const maxTotalDebt = round2(income * 0.4);
  const remainingTotalHeadroom = round2(maxTotalDebt - existingEmis - effectiveCardDues);
  const recommendedMaxEmi = round2(Math.max(0, Math.min(maxCoreEmi, remainingTotalHeadroom)));
  const recommendedMaxLoan = maxPrincipalFromEmi(recommendedMaxEmi, rate, tenureMonths);
  const recommendedTenureMonths = recommendTenureMonths(
    principal,
    rate,
    Math.max(1, recommendedMaxEmi),
    raw.loanType === "car" ? 48 : 360,
  );

  // Monthly ownership cost (car includes fuel + insurance + maintenance)
  const carExtra =
    raw.loanType === "car"
      ? safeNonNeg(raw.carMonthlyFuel) + safeNonNeg(raw.carMonthlyInsurance) + safeNonNeg(raw.carMonthlyMaintenance)
      : 0;
  const monthlyOwnershipCost = round2(emi + carExtra);

  // Upfront cash gap (down payment + optional registration/taxes vs current savings)
  const minRequiredDown = isAssetBacked ? round2(assetAmount * 0.2) : downPayment;
  const upfrontTarget = Math.max(downPayment, minRequiredDown) + (raw.loanType === "home" ? regTaxes : 0);
  const additionalSavingsNeeded = round2(Math.max(0, upfrontTarget - savings));

  const rules: FinancialRuleResult[] = [];

  // Rule 1: 30% Core EMI Rule
  const coreStatus = statusFromRatio(coreEmiPct, 30);
  rules.push({
    id: "rule_30_core_emi",
    title: "30% Core EMI Rule",
    status: coreStatus,
    currentPct: coreEmiPct,
    limitPct: 30,
    remainingCapacity: round2(maxCoreEmi - emi),
    passed: coreEmiPct <= 30,
    summary:
      coreEmiPct <= 30
        ? `Proposed EMI uses ${coreEmiPct}% of your take-home pay (within the 30% comfort cap).`
        : `Proposed EMI uses ${coreEmiPct}% of your take-home pay — exceeding the 30% cap by ${round2(coreEmiPct - 30)}%.`,
    recommendation:
      coreEmiPct <= 30
        ? "Comfortable core installment level. Keep your emergency fund funded separately."
        : `Increase down payment, choose a longer tenure (around ${Math.round(recommendedTenureMonths / 12)} yrs), or cap loan principal near ${Math.round(maxPrincipalFromEmi(maxCoreEmi, rate, tenureMonths)).toLocaleString("en-IN")}.`,
  });

  // Rule 2: 40% Total EMI Rule
  const totalStatus = statusFromRatio(totalEmiPct, 40);
  rules.push({
    id: "rule_40_total_emi",
    title: "40% Total EMI Rule",
    status: totalStatus,
    currentPct: totalEmiPct,
    limitPct: 40,
    remainingCapacity: round2(maxTotalDebt - totalMonthlyDebt),
    passed: totalEmiPct <= 40,
    summary: `Combined obligations (${raw.isCreditCardConversion && raw.loanType === "credit_card" ? "excluding double-counted card minimum" : "existing EMIs + card dues + new EMI"}) equal ${totalEmiPct}% of take-home income.`,
    recommendation:
      totalEmiPct <= 40
        ? "Your combined debt load stays inside the healthy 40% ceiling."
        : "Consider paying off smaller high-interest loans/card dues before taking on this EMI.",
  });

  // Rule 3: 20-30-40 Home Loan Rule
  if (raw.loanType === "home") {
    const downOk = downPaymentPct >= 20;
    const emiOk = coreEmiPct <= 30;
    const totalOk = totalEmiPct <= 40;
    const allOk = downOk && emiOk && totalOk;
    const maxHomeLoan = maxPrincipalFromEmi(recommendedMaxEmi, rate, tenureMonths);
    const maxHomePrice = round2(maxHomeLoan / 0.8); // Assuming 20% down payment
    const status: RuleStatus = allOk ? "green" : !emiOk && !totalOk ? "red" : "yellow";
    rules.push({
      id: "rule_20_30_40_home",
      title: "20-30-40 Home Loan Rule",
      status,
      currentPct: downPaymentPct,
      limitPct: 20,
      remainingCapacity: round2(downPayment - assetAmount * 0.2),
      passed: allOk,
      summary: `Down payment: ${downPaymentPct}% (min 20%) · Home EMI: ${coreEmiPct}% (max 30%) · Total EMIs: ${totalEmiPct}% (max 40%).`,
      recommendation: allOk
        ? `All three home-buying guardrails pass. Estimated max affordable home price: ${Math.round(maxHomePrice).toLocaleString("en-IN")}.`
        : additionalSavingsNeeded > 0
          ? `Build ${Math.round(additionalSavingsNeeded).toLocaleString("en-IN")} more toward the 20% down payment${regTaxes > 0 ? " + registration/taxes" : ""} before committing.`
          : `Lower property budget toward ${Math.round(maxHomePrice).toLocaleString("en-IN")} so EMI stays comfortable.`,
      details: {
        minDownPayment: round2(assetAmount * 0.2),
        maxAffordableHomePrice: maxHomePrice,
        maxHomeLoan,
        maxHomeEmi: recommendedMaxEmi,
        registrationAndTaxes: regTaxes,
        additionalSavingsNeeded,
      },
    });
  }

  // Rule 4: 20/4/10 Car Loan Rule
  if (raw.loanType === "car") {
    const downOk = downPaymentPct >= 20;
    const tenureOk = tenureMonths <= 48;
    const carEmiPct = round2((emi / income) * 100);
    const emiOk = carEmiPct <= 10;
    const allOk = downOk && tenureOk && emiOk;
    const maxCarEmi = round2(income * 0.1);
    const maxCarLoan = maxPrincipalFromEmi(maxCarEmi, rate, Math.min(tenureMonths, 48));
    const maxCarPrice = round2(maxCarLoan / 0.8);
    const status: RuleStatus = allOk ? "green" : !emiOk || !tenureOk ? "red" : "yellow";
    rules.push({
      id: "rule_20_4_10_car",
      title: "20/4/10 Car Loan Rule",
      status,
      currentPct: carEmiPct,
      limitPct: 10,
      remainingCapacity: round2(maxCarEmi - emi),
      passed: allOk,
      summary: `Down payment: ${downPaymentPct}% (min 20%) · Tenure: ${round2(tenureMonths / 12)} yrs (max 4 yrs) · Car EMI: ${carEmiPct}% (max 10%).`,
      recommendation: allOk
        ? `Fits comfortably under 20/4/10. Estimated monthly ownership cost (with fuel/insurance/maintenance): ${Math.round(monthlyOwnershipCost).toLocaleString("en-IN")}.`
        : `Target a car priced near ${Math.round(maxCarPrice).toLocaleString("en-IN")} with ≥20% down payment and ≤4-year tenure.`,
      details: {
        minDownPayment: round2(assetAmount * 0.2),
        maxCarPrice,
        maxCarEmi,
        affordableLoan: maxCarLoan,
        monthlyOwnershipCost,
        tenureOk,
      },
    });
  }

  // Rule 5: FOIR (Fixed Obligation to Income Ratio) — indicative lender assessment
  const foirStatus: RuleStatus =
    foirPct > lenderFoirLimitPct ? "red" : foirPct >= 40 ? "yellow" : "green";
  rules.push({
    id: "rule_foir",
    title: `FOIR (Lender Range 40–50%, target ≤${lenderFoirLimitPct}%)`,
    status: foirStatus,
    currentPct: foirPct,
    limitPct: lenderFoirLimitPct,
    remainingCapacity: round2(income * (lenderFoirLimitPct / 100) - totalMonthlyDebt),
    passed: foirPct <= lenderFoirLimitPct,
    summary: `Fixed obligations are ${foirPct}% of take-home income. Personal comfort is ≤40%; lenders typically assess 40–50%.`,
    recommendation:
      foirPct <= 40
        ? "Strong personal comfort AND strong indicative lender profile."
        : foirPct <= lenderFoirLimitPct
          ? "Within indicative lender eligibility, but tighter on personal comfort — build extra buffer."
          : "Exceeds typical lender FOIR thresholds; approval odds drop and cash flow stress is high.",
  });

  // Deterministic Affordability Score (0..100)
  let score = 100;
  if (coreEmiPct > 30) score -= Math.min(35, (coreEmiPct - 30) * 1.4);
  if (totalEmiPct > 40) score -= Math.min(35, (totalEmiPct - 40) * 1.4);
  if (remainingMonthlyIncome < 0) score -= 25;
  else if (remainingMonthlyIncome < income * 0.15) score -= 12;
  if (raw.loanType === "home" && downPaymentPct < 20) score -= 12;
  if (raw.loanType === "car") {
    if (downPaymentPct < 20) score -= 10;
    if (tenureMonths > 48) score -= 8;
    if (coreEmiPct > 10) score -= Math.min(20, (coreEmiPct - 10) * 1.2);
  }
  const affordabilityScore = Math.round(clamp(score, 0, 100));

  return {
    valid: true,
    loanType: raw.loanType,
    monthlyIncome: income,
    principal,
    downPayment,
    downPaymentPct,
    annualInterestRate: rate,
    tenureMonths,
    monthlyEmi: emi,
    totalInterest,
    totalRepayment,
    remainingMonthlyIncome,
    debtToIncomePct: totalEmiPct,
    foirPct,
    lenderFoirLimitPct,
    affordabilityScore,
    recommendedMaxEmi,
    recommendedMaxLoan,
    recommendedTenureMonths,
    monthlyOwnershipCost,
    additionalSavingsNeeded,
    rules,
    monthlySchedule,
    yearlySchedule,
    disclaimer,
  };
}

// ---------- Financial Health Score & Savings Gamification Badges ----------

export type AchievementBadge = {
  id: string;
  title: string;
  description: string;
  unlocked: boolean;
  progressPct: number;
  metric: string;
};

export function computeFinancialHealthAndBadges(input: {
  monthlyIncomeMinor: number;
  monthlyExpenseMinor: number;
  savingsBalanceMinor: number;
  investmentsBalanceMinor: number;
  savingsRatePct: number | null;
  upcomingBillsMinor: number;
  totalGoals: number;
  completedGoals: number;
  overdueBillsCount: number;
  transactionCount: number;
}): { healthScore: number; grade: string; badges: AchievementBadge[] } {
  const rate = input.savingsRatePct ?? 0;
  const income = Math.max(0, input.monthlyIncomeMinor);
  const emergencyMonths =
    input.monthlyExpenseMinor > 0 ? input.savingsBalanceMinor / input.monthlyExpenseMinor : input.savingsBalanceMinor > 0 ? 3 : 0;

  let score = 50;
  if (income > 0) {
    if (rate >= 20) score += 25;
    else if (rate >= 10) score += 15;
    else if (rate > 0) score += 5;
    else score -= 10;
  }
  if (emergencyMonths >= 6) score += 15;
  else if (emergencyMonths >= 3) score += 10;
  else if (emergencyMonths >= 1) score += 5;
  if (input.investmentsBalanceMinor > 0) score += 5;
  if (input.completedGoals > 0) score += 5;
  if (input.overdueBillsCount > 0) score -= Math.min(20, input.overdueBillsCount * 7);

  const healthScore = Math.round(clamp(score, 0, 100));
  const grade =
    healthScore >= 85 ? "Excellent" : healthScore >= 70 ? "Strong" : healthScore >= 50 ? "Steady" : "Needs Attention";

  const badges: AchievementBadge[] = [
    {
      id: "first_ledger",
      title: "Money Tracker",
      description: "Record your first 5 transactions in LifeOS.",
      unlocked: input.transactionCount >= 5,
      progressPct: Math.min(100, Math.round((input.transactionCount / 5) * 100)),
      metric: `${Math.min(5, input.transactionCount)}/5 txns`,
    },
    {
      id: "super_saver",
      title: "20%+ Super Saver",
      description: "Reach a 20% monthly savings rate.",
      unlocked: rate >= 20,
      progressPct: Math.min(100, Math.round((Math.max(0, rate) / 20) * 100)),
      metric: `${round2(Math.max(0, rate))}% / 20%`,
    },
    {
      id: "emergency_shield",
      title: "3-Month Safety Shield",
      description: "Build savings covering 3 months of expenses.",
      unlocked: emergencyMonths >= 3,
      progressPct: Math.min(100, Math.round((emergencyMonths / 3) * 100)),
      metric: `${round2(emergencyMonths)} / 3 mo`,
    },
    {
      id: "investor_starter",
      title: "Wealth Builder",
      description: "Start your monthly investment allocation ledger.",
      unlocked: input.investmentsBalanceMinor > 0,
      progressPct: input.investmentsBalanceMinor > 0 ? 100 : 0,
      metric: input.investmentsBalanceMinor > 0 ? "Active" : "Not started",
    },
    {
      id: "bill_ninja",
      title: "On-Time Bill Keeper",
      description: "Keep zero overdue bills this cycle.",
      unlocked: input.overdueBillsCount === 0 && input.transactionCount > 0,
      progressPct: input.overdueBillsCount === 0 ? (input.transactionCount > 0 ? 100 : 0) : 0,
      metric: input.overdueBillsCount === 0 ? "0 overdue" : `${input.overdueBillsCount} overdue`,
    },
    {
      id: "goal_finisher",
      title: "Goal Achiever",
      description: "Complete a dedicated savings goal.",
      unlocked: input.completedGoals > 0,
      progressPct: input.completedGoals > 0 ? 100 : input.totalGoals > 0 ? 40 : 0,
      metric: `${input.completedGoals} completed`,
    },
  ];

  return { healthScore, grade, badges };
}
