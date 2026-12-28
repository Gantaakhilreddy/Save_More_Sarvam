import assert from "node:assert/strict";
import test from "node:test";
import {
  analyzeLoanAndRules,
  calculateMonthlyEmi,
  computeFinancialHealthAndBadges,
  maxPrincipalFromEmi,
} from "./emi-planner.ts";

test("calculateMonthlyEmi matches reducing-balance formula and handles zero-interest", () => {
  // ₹10,00,000 at 8.5% p.a. for 20 years (240 months) -> ~₹8,678.23
  const emi = calculateMonthlyEmi(1_000_000, 8.5, 240);
  assert.ok(Math.abs(emi - 8678.23) < 0.5, `Expected ~8678.23, got ${emi}`);

  // Zero-interest: ₹1,20,000 over 12 months -> ₹10,000
  assert.equal(calculateMonthlyEmi(120_000, 0, 12), 10_000);

  // Edge cases
  assert.equal(calculateMonthlyEmi(0, 9, 12), 0);
  assert.equal(calculateMonthlyEmi(100_000, 9, 0), 0);

  // Inverse loan calculation round-trips cleanly
  const maxLoan = maxPrincipalFromEmi(emi, 8.5, 240);
  assert.ok(Math.abs(maxLoan - 1_000_000) < 200, `Round-trip principal drift: ${maxLoan}`);
});

test("20-30-40 Home Loan Rule validates down payment, core EMI, and total EMI accurately", () => {
  const pass = analyzeLoanAndRules({
    loanType: "home",
    monthlyIncome: 150_000,
    assetOrLoanAmount: 5_000_000,
    annualInterestRate: 8.5,
    tenureMonths: 240,
    downPayment: 1_000_000, // 20%
    existingEmis: 5_000,
    creditCardMinDues: 0,
    monthlyExpenses: 35_000,
    currentSavings: 1_200_000,
    registrationAndTaxes: 200_000,
  });
  assert.equal(pass.valid, true);
  assert.equal(pass.principal, 4_000_000);
  const homeRule = pass.rules.find((r) => r.id === "rule_20_30_40_home");
  assert.ok(homeRule);
  assert.equal(homeRule.passed, true);
  assert.equal(homeRule.status, "green");
  assert.equal(pass.additionalSavingsNeeded, 0);

  // Unaffordable home loan triggers red warnings
  const fail = analyzeLoanAndRules({
    loanType: "home",
    monthlyIncome: 60_000,
    assetOrLoanAmount: 6_000_000,
    annualInterestRate: 9,
    tenureMonths: 240,
    downPayment: 300_000, // only 5%
    existingEmis: 10_000,
    creditCardMinDues: 2_000,
    monthlyExpenses: 25_000,
    currentSavings: 100_000,
  });
  assert.equal(fail.rules.find((r) => r.id === "rule_30_core_emi")?.status, "red");
  assert.equal(fail.rules.find((r) => r.id === "rule_40_total_emi")?.status, "red");
  assert.equal(fail.rules.find((r) => r.id === "rule_foir")?.status, "red");
  assert.ok(fail.additionalSavingsNeeded > 0);
});

test("20/4/10 Car Loan Rule computes ownership cost and flags tenure/EMI violations", () => {
  const res = analyzeLoanAndRules({
    loanType: "car",
    monthlyIncome: 100_000,
    assetOrLoanAmount: 1_200_000,
    annualInterestRate: 9.25,
    tenureMonths: 60, // 5 yrs > 4 yr rule
    downPayment: 240_000, // 20%
    existingEmis: 0,
    creditCardMinDues: 0,
    monthlyExpenses: 30_000,
    currentSavings: 300_000,
    carMonthlyFuel: 5_000,
    carMonthlyInsurance: 1_500,
    carMonthlyMaintenance: 1_000,
  });
  const carRule = res.rules.find((r) => r.id === "rule_20_4_10_car");
  assert.ok(carRule);
  assert.equal(carRule.passed, false);
  assert.equal(res.monthlyOwnershipCost, res.monthlyEmi + 7_500);
});

test("Credit card EMI conversion avoids double-counting existing card minimum dues", () => {
  const withoutConv = analyzeLoanAndRules({
    loanType: "credit_card",
    monthlyIncome: 80_000,
    assetOrLoanAmount: 60_000,
    annualInterestRate: 16,
    tenureMonths: 12,
    downPayment: 0,
    existingEmis: 5_000,
    creditCardMinDues: 3_000,
    monthlyExpenses: 20_000,
    currentSavings: 50_000,
    isCreditCardConversion: false,
  });
  const withConv = analyzeLoanAndRules({
    loanType: "credit_card",
    monthlyIncome: 80_000,
    assetOrLoanAmount: 60_000,
    annualInterestRate: 16,
    tenureMonths: 12,
    downPayment: 0,
    existingEmis: 5_000,
    creditCardMinDues: 3_000,
    monthlyExpenses: 20_000,
    currentSavings: 50_000,
    isCreditCardConversion: true,
  });
  assert.ok(withConv.foirPct < withoutConv.foirPct);
});

test("Financial Health Score & Savings Gamification Badges unlock deterministically", () => {
  const res = computeFinancialHealthAndBadges({
    monthlyIncomeMinor: 10_000_000, // ₹1,00,000
    monthlyExpenseMinor: 4_000_000, // ₹40,000
    savingsBalanceMinor: 15_000_000, // ₹1,50,000 (>3 mo)
    investmentsBalanceMinor: 2_000_000,
    savingsRatePct: 25,
    upcomingBillsMinor: 500_000,
    totalGoals: 2,
    completedGoals: 1,
    overdueBillsCount: 0,
    transactionCount: 12,
  });
  assert.ok(res.healthScore >= 85);
  assert.equal(res.grade, "Excellent");
  assert.ok(res.badges.every((b) => b.unlocked));
});
