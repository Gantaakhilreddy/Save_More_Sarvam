import assert from "node:assert/strict";
import test from "node:test";
import {
  auditBillDeterministically,
  detectPurchaseCategory,
  evaluateImpulsePurchase,
  extractFilingFieldsFromText,
  maskSensitiveBillText,
  optimizeCardForPurchase,
  parseRawBillText,
  scoreFilingSafety,
  type CreditCardProfile,
} from "./fin-intel.ts";

test("maskSensitiveBillText masks card numbers, OTPs, and phone numbers", () => {
  const masked = maskSensitiveBillText("Card 4111 2222 3333 4444 OTP: 482910 Call 9876543210");
  assert.ok(!masked.includes("4111"));
  assert.ok(masked.includes("4444"));
  assert.ok(masked.includes("[MASKED]"));
  assert.ok(!masked.includes("9876543210"));
});

test("Bill & Fee Hunter catches hidden service charge, duplicate item, and computes savings", () => {
  const res = auditBillDeterministically({
    merchant: "City Cafe",
    billDate: "2026-12-28",
    currency: "INR",
    items: [
      { name: "Latte", qty: 1, unitPriceMinor: 25000, amountMinor: 25000 },
      { name: "Latte", qty: 1, unitPriceMinor: 25000, amountMinor: 25000 },
      { name: "Sandwich", qty: 1, unitPriceMinor: 35000, amountMinor: 35000 },
    ],
    fees: [{ label: "Service Charge", amountMinor: 10000 }],
    subtotalMinor: 85000,
    taxMinor: 4250,
    taxRatePct: 5,
    discountMinor: 0,
    originalTotalMinor: 99250,
  });
  assert.equal(res.status, "review_required");
  assert.ok(res.issues.some((i) => i.kind === "duplicate_item"));
  assert.ok(res.issues.some((i) => i.kind === "service_fee"));
  assert.ok(res.excessMinor > 0);
  assert.ok(res.complaintText.includes("City Cafe"));
});

test("parseRawBillText extracts merchant, subtotal, GST, fee, and total from pasted SMS/receipt", () => {
  const parsed = parseRawBillText(
    "Fresh Mart\n2026-12-28\nSubtotal: 1000\nGST: 50\nConvenience Fee 100\nGrand Total: ₹1,150",
  );
  assert.equal(parsed.merchant, "Fresh Mart");
  assert.equal(parsed.billDate, "2026-12-28");
  assert.equal(parsed.originalTotalMinor, 115000);
  assert.equal(parsed.fees.length, 1);
});

test("Impulse Guard applies 30%/40% EMI guidelines and computes deterministic risk", () => {
  const safe = evaluateImpulsePurchase({
    itemName: "Study Desk",
    amountMinor: 1000000, // ₹10,000
    monthlyIncomeMinor: 10000000, // ₹1,00,000
    monthlyExpensesMinor: 3000000,
    existingEmisMinor: 0,
    savingsBalanceMinor: 20000000,
    emergencyReserveMinor: 5000000,
    availableBudgetMinor: 4000000,
    tenureMonths: 12,
    annualRatePct: 12,
  });
  assert.equal(safe.verdict, "affordable");
  assert.equal(safe.exceedsCoreRule, false);

  const risky = evaluateImpulsePurchase({
    itemName: "Luxury Watch",
    amountMinor: 15000000,
    monthlyIncomeMinor: 5000000,
    monthlyExpensesMinor: 2500000,
    existingEmisMinor: 1200000,
    savingsBalanceMinor: 1000000,
    emergencyReserveMinor: 1000000,
    availableBudgetMinor: 500000,
    tenureMonths: 6,
    annualRatePct: 18,
  });
  assert.equal(risky.verdict, "wait");
  assert.equal(risky.exceedsCoreRule, true);
  assert.ok(risky.impulseRiskScore >= 60);
});

test("Bachat Saathi picks best verified card and honors monthly cashback cap", () => {
  assert.equal(detectPurchaseCategory("Amazon online shopping"), "online");
  const cards: CreditCardProfile[] = [
    {
      id: 1,
      cardName: "Card A",
      issuer: "Bank X",
      network: "Visa",
      rewardType: "cashback",
      currency: "INR",
      annualFeeMinor: 0,
      defaultRewardPct: 1,
      categoryRates: { online: 5 },
      monthlyCapMinor: 75000,
      minSpendMinor: 0,
      fxFeePct: 3.5,
      verifiedNote: "Verified",
    },
    {
      id: 2,
      cardName: "Card B",
      issuer: "Bank Y",
      network: "Mastercard",
      rewardType: "cashback",
      currency: "INR",
      annualFeeMinor: 0,
      defaultRewardPct: 1.5,
      categoryRates: { online: 2 },
      monthlyCapMinor: 0,
      minSpendMinor: 0,
      fxFeePct: 2,
      verifiedNote: "Verified",
    },
  ];
  const res = optimizeCardForPurchase(
    cards,
    [{ cardId: 1, monthSpendMinor: 0, monthCashbackMinor: 0 }],
    { amountMinor: 500000, category: "online" }, // ₹5,000
  );
  assert.equal(res.best?.cardName, "Card A");
  assert.equal(res.best?.expectedCashbackMinor, 25000); // ₹250
  assert.equal(res.best?.effectiveCostMinor, 475000); // ₹4,750
  assert.equal(res.best?.remainingCapMinor, 50000); // ₹500 left
});

test("Bhav scores filings honestly and reports insufficient data when blank", () => {
  const empty = scoreFilingSafety({});
  assert.equal(empty.overallRisk, "insufficient_data");
  assert.equal(empty.healthScore, 0);

  const good = scoreFilingSafety({
    revenueGrowthPct: 16,
    profitGrowthPct: 22,
    debtToEquity: 0.25,
    operatingCashFlowPositive: true,
    promoterPledgePct: 0,
    auditorRedFlag: false,
    relatedPartyRisk: "low",
  });
  assert.equal(good.overallRisk, "low");
  assert.ok(good.healthScore >= 75);
});

test("extractFilingFieldsFromText auto-fills company, ticker, period, and metrics honestly", () => {
  const sample = `
    Infosys Limited (NSE: INFY) - Q2 FY27 Results
    Revenue from operations grew 11.4% YoY.
    Net profit declined 4.5% YoY due to wage hikes.
    Debt-to-equity ratio: 0.08x
    Promoter pledge: nil
    Operating cash flow positive at Rs 6,400 crore.
    Auditor issued an unqualified opinion.
  `;
  const parsed = extractFilingFieldsFromText(sample, "INFY_Q2_FY27.pdf");
  assert.equal(parsed.companyName, "Infosys Limited");
  assert.equal(parsed.ticker, "INFY");
  assert.equal(parsed.exchange, "NSE");
  assert.equal(parsed.period, "Q2 FY27");
  assert.equal(parsed.revenueGrowthPct, 11.4);
  assert.equal(parsed.profitGrowthPct, -4.5);
  assert.equal(parsed.debtToEquity, 0.08);
  assert.equal(parsed.promoterPledgePct, 0);
  assert.equal(parsed.operatingCashFlowPositive, true);
  assert.equal(parsed.auditorRedFlag, false);

  const debtFree = extractFilingFieldsFromText("Company: ABC Corp\nDebt-free company with qualified opinion. CFO outflow.");
  assert.equal(debtFree.companyName, "ABC Corp");
  assert.equal(debtFree.debtToEquity, 0);
  assert.equal(debtFree.auditorRedFlag, true);
  assert.equal(debtFree.operatingCashFlowPositive, false);

  const empty = extractFilingFieldsFromText("Just some random note with no financial numbers.");
  assert.equal(empty.revenueGrowthPct, null);
  assert.equal(empty.profitGrowthPct, null);
  assert.equal(empty.debtToEquity, null);
  assert.equal(empty.promoterPledgePct, null);
  assert.equal(empty.operatingCashFlowPositive, null);
  assert.equal(empty.auditorRedFlag, null);
});
