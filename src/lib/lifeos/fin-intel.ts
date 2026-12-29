/**
 * Pure deterministic engines for LifeOS Advanced Financial Intelligence:
 * 1. Bill & Fee Hunter (recalculation, hidden fee / GST / duplicate detection, masking, dispute draft)
 * 2. Impulse Guard — "Soch Ke Batata Hoon" (EMI, 30%/40% guidelines, risk score, negotiation scenarios)
 * 3. Bachat Saathi (Credit Card & Cashback Optimizer — strictly user-verified rules, NO card numbers/CVV/PIN)
 * 4. Bhav (Earnings & Filing Safety Check — deterministic scorecard, red flags, transparent disclaimer)
 *
 * ZERO LLM arithmetic. ZERO fabricated rates, filings, or citations.
 */
import { calculateMonthlyEmi } from "./emi-planner.ts";
import { normalizeIndicDigits } from "./i18n.ts";

// =========================================================================
// PRIVACY: Mask sensitive numbers / credentials before display or storage
// =========================================================================

export function maskSensitiveBillText(raw: string): string {
  if (!raw) return "";
  return raw
    // Mask OTP / PIN lines
    .replace(/\b(otp|pin|cvv|cvc)\s*[:=\-]?\s*\d{3,8}\b/gi, "$1: [MASKED]")
    // Mask 12–19 digit card/account sequences preserving only last 4
    .replace(/\b(?:\d[ -]?){12,19}\b/g, (m) => {
      const digits = m.replace(/\D/g, "");
      if (digits.length < 12) return m;
      return `XXXX-XXXX-${digits.slice(-4)}`;
    })
    // Mask Indian phone numbers (keep last 4)
    .replace(/\b(?:\+?91[\s-]?)?[6-9]\d{9}\b/g, (m) => `XXXXXX${m.replace(/\D/g, "").slice(-4)}`)
    // Mask email local parts lightly
    .replace(/\b([a-zA-Z0-9._%+-]{2})[a-zA-Z0-9._%+-]*(@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})\b/g, "$1***$2")
    .trim();
}

// =========================================================================
// 1. BILL & FEE HUNTER
// =========================================================================

export type BillLineItem = {
  name: string;
  qty: number;
  unitPriceMinor: number;
  amountMinor: number;
};

export type BillFee = {
  label: string;
  amountMinor: number;
};

export type BillAuditIssueSeverity = "high" | "medium" | "low";

export type BillAuditIssue = {
  id: string;
  kind:
    | "hidden_fee"
    | "gst_error"
    | "duplicate_item"
    | "service_fee"
    | "discount_error"
    | "rounding_mismatch"
    | "total_mismatch"
    | "convenience_fee";
  severity: BillAuditIssueSeverity;
  title: string;
  explanation: string;
  excessMinor: number;
};

export type BillAuditInput = {
  merchant: string;
  billDate: string;
  currency: string;
  items: BillLineItem[];
  fees: BillFee[];
  subtotalMinor?: number | null;
  taxMinor?: number | null;
  taxRatePct?: number | null;
  discountMinor?: number | null;
  originalTotalMinor: number;
};

export type BillAuditResult = {
  merchant: string;
  billDate: string;
  currency: string;
  originalTotalMinor: number;
  calculatedTotalMinor: number;
  excessMinor: number;
  potentialSavingsMinor: number;
  status: "ok" | "review_required";
  issues: BillAuditIssue[];
  complaintText: string;
};

const VALID_GST_SLABS = [0, 5, 12, 18, 28];

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function auditBillDeterministically(input: BillAuditInput): BillAuditResult {
  const issues: BillAuditIssue[] = [];
  const items = (input.items ?? []).filter((it) => it.name.trim() && it.amountMinor >= 0);
  const fees = (input.fees ?? []).filter((f) => f.label.trim() && f.amountMinor > 0);

  const itemsSumMinor = items.reduce((s, it) => s + Math.max(0, Math.round(it.amountMinor)), 0);
  const subtotalMinor =
    input.subtotalMinor != null && input.subtotalMinor > 0
      ? Math.round(input.subtotalMinor)
      : itemsSumMinor;

  const discountMinor = Math.max(0, Math.round(input.discountMinor ?? 0));
  const taxMinor = Math.max(0, Math.round(input.taxMinor ?? 0));
  const taxableBase = Math.max(0, subtotalMinor - discountMinor);

  // 1. Check duplicate line items (same normalized name + amount)
  const seen = new Map<string, { name: string; amountMinor: number; count: number }>();
  for (const it of items) {
    const key = `${it.name.trim().toLowerCase()}|${Math.round(it.amountMinor)}`;
    const prev = seen.get(key);
    if (prev) prev.count += 1;
    else seen.set(key, { name: it.name.trim(), amountMinor: Math.round(it.amountMinor), count: 1 });
  }
  let dupExcess = 0;
  for (const entry of seen.values()) {
    if (entry.count > 1 && entry.amountMinor > 0) {
      const extra = entry.amountMinor * (entry.count - 1);
      dupExcess += extra;
      issues.push({
        id: `dup-${entry.name.toLowerCase().replace(/\s+/g, "-")}`,
        kind: "duplicate_item",
        severity: "high",
        title: `Duplicate charge: ${entry.name}`,
        explanation: `"${entry.name}" appears ${entry.count} times at the exact same price. Verify whether you actually received ${entry.count} units.`,
        excessMinor: extra,
      });
    }
  }

  // 2. Check optional / hidden / convenience / service fees
  let suspiciousFeesMinor = 0;
  for (const f of fees) {
    const lbl = f.label.toLowerCase();
    if (/convenience|platform|handling|booking fee|internet fee|packaging|payment gateway/i.test(lbl)) {
      suspiciousFeesMinor += Math.round(f.amountMinor);
      issues.push({
        id: `fee-${lbl.replace(/\s+/g, "-")}`,
        kind: "convenience_fee",
        severity: "high",
        title: `Extra fee: ${f.label}`,
        explanation: `"${f.label}" is often avoidable or optional. Check the merchant's fee waiver or alternative payment option.`,
        excessMinor: Math.round(f.amountMinor),
      });
    } else if (/service charge|staff charge|tip|gratuity/i.test(lbl)) {
      suspiciousFeesMinor += Math.round(f.amountMinor);
      issues.push({
        id: `svc-${lbl.replace(/\s+/g, "-")}`,
        kind: "service_fee",
        severity: "high",
        title: `Optional service charge: ${f.label}`,
        explanation: `Under consumer guidelines, restaurant service charges are voluntary unless explicitly agreed in advance — you can request removal.`,
        excessMinor: Math.round(f.amountMinor),
      });
    } else if (/misc|other|surcharge|extra|hidden|rounding/i.test(lbl)) {
      suspiciousFeesMinor += Math.round(f.amountMinor);
      issues.push({
        id: `hid-${lbl.replace(/\s+/g, "-")}`,
        kind: "hidden_fee",
        severity: "medium",
        title: `Unexplained charge: ${f.label}`,
        explanation: `"${f.label}" is not clearly itemized as a product or government tax. Ask the merchant for a breakdown.`,
        excessMinor: Math.round(f.amountMinor),
      });
    }
  }

  // 3. Check GST calculation (if taxMinor & base exist)
  let gstExcessMinor = 0;
  if (taxMinor > 0 && taxableBase > 0) {
    const effectiveRate = round2((taxMinor / taxableBase) * 100);
    if (input.taxRatePct != null && input.taxRatePct >= 0) {
      const expectedTax = Math.round(taxableBase * (input.taxRatePct / 100));
      const diff = taxMinor - expectedTax;
      if (Math.abs(diff) > 200) {
        if (diff > 0) gstExcessMinor += diff;
        issues.push({
          id: "gst-rate-mismatch",
          kind: "gst_error",
          severity: diff > 0 ? "high" : "low",
          title: `GST calculation mismatch (${effectiveRate}% vs stated ${input.taxRatePct}%)`,
          explanation: `Tax charged differs from ${input.taxRatePct}% on the post-discount subtotal by ${(Math.abs(diff) / 100).toFixed(2)}.`,
          excessMinor: Math.max(0, diff),
        });
      }
    } else if (effectiveRate > 28.5) {
      const capTax = Math.round(taxableBase * 0.28);
      gstExcessMinor += Math.max(0, taxMinor - capTax);
      issues.push({
        id: "gst-slab-high",
        kind: "gst_error",
        severity: "high",
        title: `Unusually high tax rate (${effectiveRate}%)`,
        explanation: `Standard Indian GST slabs are 0%, 5%, 12%, 18%, and 28%. Confirm GST was not applied on top of tax-inclusive prices.`,
        excessMinor: Math.max(0, taxMinor - capTax),
      });
    } else {
      const nearestSlab = VALID_GST_SLABS.reduce((best, slab) =>
        Math.abs(slab - effectiveRate) < Math.abs(best - effectiveRate) ? slab : best,
      );
      if (Math.abs(nearestSlab - effectiveRate) > 1.2) {
        const expectedNear = Math.round(taxableBase * (nearestSlab / 100));
        const diff = taxMinor - expectedNear;
        if (diff > 200) {
          gstExcessMinor += diff;
          issues.push({
            id: "gst-off-slab",
            kind: "gst_error",
            severity: "medium",
            title: `GST looks slightly off (${effectiveRate}% vs nearest ${nearestSlab}% slab)`,
            explanation: `Check whether tax was charged before discount instead of after discount, or applied to non-taxable items.`,
            excessMinor: diff,
          });
        }
      }
    }
  }

  // 4. Discount check (if subtotal > 0 & itemsSum > 0 & itemsSum < subtotal)
  if (discountMinor > subtotalMinor && subtotalMinor > 0) {
    issues.push({
      id: "discount-invalid",
      kind: "discount_error",
      severity: "medium",
      title: "Discount exceeds subtotal",
      explanation: "The recorded discount is higher than the subtotal. Verify the extracted numbers before saving.",
      excessMinor: 0,
    });
  }

  // 5. Total & rounding reconciliation
  const feesSumMinor = fees.reduce((s, f) => s + Math.max(0, Math.round(f.amountMinor)), 0);
  const exactExpectedWithFees = Math.max(0, subtotalMinor - discountMinor + taxMinor + feesSumMinor);
  const fairCalculatedMinor = Math.max(
    0,
    exactExpectedWithFees - dupExcess - suspiciousFeesMinor - gstExcessMinor,
  );
  const orig = Math.max(0, Math.round(input.originalTotalMinor));
  const rawDiff = orig - exactExpectedWithFees;

  if (subtotalMinor > 0 || feesSumMinor > 0 || taxMinor > 0) {
    if (Math.abs(rawDiff) >= 100 && Math.abs(rawDiff) <= 500) {
      issues.push({
        id: "rounding-diff",
        kind: "rounding_mismatch",
        severity: "low",
        title: `Rounding difference (${rawDiff > 0 ? "+" : "−"}${(Math.abs(rawDiff) / 100).toFixed(2)})`,
        explanation: `Final billed total differs slightly from the line-item sum due to rounding.`,
        excessMinor: Math.max(0, rawDiff),
      });
    } else if (rawDiff > 500) {
      issues.push({
        id: "total-mismatch",
        kind: "total_mismatch",
        severity: "high",
        title: `Bill total exceeds itemized sum`,
        explanation: `The charged total is ${(rawDiff / 100).toFixed(2)} higher than Subtotal − Discount + Tax + listed fees. Possible hidden charge or arithmetic error.`,
        excessMinor: rawDiff,
      });
    }
  }

  const excessMinor = Math.max(0, orig - (subtotalMinor > 0 || feesSumMinor > 0 || taxMinor > 0 ? fairCalculatedMinor : orig));
  const potentialSavingsMinor = Math.max(excessMinor, issues.reduce((s, i) => s + i.excessMinor, 0));
  const status: "ok" | "review_required" = issues.some((i) => i.severity !== "low") || excessMinor > 0 ? "review_required" : "ok";

  const complaintText = buildPoliteDisputeMessage({
    merchant: input.merchant || "Merchant",
    billDate: input.billDate || "recent date",
    currency: input.currency || "INR",
    originalTotalMinor: orig,
    calculatedTotalMinor: subtotalMinor > 0 || feesSumMinor > 0 || taxMinor > 0 ? fairCalculatedMinor : orig,
    issues,
  });

  return {
    merchant: input.merchant || "Unknown Merchant",
    billDate: input.billDate,
    currency: input.currency || "INR",
    originalTotalMinor: orig,
    calculatedTotalMinor: subtotalMinor > 0 || feesSumMinor > 0 || taxMinor > 0 ? fairCalculatedMinor : orig,
    excessMinor,
    potentialSavingsMinor,
    status,
    issues,
    complaintText,
  };
}

export function buildPoliteDisputeMessage(input: {
  merchant: string;
  billDate: string;
  currency: string;
  originalTotalMinor: number;
  calculatedTotalMinor: number;
  issues: BillAuditIssue[];
}): string {
  const sym = input.currency === "INR" ? "₹" : `${input.currency} `;
  const fmt = (m: number) => `${sym}${(m / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
  if (input.issues.length === 0) {
    return `Hi ${input.merchant} team, I reviewed my bill dated ${input.billDate} for ${fmt(input.originalTotalMinor)}. Everything appears accurate — no dispute required.`;
  }
  const bullets = input.issues.map((i) => `- ${i.title}: ${i.explanation}`).join("\n");
  return [
    `Subject: Polite Billing Review Request — ${input.merchant} (${input.billDate})`,
    "",
    `Hello ${input.merchant} Support Team,`,
    "",
    `I recently reviewed my bill dated ${input.billDate} totaling ${fmt(input.originalTotalMinor)}. After double-checking the calculation, the expected amount appears to be ${fmt(input.calculatedTotalMinor)}.`,
    "",
    "Could you please clarify or adjust the following item(s)?",
    bullets,
    "",
    "I would appreciate a quick review and an updated receipt or refund for any overcharged amount.",
    "",
    "Thank you for your help!",
  ].join("\n");
}

/** Light heuristic parser for pasted SMS / raw receipt text (used cleanly with zero LLM cost when structured) */
export function parseRawBillText(text: string): {
  merchant: string;
  billDate: string;
  originalTotalMinor: number;
  subtotalMinor: number | null;
  taxMinor: number | null;
  discountMinor: number | null;
  items: BillLineItem[];
  fees: BillFee[];
} {
  const clean = text.replace(/\r/g, "");
  const lines = clean.split("\n").map((l) => l.trim()).filter(Boolean);
  const merchant = (lines[0] || "Merchant").replace(/[:\-–|]+$/, "").slice(0, 60);
  const dateMatch = clean.match(/\b(\d{4}-\d{2}-\d{2}|\d{2}[\/-]\d{2}[\/-]\d{4})\b/);
  let billDate = "";
  if (dateMatch?.[1]) {
    if (/^\d{4}-/.test(dateMatch[1])) billDate = dateMatch[1];
    else {
      const [d, m, y] = dateMatch[1].split(/[\/-]/);
      billDate = `${y}-${m}-${d}`;
    }
  }

  const grabAmount = (re: RegExp): number | null => {
    const m = clean.match(re);
    if (!m?.[1]) return null;
    const val = Number(m[1].replace(/,/g, ""));
    return Number.isFinite(val) ? Math.round(val * 100) : null;
  };

  const subtotalMinor = grabAmount(/(?:sub\s*-?\s*total|item\s*total)\s*[:=\-₹rs.\s]*([0-9,]+(?:\.\d{1,2})?)/i);
  const taxMinor = grabAmount(/(?:gst|cgst\s*\+?\s*sgst|tax)\s*(?:@\s*\d+%)?\s*[:=\-₹rs.\s]*([0-9,]+(?:\.\d{1,2})?)/i);
  const discountMinor = grabAmount(/(?:discount|promo|coupon|savings)\s*[:=\-₹rs.\s]*([0-9,]+(?:\.\d{1,2})?)/i);
  const grandTotal =
    grabAmount(/(?:grand\s*total|net\s*payable|amount\s*paid|final\s*(?:bill|amount)|total\s*payable|debited\s*(?:with|by|for)?|rs\.?|₹)\s*[:=\-₹rs.\s]*([0-9,]+(?:\.\d{1,2})?)/i) ??
    grabAmount(/\btotal\s*[:=\-₹rs.\s]*([0-9,]+(?:\.\d{1,2})?)/i) ??
    0;

  const fees: BillFee[] = [];
  const items: BillLineItem[] = [];
  for (const line of lines) {
    const m = line.match(/^(.+?)\s+(?:₹|rs\.?\s*|inr\s*)?([0-9,]+(?:\.\d{1,2})?)\s*$/i);
    if (!m?.[1] || !m?.[2]) continue;
    const lbl = m[1].replace(/[:\-–]+$/, "").trim();
    const amt = Math.round(Number(m[2].replace(/,/g, "")) * 100);
    if (!amt || amt <= 0) continue;
    if (/sub\s*total|grand\s*total|net\s*payable|^total$|amount\s*paid|discount|gst|cgst|sgst|tax/i.test(lbl)) continue;
    if (/fee|charge|handling|convenience|platform|packaging|tip|surcharge|rounding/i.test(lbl)) {
      fees.push({ label: lbl, amountMinor: amt });
    } else if (lbl.length >= 2 && lbl.length <= 50) {
      items.push({ name: lbl, qty: 1, unitPriceMinor: amt, amountMinor: amt });
    }
  }

  return {
    merchant,
    billDate,
    originalTotalMinor: grandTotal || items.reduce((s, i) => s + i.amountMinor, 0) + fees.reduce((s, f) => s + f.amountMinor, 0) + (taxMinor ?? 0),
    subtotalMinor,
    taxMinor,
    discountMinor,
    items,
    fees,
  };
}

// =========================================================================
// 2. IMPULSE GUARD — "SOCH KE BATATA HOON"
// =========================================================================

export type NegotiationScenarioId =
  | "limited_time"
  | "bnpl"
  | "no_cost_emi"
  | "subscription"
  | "card_upgrade"
  | "electronics";

export const NEGOTIATION_SCENARIOS: readonly {
  id: NegotiationScenarioId;
  title: string;
  pitch: string;
  redFlag: string;
}[] = [
  {
    id: "limited_time",
    title: "Limited-Time Flash Sale",
    pitch: "Only 2 left at this price! This 40% deal disappears in 15 minutes — lock it in right now.",
    redFlag: "Artificial urgency triggers fear of missing out (FOMO) before you check your budget.",
  },
  {
    id: "bnpl",
    title: "Buy Now, Pay Later (BNPL)",
    pitch: "Don't pay anything today! Just split it into easy BNPL payments and enjoy it now.",
    redFlag: "Deferred payments hide total cash commitment and risk late fees or debt stacking.",
  },
  {
    id: "no_cost_emi",
    title: "No-Cost EMI Offer",
    pitch: "Zero interest! Just ₹2,500/month on No-Cost EMI — totally painless.",
    redFlag: "Watch for processing fees, GST on interest, lost upfront discounts, and 30%/40% EMI limits.",
  },
  {
    id: "subscription",
    title: "Auto-Renewing Subscription",
    pitch: "Upgrade to the Annual Pro plan today and save 35% — you can cancel anytime!",
    redFlag: "Annual lock-ins tie up cash upfront even if usage drops after week 2.",
  },
  {
    id: "card_upgrade",
    title: "Premium Credit Card Upgrade",
    pitch: "Upgrade to our Metal Card for ₹4,999/yr — you'll earn massive reward points!",
    redFlag: "Annual fees rarely pay off unless your natural spending exceeds the break-even threshold.",
  },
  {
    id: "electronics",
    title: "Expensive Gadget Upgrade",
    pitch: "The new flagship has a slightly brighter screen and faster chip — trade in today!",
    redFlag: "Incremental upgrades drain savings goals when your current device still works well.",
  },
] as const;

export type ImpulseEvalInput = {
  itemName: string;
  amountMinor: number;
  monthlyIncomeMinor: number;
  monthlyExpensesMinor: number;
  existingEmisMinor: number;
  savingsBalanceMinor: number;
  emergencyReserveMinor: number;
  availableBudgetMinor: number;
  tenureMonths?: number;
  annualRatePct?: number;
};

export type ImpulseEvalResult = {
  itemName: string;
  amountMinor: number;
  useEmi: boolean;
  tenureMonths: number;
  annualRatePct: number;
  emiMinor: number;
  totalInterestMinor: number;
  totalRepaymentMinor: number;
  coreEmiPct: number;
  totalEmiPct: number;
  exceedsCoreRule: boolean;
  exceedsTotalRule: boolean;
  affectsEmergencyFund: boolean;
  impulseRiskScore: number; // 0 (calm) .. 100 (high risk)
  affordabilityScore: number; // 0 (unsafe) .. 100 (comfortable)
  verdict: "wait" | "caution" | "affordable";
  recommendation: string;
  guidelines: { label: string; value: string; status: "green" | "yellow" | "red"; note: string }[];
};

export function evaluateImpulsePurchase(input: ImpulseEvalInput): ImpulseEvalResult {
  const amount = Math.max(0, Math.round(input.amountMinor));
  const income = Math.max(1, Math.round(input.monthlyIncomeMinor || 0));
  const hasRealIncome = input.monthlyIncomeMinor > 0;
  const tenure = Math.max(0, Math.round(input.tenureMonths ?? 0));
  const rate = Math.max(0, input.annualRatePct ?? 0);
  const useEmi = tenure > 0;

  let emiMinor = 0;
  let totalRepaymentMinor = amount;
  let totalInterestMinor = 0;

  if (useEmi && amount > 0) {
    const emiMajor = calculateMonthlyEmi(amount / 100, rate, tenure);
    emiMinor = Math.round(emiMajor * 100);
    totalRepaymentMinor = emiMinor * tenure;
    totalInterestMinor = Math.max(0, totalRepaymentMinor - amount);
  }

  const coreEmiPct = hasRealIncome ? round2(((useEmi ? emiMinor : 0) / income) * 100) : 0;
  const totalEmiPct = hasRealIncome
    ? round2(((input.existingEmisMinor + (useEmi ? emiMinor : 0)) / income) * 100)
    : 0;

  const exceedsCoreRule = hasRealIncome && useEmi && coreEmiPct > 30;
  const exceedsTotalRule = hasRealIncome && useEmi && totalEmiPct > 40;
  const affectsEmergencyFund =
    !useEmi && input.savingsBalanceMinor - amount < input.emergencyReserveMinor && input.emergencyReserveMinor > 0;
  const exceedsBudget = amount > input.availableBudgetMinor && !useEmi;

  // Deterministic affordability score (0..100)
  let affordability = 90;
  if (!hasRealIncome) affordability = 55;
  else {
    if (exceedsCoreRule) affordability -= Math.min(35, Math.round((coreEmiPct - 30) * 1.4));
    else if (useEmi && coreEmiPct > 20) affordability -= 10;
    if (exceedsTotalRule) affordability -= Math.min(30, Math.round((totalEmiPct - 40) * 1.3));
    if (exceedsBudget) affordability -= Math.min(35, Math.round(((amount - Math.max(0, input.availableBudgetMinor)) / income) * 60));
    if (affectsEmergencyFund) affordability -= 25;
    if (totalInterestMinor > amount * 0.15) affordability -= 10;
  }
  const affordabilityScore = Math.max(0, Math.min(100, Math.round(affordability)));

  // Deterministic impulse risk score (higher = riskier / stronger reason to pause 48h)
  let risk = 100 - affordabilityScore;
  if (useEmi && amount > income * 0.5) risk += 10;
  if (!useEmi && amount > income * 0.25) risk += 12;
  if (affectsEmergencyFund) risk += 15;
  const impulseRiskScore = Math.max(0, Math.min(100, Math.round(risk)));

  const verdict: "wait" | "caution" | "affordable" =
    affordabilityScore < 55 || exceedsCoreRule || exceedsTotalRule || affectsEmergencyFund
      ? "wait"
      : affordabilityScore < 78 || exceedsBudget
        ? "caution"
        : "affordable";

  const recommendation =
    verdict === "wait"
      ? `Wait 48–72 hours before buying "${input.itemName}". It strains your current cashflow or safety guidelines.`
      : verdict === "caution"
        ? `Pause and compare alternatives. "${input.itemName}" fits tightly — make sure it won't delay a savings goal.`
        : `"${input.itemName}" fits within your current safe-to-spend guidelines. Confirm it aligns with your priorities before buying.`;

  const guidelines: ImpulseEvalResult["guidelines"] = [
    {
      label: "Core EMI Guideline (≤30% income)",
      value: hasRealIncome ? `${coreEmiPct}%` : "Income needed",
      status: !hasRealIncome ? "yellow" : coreEmiPct > 30 ? "red" : coreEmiPct > 20 ? "yellow" : "green",
      note: "Indicative guideline, not a mandatory rule.",
    },
    {
      label: "Total EMI Guideline (≤40% income)",
      value: hasRealIncome ? `${totalEmiPct}%` : "Income needed",
      status: !hasRealIncome ? "yellow" : totalEmiPct > 40 ? "red" : totalEmiPct > 30 ? "yellow" : "green",
      note: "Includes existing monthly EMIs + this purchase.",
    },
    {
      label: "Emergency Reserve Impact",
      value: affectsEmergencyFund ? "Dips into reserve" : "Protected",
      status: affectsEmergencyFund ? "red" : "green",
      note: "Emergency savings should stay untouched for non-emergencies.",
    },
  ];

  return {
    itemName: input.itemName || "Purchase",
    amountMinor: amount,
    useEmi,
    tenureMonths: tenure,
    annualRatePct: rate,
    emiMinor,
    totalInterestMinor,
    totalRepaymentMinor,
    coreEmiPct,
    totalEmiPct,
    exceedsCoreRule,
    exceedsTotalRule,
    affectsEmergencyFund,
    impulseRiskScore,
    affordabilityScore,
    verdict,
    recommendation,
    guidelines,
  };
}

// =========================================================================
// 3. BACHAT SAATHI — CREDIT CARD & CASHBACK OPTIMIZER
// =========================================================================

export type CreditCardProfile = {
  id: number;
  cardName: string;
  issuer: string;
  network: string;
  rewardType: "cashback" | "points";
  currency: string;
  annualFeeMinor: number;
  defaultRewardPct: number;
  categoryRates: Record<string, number>;
  monthlyCapMinor: number;
  minSpendMinor: number;
  fxFeePct: number;
  verifiedNote: string;
};

export type CardUsageSummary = {
  cardId: number;
  monthSpendMinor: number;
  monthCashbackMinor: number;
};

export type CardRecommendationRow = {
  cardId: number;
  cardName: string;
  issuer: string;
  rewardType: "cashback" | "points";
  appliedRatePct: number;
  expectedCashbackMinor: number;
  rewardPoints: number;
  feeMinor: number;
  effectiveSavingsMinor: number;
  effectiveCostMinor: number;
  remainingCapMinor: number | null;
  capReached: boolean;
  meetsMinSpend: boolean;
  verifiedNote: string;
};

const CARD_CAT_MAP: { re: RegExp; cat: string }[] = [
  { re: /amazon|flipkart|myntra|ajio|online|ecommerce|shop/i, cat: "online" },
  { re: /swiggy|zomato|dining|restaurant|food|cafe|coffee|dinner|lunch/i, cat: "dining" },
  { re: /grocer|bigbasket|blinkit|zepto|instamart|supermarket|mart/i, cat: "groceries" },
  { re: /flight|hotel|travel|makemytrip|goibibo|uber|ola|train|irctc/i, cat: "travel" },
  { re: /fuel|petrol|diesel|hpcl|bpcl|indianoil/i, cat: "fuel" },
  { re: /bill|electric|water|gas|recharge|broadband|wifi|utility/i, cat: "bills" },
  { re: /international|foreign|usd|eur|gbp|overseas/i, cat: "international" },
];

export function detectPurchaseCategory(text: string): string {
  for (const row of CARD_CAT_MAP) {
    if (row.re.test(text)) return row.cat;
  }
  return "general";
}

export function optimizeCardForPurchase(
  cards: readonly CreditCardProfile[],
  usageByCard: readonly CardUsageSummary[],
  purchase: { amountMinor: number; category: string; isInternational?: boolean },
): {
  category: string;
  best: CardRecommendationRow | null;
  ranked: CardRecommendationRow[];
  warning: string;
} {
  const amt = Math.max(0, Math.round(purchase.amountMinor));
  const normCat = (purchase.category || detectPurchaseCategory("")).toLowerCase().trim() || "general";
  const usageMap = new Map(usageByCard.map((u) => [u.cardId, u]));

  const ranked: CardRecommendationRow[] = cards.map((card) => {
    const usage = usageMap.get(card.id) ?? { cardId: card.id, monthSpendMinor: 0, monthCashbackMinor: 0 };
    const appliedRatePct = card.categoryRates[normCat] ?? card.defaultRewardPct ?? 0;
    const rawRewardMinor = Math.round(amt * (appliedRatePct / 100));
    const meetsMinSpend = card.minSpendMinor <= 0 || amt >= card.minSpendMinor;

    const hasCap = card.monthlyCapMinor > 0;
    const remainingBefore = hasCap ? Math.max(0, card.monthlyCapMinor - usage.monthCashbackMinor) : null;
    const capReached = hasCap && (remainingBefore ?? 0) === 0;

    const expectedCashbackMinor = !meetsMinSpend
      ? 0
      : hasCap
        ? Math.min(rawRewardMinor, remainingBefore ?? 0)
        : rawRewardMinor;

    const feeMinor = purchase.isInternational && card.fxFeePct > 0 ? Math.round(amt * (card.fxFeePct / 100)) : 0;
    const effectiveSavingsMinor = expectedCashbackMinor - feeMinor;
    const effectiveCostMinor = Math.max(0, amt - effectiveSavingsMinor);
    const remainingCapMinor = hasCap ? Math.max(0, (remainingBefore ?? 0) - expectedCashbackMinor) : null;
    const rewardPoints = card.rewardType === "points" ? Math.round(expectedCashbackMinor / 25) : 0;

    return {
      cardId: card.id,
      cardName: card.cardName,
      issuer: card.issuer,
      rewardType: card.rewardType,
      appliedRatePct,
      expectedCashbackMinor,
      rewardPoints,
      feeMinor,
      effectiveSavingsMinor,
      effectiveCostMinor,
      remainingCapMinor,
      capReached,
      meetsMinSpend,
      verifiedNote: card.verifiedNote || "User-entered rate — verify latest issuer terms.",
    };
  });

  ranked.sort((a, b) => b.effectiveSavingsMinor - a.effectiveSavingsMinor);
  const best = ranked[0] ?? null;

  let warning = "";
  if (cards.length === 0) warning = "Add your existing credit cards first (no card numbers or CVV needed).";
  else if (best && best.capReached) warning = `Monthly cashback limit reached on ${best.cardName}.`;
  else if (best && !best.meetsMinSpend) warning = `Purchase is below the minimum spend required for rewards on ${best.cardName}.`;

  return { category: normCat, best, ranked, warning };
}

// =========================================================================
// 4. BHAV — EARNINGS & FILING SAFETY CHECK
// =========================================================================

export type FilingMetrics = {
  revenueGrowthPct?: number | null;
  profitGrowthPct?: number | null;
  debtToEquity?: number | null;
  operatingCashFlowPositive?: boolean | null;
  promoterPledgePct?: number | null;
  auditorRedFlag?: boolean | null;
  relatedPartyRisk?: "low" | "moderate" | "high" | null;
};

export type FilingDimension = {
  id: string;
  label: string;
  status: "positive" | "moderate" | "risk" | "missing";
  valueLabel: string;
  explanation: string;
};

export type ExtractedFilingFields = {
  companyName: string | null;
  ticker: string | null;
  exchange: "NSE" | "BSE" | null;
  period: string | null;
  revenueGrowthPct: number | null;
  profitGrowthPct: number | null;
  debtToEquity: number | null;
  promoterPledgePct: number | null;
  operatingCashFlowPositive: boolean | null;
  auditorRedFlag: boolean | null;
};

const STOP_TICKERS = new Set([
  "NSE", "BSE", "FY", "PAT", "EPS", "CFO", "INR", "USD", "PDF", "TXT", "DOC", "CSV",
  "LTD", "PVT", "INC", "CORP", "PLC", "CO", "THE", "AND", "FOR", "NOT", "ALL", "NEW",
  "Q1", "Q2", "Q3", "Q4", "H1", "H2", "YOY", "QOQ", "EBITDA", "EBIT", "ROE", "ROCE",
  "SEBI", "RBI", "AGM", "CEO", "CFO", "IPO", "FPO", "RESULT", "RESULTS", "FILING",
  "REPORT", "QUARTER", "QUARTERLY", "ANNUAL", "LIMITED", "PRIVATE", "STANDALONE",
  "CONSOLIDATED", "FINANCIAL", "STATEMENT", "STATEMENTS", "AUDIT", "AUDITED",
]);

function parseSignedPct(rawNum: string, contextBefore: string): number | null {
  const clean = rawNum.replace(/,/g, "").trim();
  let val = Number.parseFloat(clean);
  if (!Number.isFinite(val) || Math.abs(val) > 1000) return null;
  const ctx = contextBefore.toLowerCase();
  const isParenNeg = /^\s*\(/.test(rawNum) || /\(\s*[+-]?\d+(?:\.\d+)?\s*%?\s*\)\s*$/.test(contextBefore + rawNum);
  const hasNegWord = /\b(declin\w*|drop\w*|fell|fall\w*|down|decreas\w*|contract\w*|de-?growth|lower|slump\w*|dip\w*|loss\w*|minus|negative)\b/.test(ctx);
  if (val > 0 && (isParenNeg || hasNegWord) && !/\+\s*\d/.test(rawNum)) {
    val = -val;
  }
  return round2(val);
}

/**
 * Pure deterministic extractor for Stock Check (Bhav).
 * Extracts ONLY explicitly stated fields from user-provided filing text and optional filename.
 * Never fabricates missing numbers.
 */
export function extractFilingFieldsFromText(
  rawText: string,
  sourceDocName = "",
): ExtractedFilingFields {
  const text = normalizeIndicDigits(maskSensitiveBillText(rawText || "")).slice(0, 12_000);
  const fname = (sourceDocName || "").trim();

  const out: ExtractedFilingFields = {
    companyName: null,
    ticker: null,
    exchange: null,
    period: null,
    revenueGrowthPct: null,
    profitGrowthPct: null,
    debtToEquity: null,
    promoterPledgePct: null,
    operatingCashFlowPositive: null,
    auditorRedFlag: null,
  };

  // Exchange
  const exchM = text.match(/\b(NSE|BSE)\s*[:\-]?\s*([A-Z0-9]{2,12})\b/);
  if (exchM) {
    out.exchange = exchM[1] === "BSE" ? "BSE" : "NSE";
    const cand = exchM[2].toUpperCase();
    if (!STOP_TICKERS.has(cand) && /^[A-Z0-9]{2,12}$/.test(cand)) {
      out.ticker = cand;
    }
  } else if (/\bBSE\b/i.test(text) && !/\bNSE\b/i.test(text)) {
    out.exchange = "BSE";
  } else if (/\bNSE\b/i.test(text)) {
    out.exchange = "NSE";
  }

  // Ticker (explicit labels)
  if (!out.ticker) {
    const tickM = text.match(/\b(?:ticker|symbol|scrip\s*code)\s*[:\-]\s*([A-Z0-9]{2,12})\b/i);
    if (tickM?.[1]) {
      const cand = tickM[1].toUpperCase();
      if (!STOP_TICKERS.has(cand)) out.ticker = cand;
    }
  }

  // Company name
  const labelComp = text.match(/(?:company(?:\s+name)?|issuer|name\s+of\s+the\s+company)\s*[:\-]\s*([^\n,|]{2,64})/i);
  if (labelComp?.[1]) {
    out.companyName = labelComp[1].trim().replace(/\s+/g, " ").slice(0, 64);
  } else {
    const ltdM = text.match(/([A-Z][A-Za-z0-9&.\- ]{2,50}?\s+(?:Limited|Ltd\.?|Pvt\.?\s*Ltd\.?|Industries|Bank|Technologies|Motors|Energy|Corp\.?))/);
    if (ltdM?.[1]) {
      out.companyName = ltdM[1].trim().replace(/\s+/g, " ").slice(0, 64);
    }
  }

  // Reporting period
  const periodM = text.match(/\b(Q[1-4]\s*[-/]?\s*FY\s*'?\d{2,4}|H[12]\s*[-/]?\s*FY\s*'?\d{2,4}|FY\s*'?\d{2,4}(?:\s*[-/]\s*\d{2,4})?)\b/i);
  if (periodM?.[1]) {
    out.period = periodM[1].replace(/\s+/g, " ").trim().toUpperCase().slice(0, 32);
  } else {
    const endedM = text.match(/\b(?:quarter|year)\s+ended\s+([A-Za-z]+\s+\d{1,2},?\s+\d{4}|\d{1,2}\s+[A-Za-z]+\s+\d{4}|\d{4}-\d{2}-\d{2})/i);
    if (endedM?.[1]) out.period = endedM[1].trim().slice(0, 32);
  }

  // Filename fallbacks (only for metadata — never numbers!)
  if (fname) {
    const stem = fname.replace(/\.[^.]+$/, "").replace(/[_\-]+/g, " ").trim();
    if (!out.period) {
      const fPeriod = stem.match(/\b(Q[1-4]\s*FY\s*'?\d{2,4}|H[12]\s*FY\s*'?\d{2,4}|FY\s*'?\d{2,4})\b/i);
      if (fPeriod?.[1]) out.period = fPeriod[1].replace(/\s+/g, " ").toUpperCase();
    }
    const tokens = stem.split(/\s+/).filter(Boolean);
    if (!out.ticker) {
      for (const tok of tokens) {
        if (/^[A-Z]{2,10}$/.test(tok) && !STOP_TICKERS.has(tok) && !/^FY\d+$/i.test(tok)) {
          out.ticker = tok;
          break;
        }
      }
    }
    if (!out.companyName) {
      const cleaned = tokens
        .filter((tok) => !/^(Q[1-4]|H[12]|FY\d{2,4}|20\d{2}|NSE|BSE|RESULT|RESULTS|FILING|REPORT|QUARTERLY|ANNUAL|STANDALONE|CONSOLIDATED|PDF|TXT)$/i.test(tok))
        .join(" ")
        .trim();
      if (cleaned.length >= 2) out.companyName = cleaned.slice(0, 60);
    }
  }

  // Revenue growth %
  const revRegex =
    /(?:revenue(?:\s+from\s+operations)?|total\s+income|net\s+sales|sales\s+growth|turnover|top[\s-]?line)([^\n]{0,48}?)(\(?\s*[+-]?\d+(?:,\d{3})*(?:\.\d+)?\s*\)?)\s*%/i;
  const revM = text.match(revRegex);
  if (revM?.[2]) {
    const val = parseSignedPct(revM[2].replace(/[()]/g, ""), revM[1] + (revM[2].includes("(") ? " (" : ""));
    if (val !== null) out.revenueGrowthPct = val;
  }

  // Profit growth %
  const profRegex =
    /(?:net\s+profit|profit\s+after\s+tax|\bpat\b|net\s+income|bottom[\s-]?line|consolidated\s+profit|profit\s+growth)([^\n]{0,48}?)(\(?\s*[+-]?\d+(?:,\d{3})*(?:\.\d+)?\s*\)?)\s*%/i;
  const profM = text.match(profRegex);
  if (profM?.[2]) {
    const val = parseSignedPct(profM[2].replace(/[()]/g, ""), profM[1] + (profM[2].includes("(") ? " (" : ""));
    if (val !== null) out.profitGrowthPct = val;
  }

  // Debt-to-Equity ratio
  if (/\b(?:debt[\s-]*free|zero\s+debt|nil\s+debt)\b/i.test(text)) {
    out.debtToEquity = 0;
  } else {
    const deM = text.match(/(?:debt[\s\-/]*to[\s\-/]*equity(?:\s+ratio)?|debt\s*\/\s*equity|\bd\s*\/\s*e\b(?:\s+ratio)?|gearing\s+ratio)\s*(?:is|of|at|:|=|-)?\s*(\d+(?:\.\d+)?)\s*x?/i);
    if (deM?.[1]) {
      const val = Number.parseFloat(deM[1]);
      if (Number.isFinite(val) && val >= 0 && val <= 50) out.debtToEquity = round2(val);
    }
  }

  // Promoter pledge %
  if (/(?:promoter\s+)?pledg(?:e|ed|ing)(?:\s+shares?)?\s*(?:is|of|at|:|=|-)?\s*(?:nil|zero|none|n\/a)\b/i.test(text) || /\bno\s+promoter\s+(?:shares?\s+)?pledg/i.test(text)) {
    out.promoterPledgePct = 0;
  } else {
    const pledgeM = text.match(/(?:promoter\s+)?pledg(?:e|ed|ing)[^%\n]{0,30}?(\d+(?:\.\d+)?)\s*%/i);
    if (pledgeM?.[1]) {
      const val = Number.parseFloat(pledgeM[1]);
      if (Number.isFinite(val) && val >= 0 && val <= 100) out.promoterPledgePct = round2(val);
    }
  }

  // Operating cash flow
  const cfoLine = text.match(/(?:operating\s+cash\s+flow|cash\s+(?:flow\s+)?from\s+operat(?:ing\s+activities|ions)|cash\s+generated\s+from\s+operations|\bcfo\b)[^\n.]{0,55}/i);
  if (cfoLine?.[0]) {
    const seg = cfoLine[0];
    if (/(?:negative|outflow|used\s+in|deficit|-\s*(?:₹|rs\.?|inr|\$)?\s*\d|\(\s*(?:₹|rs\.?|inr|\$)?\s*\d)/i.test(seg)) {
      out.operatingCashFlowPositive = false;
    } else if (/(?:positive|inflow|generated|surplus|\+\s*(?:₹|rs\.?|inr|\$)?\s*\d|(?::|=|is|of)\s*(?:₹|rs\.?|inr|\$)?\s*\d)/i.test(seg)) {
      out.operatingCashFlowPositive = true;
    }
  }

  // Auditor remarks
  if (/\b(?:qualified\s+opinion|adverse\s+opinion|going\s+concern|disclaimer\s+of\s+opinion|material\s+weakness|auditor\s+red\s+flag)\b/i.test(text)) {
    out.auditorRedFlag = true;
  } else if (/\b(?:unqualified\s+opinion|unmodified\s+opinion|clean\s+opinion|clean\s+audit|clean\s+report|auditor(?:\s+note|\s+report)?\s*[:\-]?\s*clean|no\s+qualification)\b/i.test(text)) {
    out.auditorRedFlag = false;
  }

  return out;
}

export function scoreFilingSafety(metrics: FilingMetrics): {
  healthScore: number;
  overallRisk: "low" | "moderate" | "high" | "insufficient_data";
  dimensions: FilingDimension[];
  redFlags: string[];
  disclaimer: string;
} {
  const dimensions: FilingDimension[] = [];
  const redFlags: string[] = [];
  let known = 0;
  let score = 50;

  if (metrics.revenueGrowthPct != null && Number.isFinite(metrics.revenueGrowthPct)) {
    known += 1;
    const g = round2(metrics.revenueGrowthPct);
    const st = g >= 8 ? "positive" : g >= 0 ? "moderate" : "risk";
    if (st === "positive") score += 12;
    else if (st === "risk") {
      score -= 10;
      redFlags.push(`Revenue declined (${g}% YoY/period).`);
    }
    dimensions.push({
      id: "revenue",
      label: "Revenue Growth",
      status: st,
      valueLabel: `${g > 0 ? "+" : ""}${g}%`,
      explanation: st === "positive" ? "Top-line sales expanded cleanly." : st === "moderate" ? "Modest top-line movement." : "Sales contracted — check management commentary.",
    });
  } else {
    dimensions.push({ id: "revenue", label: "Revenue Growth", status: "missing", valueLabel: "Not provided", explanation: "Upload a filing or enter reported revenue growth." });
  }

  if (metrics.profitGrowthPct != null && Number.isFinite(metrics.profitGrowthPct)) {
    known += 1;
    const g = round2(metrics.profitGrowthPct);
    const st = g >= 8 ? "positive" : g >= 0 ? "moderate" : "risk";
    if (st === "positive") score += 12;
    else if (st === "risk") {
      score -= 12;
      redFlags.push(`Net profit contracted (${g}%).`);
    }
    dimensions.push({
      id: "profit",
      label: "Profit Growth",
      status: st,
      valueLabel: `${g > 0 ? "+" : ""}${g}%`,
      explanation: st === "positive" ? "Bottom-line earnings strengthened." : st === "moderate" ? "Flat earnings; watch margin trends." : "Profit dropped — check cost pressure or one-offs.",
    });
  }

  if (metrics.debtToEquity != null && Number.isFinite(metrics.debtToEquity)) {
    known += 1;
    const d = round2(metrics.debtToEquity);
    const st = d <= 0.5 ? "positive" : d <= 1.2 ? "moderate" : "risk";
    if (st === "positive") score += 10;
    else if (st === "risk") {
      score -= 15;
      redFlags.push(`Elevated Debt-to-Equity (${d}x).`);
    }
    dimensions.push({
      id: "debt",
      label: "Debt Position (D/E)",
      status: st,
      valueLabel: `${d}x`,
      explanation: st === "positive" ? "Conservative leverage." : st === "moderate" ? "Moderate debt; monitor interest coverage." : "High leverage increases risk during rate hikes or slowdowns.",
    });
  }

  if (metrics.operatingCashFlowPositive != null) {
    known += 1;
    const ok = metrics.operatingCashFlowPositive;
    score += ok ? 10 : -15;
    if (!ok) redFlags.push("Operating cash flow reported negative.");
    dimensions.push({
      id: "cashflow",
      label: "Operating Cash Flow",
      status: ok ? "positive" : "risk",
      valueLabel: ok ? "Positive" : "Negative",
      explanation: ok ? "Profits are backed by real operating cash." : "Negative cash flow despite sales can signal working-capital strain.",
    });
  }

  if (metrics.promoterPledgePct != null && Number.isFinite(metrics.promoterPledgePct)) {
    known += 1;
    const p = round2(metrics.promoterPledgePct);
    const st = p <= 5 ? "positive" : p <= 20 ? "moderate" : "risk";
    if (st === "positive") score += 6;
    else if (st === "risk") {
      score -= 14;
      redFlags.push(`High promoter pledging (${p}%).`);
    }
    dimensions.push({
      id: "pledge",
      label: "Promoter Pledging",
      status: st,
      valueLabel: `${p}%`,
      explanation: st === "positive" ? "Minimal pledged shares." : st === "moderate" ? "Moderate pledge — monitor quarterly disclosures." : "High pledging increases forced-selling risk in market drawdowns.",
    });
  }

  if (metrics.auditorRedFlag != null) {
    known += 1;
    if (metrics.auditorRedFlag) {
      score -= 18;
      redFlags.push("Qualified opinion / auditor observation flagged in filing.");
    } else {
      score += 5;
    }
    dimensions.push({
      id: "auditor",
      label: "Auditor Observations",
      status: metrics.auditorRedFlag ? "risk" : "positive",
      valueLabel: metrics.auditorRedFlag ? "Flagged" : "Clean",
      explanation: metrics.auditorRedFlag ? "Review the exact auditor note in the uploaded filing carefully." : "No qualification flagged in provided text.",
    });
  }

  if (metrics.relatedPartyRisk != null) {
    known += 1;
    if (metrics.relatedPartyRisk === "high") {
      score -= 12;
      redFlags.push("Significant related-party transactions noted.");
    } else if (metrics.relatedPartyRisk === "moderate") score -= 4;
    else score += 4;
    dimensions.push({
      id: "rpt",
      label: "Related-Party Transactions",
      status: metrics.relatedPartyRisk === "low" ? "positive" : metrics.relatedPartyRisk === "moderate" ? "moderate" : "risk",
      valueLabel: metrics.relatedPartyRisk.toUpperCase(),
      explanation: "Check disclosures for arm's-length pricing and promoter-entity transfers.",
    });
  }

  const healthScore = known === 0 ? 0 : Math.max(0, Math.min(100, Math.round(score)));
  const overallRisk: "low" | "moderate" | "high" | "insufficient_data" =
    known === 0 ? "insufficient_data" : healthScore >= 72 ? "low" : healthScore >= 48 ? "moderate" : "high";

  return {
    healthScore,
    overallRisk,
    dimensions,
    redFlags,
    disclaimer:
      "Research aid only — strictly derived from uploaded/provided disclosures. Does not guarantee returns or constitute buy/sell investment advice.",
  };
}
