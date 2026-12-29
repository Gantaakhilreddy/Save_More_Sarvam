/**
 * Server-side persistence & Sarvam AI orchestration for:
 * 1. Bill & Fee Hunter
 * 2. Impulse Guard ("Soch Ke Batata Hoon")
 * 3. Bachat Saathi (Credit Card & Cashback Optimizer — NO card numbers/CVV/PIN)
 * 4. Bhav (Earnings & Filing Safety Check)
 *
 * Strictly user-isolated via Supabase Postgres (lifeos_mvp schema) and RLS.
 * Never exposes API keys, raw provider responses, or stack traces.
 */
import { getSql } from "@/lib/db";
import { computeAccountBalances, computeFinancialSummary } from "@/lib/lifeos/finance";
import {
  auditBillDeterministically,
  detectPurchaseCategory,
  evaluateImpulsePurchase,
  extractFilingFieldsFromText,
  maskSensitiveBillText,
  NEGOTIATION_SCENARIOS,
  optimizeCardForPurchase,
  parseRawBillText,
  scoreFilingSafety,
  type BillAuditIssue,
  type BillFee,
  type BillLineItem,
  type CardUsageSummary,
  type CreditCardProfile,
  type ExtractedFilingFields,
  type FilingDimension,
  type FilingMetrics,
  type NegotiationScenarioId,
} from "@/lib/lifeos/fin-intel";
import { monthKey, todayKey, toMinor } from "@/lib/lifeos/logic";
import { hasSarvamKey, sarvamChat } from "@/lib/lifeos/sarvam.server";

type Row = Record<string, unknown>;
const s = (v: unknown) => (v == null ? "" : String(v));
const n = (v: unknown) => (typeof v === "number" ? v : Number(v) || 0);
const minorOf = (v: number | string | undefined | null, cur: string): number =>
  v == null || String(v).trim() === "" ? 0 : toMinor(String(v), cur) ?? 0;
function j<T>(v: unknown, fallback: T): T {
  if (v && typeof v === "object") return v as T;
  if (typeof v === "string" && v.trim()) {
    try {
      return JSON.parse(v) as T;
    } catch {
      return fallback;
    }
  }
  return fallback;
}

// =========================================================================
// 1. BILL & FEE HUNTER
// =========================================================================

export type BillAuditReportRecord = {
  id: number;
  merchant: string;
  billDate: string;
  sourceKind: string;
  maskedPreview: string;
  originalTotalMinor: number;
  calculatedTotalMinor: number;
  excessMinor: number;
  currency: string;
  status: string;
  issues: BillAuditIssue[];
  items: BillLineItem[];
  fees: BillFee[];
  complaintText: string;
  linkedTxnId: number | null;
  createdAt: string;
};

function mapAuditRow(r: Row): BillAuditReportRecord {
  return {
    id: n(r.id),
    merchant: s(r.merchant),
    billDate: s(r.bill_date),
    sourceKind: s(r.source_kind),
    maskedPreview: s(r.masked_preview),
    originalTotalMinor: n(r.original_total_minor),
    calculatedTotalMinor: n(r.calculated_total_minor),
    excessMinor: n(r.excess_minor),
    currency: s(r.currency) || "INR",
    status: s(r.status) || "ok",
    issues: j<BillAuditIssue[]>(r.issues_json, []),
    items: j<BillLineItem[]>(r.items_json, []),
    fees: j<BillFee[]>(r.fees_json, []),
    complaintText: s(r.complaint_text),
    linkedTxnId: r.linked_txn_id == null ? null : n(r.linked_txn_id),
    createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : s(r.created_at),
  };
}

export async function listBillAuditReportsData(userId: string): Promise<BillAuditReportRecord[]> {
  const sql = await getSql();
  const rows = await sql<Row>`
    select * from bill_audit_reports
    where user_id = ${userId}
    order by created_at desc
    limit 25
  `;
  return rows.map(mapAuditRow);
}

export async function analyzeBillAuditData(
  userId: string,
  input: {
    merchant?: string;
    billDate?: string;
    currency?: string;
    sourceKind?: "text" | "scan" | "manual";
    rawText?: string;
    originalTotal?: number | string;
    subtotal?: number | string;
    tax?: number | string;
    taxRatePct?: number | string;
    discount?: number | string;
    items?: { name: string; qty?: number; amount: number | string }[];
    fees?: { label: string; amount: number | string }[];
  },
) {
  const cur = (input.currency || "INR").toUpperCase();
  const parsed = input.rawText?.trim() ? parseRawBillText(input.rawText) : null;
  const merchant = (input.merchant?.trim() || parsed?.merchant || "Merchant").slice(0, 80);
  const billDate = input.billDate?.trim() || parsed?.billDate || new Date().toISOString().slice(0, 10);

  const items: BillLineItem[] = (input.items?.length
    ? input.items.map((it) => {
        const amt = minorOf(it.amount, cur);
        const qty = Math.max(1, Number(it.qty) || 1);
        return { name: it.name.trim(), qty, unitPriceMinor: Math.round(amt / qty), amountMinor: amt };
      })
    : parsed?.items ?? []).filter((x) => x.name && x.amountMinor > 0);

  const fees: BillFee[] = (input.fees?.length
    ? input.fees.map((f) => ({ label: f.label.trim(), amountMinor: minorOf(f.amount, cur) }))
    : parsed?.fees ?? []).filter((x) => x.label && x.amountMinor > 0);

  const origMinor = input.originalTotal !== undefined && String(input.originalTotal).trim() !== ""
    ? minorOf(input.originalTotal, cur)
    : parsed?.originalTotalMinor ?? 0;

  if (origMinor <= 0 && items.length === 0) {
    return { ok: false as const, error: "Provide a bill total, itemized charges, or paste receipt/SMS text." };
  }

  const subtotalMinor =
    input.subtotal !== undefined && String(input.subtotal).trim() !== ""
      ? minorOf(input.subtotal, cur)
      : parsed?.subtotalMinor ?? null;
  const taxMinor =
    input.tax !== undefined && String(input.tax).trim() !== ""
      ? minorOf(input.tax, cur)
      : parsed?.taxMinor ?? null;
  const discountMinor =
    input.discount !== undefined && String(input.discount).trim() !== ""
      ? minorOf(input.discount, cur)
      : parsed?.discountMinor ?? null;
  const taxRatePct =
    input.taxRatePct !== undefined && String(input.taxRatePct).trim() !== ""
      ? Number(input.taxRatePct)
      : null;

  const result = auditBillDeterministically({
    merchant,
    billDate,
    currency: cur,
    items,
    fees,
    subtotalMinor,
    taxMinor,
    taxRatePct: Number.isFinite(taxRatePct) ? taxRatePct : null,
    discountMinor,
    originalTotalMinor: origMinor || items.reduce((sum, i) => sum + i.amountMinor, 0) + fees.reduce((sum, f) => sum + f.amountMinor, 0) + (taxMinor ?? 0),
  });

  const maskedPreview = maskSensitiveBillText((input.rawText || "").slice(0, 1200));
  const sql = await getSql();
  const [row] = await sql<Row>`
    insert into bill_audit_reports (
      user_id, merchant, bill_date, source_kind, masked_preview,
      original_total_minor, calculated_total_minor, excess_minor, currency, status,
      issues_json, items_json, fees_json, complaint_text
    ) values (
      ${userId}, ${result.merchant}, ${result.billDate}, ${input.sourceKind || "text"}, ${maskedPreview},
      ${result.originalTotalMinor}, ${result.calculatedTotalMinor}, ${result.excessMinor}, ${result.currency}, ${result.status},
      ${JSON.stringify(result.issues)}::jsonb, ${JSON.stringify(items)}::jsonb, ${JSON.stringify(fees)}::jsonb, ${result.complaintText}
    )
    returning *
  `;
  return { ok: true as const, report: mapAuditRow(row!) };
}

export async function addAuditedBillToExpensesData(userId: string, reportId: number, useCalculated = false) {
  const sql = await getSql();
  const [report] = await sql<Row>`select * from bill_audit_reports where id = ${reportId} and user_id = ${userId}`;
  if (!report) return { ok: false as const, error: "Audit report not found." };
  if (report.linked_txn_id != null) {
    return { ok: false as const, error: "This bill has already been added to your expenses." };
  }
  const amountMinor = useCalculated && n(report.calculated_total_minor) > 0
    ? n(report.calculated_total_minor)
    : n(report.original_total_minor);
  const occurredOn = s(report.bill_date) || new Date().toISOString().slice(0, 10);
  const cur = s(report.currency) || "INR";
  const [txn] = await sql<Row>`
    insert into transactions (
      user_id, kind, amount_minor, currency, category, merchant, note, occurred_on, cycle_id, source, account, status
    ) values (
      ${userId}, 'expense', ${amountMinor}, ${cur}, 'Bills', ${s(report.merchant)},
      ${`Audited bill: ${s(report.merchant)}`}, ${occurredOn}, ${occurredOn.slice(0, 7)}, 'bill_hunter', 'main', 'completed'
    )
    returning id
  `;
  await sql`update bill_audit_reports set linked_txn_id = ${n(txn!.id)} where id = ${reportId} and user_id = ${userId}`;
  return { ok: true as const, transactionId: n(txn!.id) };
}

export async function deleteBillAuditReportData(userId: string, reportId: number) {
  const sql = await getSql();
  await sql`delete from bill_audit_reports where id = ${reportId} and user_id = ${userId}`;
  return { ok: true as const };
}

// =========================================================================
// 2. IMPULSE GUARD ("SOCH KE BATATA HOON")
// =========================================================================

export type ImpulseCheckRecord = {
  id: number;
  itemName: string;
  amountMinor: number;
  currency: string;
  category: string;
  scenario: string;
  tenureMonths: number;
  annualRate: number;
  emiMinor: number;
  totalInterestMinor: number;
  totalRepaymentMinor: number;
  impulseRiskScore: number;
  affordabilityScore: number;
  verdict: string;
  summary: string;
  createdAt: string;
};

function mapImpulseRow(r: Row): ImpulseCheckRecord {
  return {
    id: n(r.id),
    itemName: s(r.item_name),
    amountMinor: n(r.amount_minor),
    currency: s(r.currency) || "INR",
    category: s(r.category) || "General",
    scenario: s(r.scenario) || "general",
    tenureMonths: n(r.tenure_months),
    annualRate: n(r.annual_rate),
    emiMinor: n(r.emi_minor),
    totalInterestMinor: n(r.total_interest_minor),
    totalRepaymentMinor: n(r.total_repayment_minor),
    impulseRiskScore: n(r.impulse_risk_score),
    affordabilityScore: n(r.affordability_score),
    verdict: s(r.verdict) || "wait",
    summary: s(r.summary),
    createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : s(r.created_at),
  };
}

export async function listImpulseChecksData(userId: string): Promise<ImpulseCheckRecord[]> {
  const sql = await getSql();
  const rows = await sql<Row>`
    select * from impulse_checks
    where user_id = ${userId}
    order by created_at desc
    limit 25
  `;
  return rows.map(mapImpulseRow);
}

export async function runImpulseCheckData(
  userId: string,
  input: {
    itemName: string;
    amount: number | string;
    category?: string;
    scenario?: string;
    tenureMonths?: number;
    annualRatePct?: number;
    existingEmis?: number | string;
    monthlyIncomeOverride?: number | string;
  },
) {
  const { loadWorkspace } = await import("@/lib/lifeos/data.server");
  const ws = await loadWorkspace(userId);
  const cur = ws.financeConfig.currency || ws.profile.currency || "INR";
  const amountMinor = minorOf(input.amount, cur);
  if (!input.itemName.trim() || amountMinor <= 0) {
    return { ok: false as const, error: "Enter a purchase name and a valid amount greater than 0." };
  }
  const month = monthKey(ws.profile.timezone);
  const today = todayKey(ws.profile.timezone);
  const summary = computeFinancialSummary({
    transactions: ws.transactions.filter((t) => t.currency === cur),
    budgets: ws.budgets.filter((b) => b.currency === cur),
    bills: ws.bills.filter((b) => b.currency === cur),
    currency: cur,
    month,
    today,
    emergencyReserveMinor: ws.financeConfig.emergencyReserveMinor,
  });
  const balances = computeAccountBalances(ws.transactions, cur);
  const incomeMinor =
    input.monthlyIncomeOverride !== undefined && String(input.monthlyIncomeOverride).trim() !== ""
      ? minorOf(input.monthlyIncomeOverride, cur)
      : ws.financeConfig.monthlySalaryMinor || summary.incomeMinor;
  const existingEmisMinor =
    input.existingEmis !== undefined && String(input.existingEmis).trim() !== ""
      ? minorOf(input.existingEmis, cur)
      : 0;

  const evalRes = evaluateImpulsePurchase({
    itemName: input.itemName.trim(),
    amountMinor,
    monthlyIncomeMinor: incomeMinor,
    monthlyExpensesMinor: summary.expenseMinor,
    existingEmisMinor,
    savingsBalanceMinor: balances.savingsMinor,
    emergencyReserveMinor: ws.financeConfig.emergencyReserveMinor,
    availableBudgetMinor: summary.safeToSpendMinor,
    tenureMonths: Number(input.tenureMonths) || 0,
    annualRatePct: Number(input.annualRatePct) || 0,
  });

  const sql = await getSql();
  const [row] = await sql<Row>`
    insert into impulse_checks (
      user_id, item_name, amount_minor, currency, category, scenario,
      tenure_months, annual_rate, emi_minor, total_interest_minor, total_repayment_minor,
      impulse_risk_score, affordability_score, verdict, summary
    ) values (
      ${userId}, ${evalRes.itemName}, ${evalRes.amountMinor}, ${cur}, ${input.category || "General"}, ${input.scenario || "general"},
      ${evalRes.tenureMonths}, ${evalRes.annualRatePct}, ${evalRes.emiMinor}, ${evalRes.totalInterestMinor}, ${evalRes.totalRepaymentMinor},
      ${evalRes.impulseRiskScore}, ${evalRes.affordabilityScore}, ${evalRes.verdict}, ${evalRes.recommendation}
    )
    returning *
  `;
  return { ok: true as const, check: mapImpulseRow(row!), guidelines: evalRes.guidelines };
}

export async function simulateNegotiationTurnData(
  userId: string,
  input: {
    scenario: NegotiationScenarioId;
    itemName: string;
    userReply: string;
    languageCode?: string;
  },
) {
  const sc = NEGOTIATION_SCENARIOS.find((x) => x.id === input.scenario) ?? NEGOTIATION_SCENARIOS[0]!;
  if (!hasSarvamKey()) {
    return {
      ok: true as const,
      coachFeedback: `Strong move pausing on "${input.itemName || sc.title}". Watch out for: ${sc.redFlag} Try saying: "I'll review my monthly budget and get back after 48 hours."`,
      followUpPitch: "Are you sure? This offer really might not come back tomorrow — can I hold it for an hour?",
    };
  }
  const chat = await sarvamChat({
    userId,
    maxTokens: 260,
    messages: [
      {
        role: "system",
        content: `You are LifeOS's "Buy or Wait?" money coach, a friendly personal-finance helper running a short sales-pressure resistance practice.
Scenario: ${sc.title} (${sc.redFlag}). Item: ${input.itemName || "purchase"}.
Respond in ${input.languageCode || "en-IN"} with concise plain JSON:
{"coachFeedback":"1-2 sentences praising what worked and 1 tip to stay firm","followUpPitch":"1 short realistic next sales pressure line to practice against"}
Never invent financial rates or guarantee returns.`,
      },
      { role: "user", content: input.userReply.trim() || "I want to think before buying." },
    ],
  });
  if (!chat.ok || !chat.content) {
    return {
      ok: true as const,
      coachFeedback: `Good pause! Remember: ${sc.redFlag}`,
      followUpPitch: "What if we reduce the upfront payment today?",
    };
  }
  try {
    const clean = chat.content.replace(/^```json\s*/i, "").replace(/```$/, "").trim();
    const obj = JSON.parse(clean) as { coachFeedback?: string; followUpPitch?: string };
    return {
      ok: true as const,
      coachFeedback: obj.coachFeedback || chat.content,
      followUpPitch: obj.followUpPitch || "Take 48 hours and revisit if you still genuinely need it.",
    };
  } catch {
    return {
      ok: true as const,
      coachFeedback: chat.content,
      followUpPitch: "Would you still want this at full price next week?",
    };
  }
}

export async function deleteImpulseCheckData(userId: string, id: number) {
  const sql = await getSql();
  await sql`delete from impulse_checks where id = ${id} and user_id = ${userId}`;
  return { ok: true as const };
}

// =========================================================================
// 3. BACHAT SAATHI — CREDIT CARD & CASHBACK OPTIMIZER
// =========================================================================

function mapCardRow(r: Row): CreditCardProfile {
  return {
    id: n(r.id),
    cardName: s(r.card_name),
    issuer: s(r.issuer),
    network: s(r.network) || "Visa",
    rewardType: s(r.reward_type) === "points" ? "points" : "cashback",
    currency: s(r.currency) || "INR",
    annualFeeMinor: n(r.annual_fee_minor),
    defaultRewardPct: n(r.default_reward_pct),
    categoryRates: j<Record<string, number>>(r.category_rates_json, {}),
    monthlyCapMinor: n(r.monthly_cap_minor),
    minSpendMinor: n(r.min_spend_minor),
    fxFeePct: n(r.fx_fee_pct),
    verifiedNote: s(r.verified_note) || "User-entered; verify latest issuer terms.",
  };
}

export async function listCreditCardsAndUsageData(userId: string, cycleId?: string) {
  const sql = await getSql();
  const cycle = cycleId || new Date().toISOString().slice(0, 7);
  const [cardRows, usageRows] = await Promise.all([
    sql<Row>`select * from user_credit_cards where user_id = ${userId} order by created_at desc`,
    sql<Row>`
      select card_id, sum(spend_minor)::int as month_spend_minor, sum(cashback_minor)::int as month_cashback_minor
      from card_usage_logs
      where user_id = ${userId} and cycle_id = ${cycle}
      group by card_id
    `,
  ]);
  const cards = cardRows.map(mapCardRow);
  const usage: CardUsageSummary[] = usageRows.map((u) => ({
    cardId: n(u.card_id),
    monthSpendMinor: n(u.month_spend_minor),
    monthCashbackMinor: n(u.month_cashback_minor),
  }));
  return { cards, usage, cycleId: cycle };
}

export async function addCreditCardData(
  userId: string,
  input: {
    cardName: string;
    issuer: string;
    network?: string;
    rewardType?: "cashback" | "points";
    currency?: string;
    annualFee?: number | string;
    defaultRewardPct: number | string;
    categoryRates?: Record<string, number>;
    monthlyCap?: number | string;
    minSpend?: number | string;
    fxFeePct?: number | string;
    verifiedNote?: string;
  },
) {
  const cardName = input.cardName.trim().slice(0, 60);
  if (!cardName) return { ok: false as const, error: "Card name is required." };
  // Guardrail: reject accidentally pasted 12-19 digit card numbers.
  if (/\d{12,}/.test(cardName.replace(/[\s-]/g, ""))) {
    return { ok: false as const, error: "Do not enter full card numbers. Use a nickname like 'My Cashback Card'." };
  }
  const cur = (input.currency || "INR").toUpperCase();
  const sql = await getSql();
  const [row] = await sql<Row>`
    insert into user_credit_cards (
      user_id, card_name, issuer, network, reward_type, currency,
      annual_fee_minor, default_reward_pct, category_rates_json,
      monthly_cap_minor, min_spend_minor, fx_fee_pct, verified_note
    ) values (
      ${userId}, ${cardName}, ${input.issuer.trim().slice(0, 50)}, ${input.network || "Visa"},
      ${input.rewardType === "points" ? "points" : "cashback"}, ${cur},
      ${minorOf(input.annualFee || 0, cur)}, ${Math.max(0, Number(input.defaultRewardPct) || 0)},
      ${JSON.stringify(input.categoryRates || {})}::jsonb,
      ${minorOf(input.monthlyCap || 0, cur)}, ${minorOf(input.minSpend || 0, cur)},
      ${Math.max(0, Number(input.fxFeePct) || 0)},
      ${(input.verifiedNote || "User-entered; verify latest issuer terms.").slice(0, 160)}
    )
    returning *
  `;
  return { ok: true as const, card: mapCardRow(row!) };
}

export async function logCardUsageData(
  userId: string,
  input: { cardId: number; category: string; spend: number | string; cashback?: number | string; description?: string; cycleId?: string },
) {
  const sql = await getSql();
  const [cardRow] = await sql<Row>`select * from user_credit_cards where id = ${input.cardId} and user_id = ${userId}`;
  if (!cardRow) return { ok: false as const, error: "Card not found." };
  const card = mapCardRow(cardRow);
  const spendMinor = minorOf(input.spend, card.currency);
  if (spendMinor <= 0) return { ok: false as const, error: "Spend amount must be positive." };
  const rate = card.categoryRates[input.category.toLowerCase()] ?? card.defaultRewardPct ?? 0;
  const cashbackMinor = input.cashback !== undefined && String(input.cashback).trim() !== ""
    ? minorOf(input.cashback, card.currency)
    : Math.round(spendMinor * (rate / 100));
  const cycle = input.cycleId || new Date().toISOString().slice(0, 7);
  await sql`
    insert into card_usage_logs (user_id, card_id, cycle_id, category, spend_minor, cashback_minor, description)
    values (${userId}, ${card.id}, ${cycle}, ${input.category || "general"}, ${spendMinor}, ${cashbackMinor}, ${(input.description || "").slice(0, 120)})
  `;
  return { ok: true as const };
}

export async function deleteCreditCardData(userId: string, cardId: number) {
  const sql = await getSql();
  await sql`delete from user_credit_cards where id = ${cardId} and user_id = ${userId}`;
  return { ok: true as const };
}

export async function recommendCardData(
  userId: string,
  input: { description: string; amount: number | string; category?: string; isInternational?: boolean; cycleId?: string },
) {
  const { cards, usage, cycleId } = await listCreditCardsAndUsageData(userId, input.cycleId);
  const category = input.category?.trim() || detectPurchaseCategory(input.description || "");
  const amountMinor = minorOf(input.amount, cards[0]?.currency || "INR");
  return {
    ok: true as const,
    cycleId,
    ...optimizeCardForPurchase(cards, usage, { amountMinor, category, isInternational: input.isInternational }),
  };
}

// =========================================================================
// 4. BHAV — EARNINGS & FILING SAFETY CHECK
// =========================================================================

export type FilingAnalysisRecord = {
  id: number;
  companyName: string;
  ticker: string;
  exchange: string;
  period: string;
  sourceDocName: string;
  healthScore: number;
  overallRisk: string;
  metrics: FilingMetrics;
  dimensions: FilingDimension[];
  redFlags: string[];
  citations: { source: string; period: string; reference: string }[];
  summary: string;
  plainExplanation: string;
  createdAt: string;
};

function mapFilingRow(r: Row): FilingAnalysisRecord {
  const metrics = j<FilingMetrics>(r.metrics_json, {});
  const scored = scoreFilingSafety(metrics);
  return {
    id: n(r.id),
    companyName: s(r.company_name),
    ticker: s(r.ticker),
    exchange: s(r.exchange) || "NSE",
    period: s(r.period),
    sourceDocName: s(r.source_doc_name),
    healthScore: n(r.health_score),
    overallRisk: s(r.overall_risk) || scored.overallRisk,
    metrics,
    dimensions: scored.dimensions,
    redFlags: j<string[]>(r.red_flags_json, scored.redFlags),
    citations: j<{ source: string; period: string; reference: string }[]>(r.citations_json, []),
    summary: s(r.summary),
    plainExplanation: s(r.plain_explanation),
    createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : s(r.created_at),
  };
}

export async function listFilingAnalysesData(userId: string): Promise<FilingAnalysisRecord[]> {
  const sql = await getSql();
  const rows = await sql<Row>`
    select * from filing_analyses
    where user_id = ${userId}
    order by created_at desc
    limit 20
  `;
  return rows.map(mapFilingRow);
}

function safeNum(v: unknown, min: number, max: number): number | null {
  if (typeof v !== "number" || !Number.isFinite(v)) return null;
  if (v < min || v > max) return null;
  return Math.round(v * 100) / 100;
}

/**
 * Auto-extract Stock Check fields from user-provided filing text (+ optional filename).
 * Runs deterministic extraction first, then optionally fills any missing fields via
 * Sarvam AI JSON mode (strictly grounded in provided text — never fabricated).
 */
export async function extractFilingFieldsData(
  userId: string,
  input: { filingText: string; sourceDocName?: string },
): Promise<{ ok: true; fields: ExtractedFilingFields; filledCount: number; usedAi: boolean }> {
  const maskedText = maskSensitiveBillText((input.filingText || "").slice(0, 12_000));
  const det = extractFilingFieldsFromText(maskedText, input.sourceDocName || "");
  const fields: ExtractedFilingFields = { ...det };
  let usedAi = false;

  const missingCore =
    fields.companyName == null ||
    fields.revenueGrowthPct == null ||
    fields.profitGrowthPct == null ||
    fields.debtToEquity == null ||
    fields.promoterPledgePct == null ||
    fields.operatingCashFlowPositive == null ||
    fields.auditorRedFlag == null;

  if (maskedText.trim().length >= 12 && missingCore && hasSarvamKey()) {
    const ai = await sarvamChat({
      userId,
      jsonMode: true,
      maxTokens: 320,
      messages: [
        {
          role: "system",
          content:
            'You extract explicitly stated financial filing fields into JSON ONLY. Keys: companyName (string|null), ticker (string|null), exchange ("NSE"|"BSE"|null), period (string|null), revenueGrowthPct (number|null), profitGrowthPct (number|null), debtToEquity (number|null), promoterPledgePct (number|null), operatingCashFlowPositive (boolean|null), auditorRedFlag (boolean|null). Rules: return null for any field not explicitly stated in the text; NEVER estimate or use outside knowledge; use negative numbers for declines; debt-free means debtToEquity=0; nil pledge means promoterPledgePct=0; clean/unqualified/unmodified opinion means auditorRedFlag=false; qualified/adverse/going-concern means auditorRedFlag=true.',
        },
        {
          role: "user",
          content: `Filename: ${input.sourceDocName || "none"}\n\nFiling text:\n${maskedText.slice(0, 6000)}`,
        },
      ],
    });
    if (ai.ok && ai.content.trim()) {
      try {
        const cleaned = ai.content.trim().replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
        const parsed = JSON.parse(cleaned) as Record<string, unknown>;
        usedAi = true;
        if (fields.companyName == null && typeof parsed.companyName === "string" && parsed.companyName.trim()) {
          fields.companyName = parsed.companyName.trim().slice(0, 80);
        }
        if (fields.ticker == null && typeof parsed.ticker === "string" && parsed.ticker.trim()) {
          fields.ticker = parsed.ticker.trim().toUpperCase().slice(0, 20);
        }
        if (fields.exchange == null && (parsed.exchange === "NSE" || parsed.exchange === "BSE")) {
          fields.exchange = parsed.exchange;
        }
        if (fields.period == null && typeof parsed.period === "string" && parsed.period.trim()) {
          fields.period = parsed.period.trim().slice(0, 40);
        }
        if (fields.revenueGrowthPct == null) fields.revenueGrowthPct = safeNum(parsed.revenueGrowthPct, -1000, 1000);
        if (fields.profitGrowthPct == null) fields.profitGrowthPct = safeNum(parsed.profitGrowthPct, -1000, 1000);
        if (fields.debtToEquity == null) fields.debtToEquity = safeNum(parsed.debtToEquity, 0, 50);
        if (fields.promoterPledgePct == null) fields.promoterPledgePct = safeNum(parsed.promoterPledgePct, 0, 100);
        if (fields.operatingCashFlowPositive == null && typeof parsed.operatingCashFlowPositive === "boolean") {
          fields.operatingCashFlowPositive = parsed.operatingCashFlowPositive;
        }
        if (fields.auditorRedFlag == null && typeof parsed.auditorRedFlag === "boolean") {
          fields.auditorRedFlag = parsed.auditorRedFlag;
        }
      } catch {
        // Keep deterministic extraction if model JSON is malformed.
      }
    }
  }

  const filledCount = Object.values(fields).filter((v) => v !== null && v !== "").length;
  return { ok: true, fields, filledCount, usedAi };
}

export async function analyzeCompanyFilingData(
  userId: string,
  input: {
    companyName: string;
    ticker?: string;
    exchange?: "NSE" | "BSE";
    period?: string;
    sourceDocName?: string;
    filingText?: string;
    metrics?: FilingMetrics;
    languageCode?: string;
  },
) {
  const maskedText = maskSensitiveBillText((input.filingText || "").slice(0, 12_000));
  const extracted = maskedText || input.sourceDocName
    ? (await extractFilingFieldsData(userId, { filingText: maskedText, sourceDocName: input.sourceDocName })).fields
    : extractFilingFieldsFromText("", "");

  const company = (input.companyName.trim() || extracted.companyName || "").slice(0, 80);
  if (!company) return { ok: false as const, error: "Enter a company name or ticker symbol." };

  const ticker = (input.ticker?.trim() || extracted.ticker || "").toUpperCase().slice(0, 20);
  const exchange = input.exchange || extracted.exchange || "NSE";
  const period = (input.period?.trim() || extracted.period || "").slice(0, 40);

  const metrics: FilingMetrics = { ...(input.metrics || {}) };
  if (metrics.revenueGrowthPct == null && extracted.revenueGrowthPct != null) metrics.revenueGrowthPct = extracted.revenueGrowthPct;
  if (metrics.profitGrowthPct == null && extracted.profitGrowthPct != null) metrics.profitGrowthPct = extracted.profitGrowthPct;
  if (metrics.debtToEquity == null && extracted.debtToEquity != null) metrics.debtToEquity = extracted.debtToEquity;
  if (metrics.promoterPledgePct == null && extracted.promoterPledgePct != null) metrics.promoterPledgePct = extracted.promoterPledgePct;
  if (metrics.auditorRedFlag == null && extracted.auditorRedFlag != null) metrics.auditorRedFlag = extracted.auditorRedFlag;
  if (metrics.operatingCashFlowPositive == null && extracted.operatingCashFlowPositive != null) {
    metrics.operatingCashFlowPositive = extracted.operatingCashFlowPositive;
  }

  const citations: { source: string; period: string; reference: string }[] = [];
  if (input.sourceDocName?.trim()) {
    citations.push({
      source: input.sourceDocName.trim(),
      period: period || "User-uploaded filing",
      reference: "Uploaded document text",
    });
  }

  const scored = scoreFilingSafety(metrics);
  let plainExplanation = scored.overallRisk === "insufficient_data"
    ? "Insufficient verified numbers provided. Upload an official filing excerpt or enter reported figures (revenue growth, profit growth, D/E, cash flow, promoter pledge) to generate a scorecard."
    : `${company} (${input.period || "latest"}) scored ${scored.healthScore}/100 (${scored.overallRisk.toUpperCase()} risk) based strictly on the provided disclosures. ${scored.redFlags.length ? `Key watchpoints: ${scored.redFlags.join(" ")}` : "No major red flags detected in the supplied metrics."}`;

  if (hasSarvamKey() && scored.overallRisk !== "insufficient_data") {
    const ai = await sarvamChat({
      userId,
      maxTokens: 260,
      messages: [
        {
          role: "system",
          content: `You are LifeOS's Company Report Check explainer, a plain-language financial research helper. Explain ONLY the provided metrics in simple language (${input.languageCode || "en-IN"}). Do NOT invent numbers, citations, news, or give buy/sell advice. Always clarify this is research only.`,
        },
        {
          role: "user",
          content: `Company: ${company} (${input.exchange || "NSE"} ${input.ticker || ""}) Period: ${input.period || "N/A"}\nMetrics: ${JSON.stringify(metrics)}\nDeterministic score: ${scored.healthScore}/100 (${scored.overallRisk})\nRed flags: ${scored.redFlags.join("; ") || "none"}`,
        },
      ],
    });
    if (ai.ok && ai.content.trim()) plainExplanation = ai.content.trim();
  }

  const sql = await getSql();
  const [row] = await sql<Row>`
    insert into filing_analyses (
      user_id, company_name, ticker, exchange, period, source_doc_name,
      health_score, overall_risk, metrics_json, red_flags_json, citations_json,
      summary, plain_explanation
    ) values (
      ${userId}, ${company}, ${ticker}, ${exchange},
      ${period}, ${(input.sourceDocName || "").slice(0, 120)},
      ${scored.healthScore}, ${scored.overallRisk},
      ${JSON.stringify(metrics)}::jsonb, ${JSON.stringify(scored.redFlags)}::jsonb, ${JSON.stringify(citations)}::jsonb,
      ${scored.disclaimer}, ${plainExplanation}
    )
    returning *
  `;
  return { ok: true as const, analysis: mapFilingRow(row!) };
}

export async function deleteFilingAnalysisData(userId: string, id: number) {
  const sql = await getSql();
  await sql`delete from filing_analyses where id = ${id} and user_id = ${userId}`;
  return { ok: true as const };
}
