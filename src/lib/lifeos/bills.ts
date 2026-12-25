/**
 * Pure Deterministic Bill Understanding, Categorization, Duplicate Detection &
 * Recurring Bill Pattern Engine (zero DB calls, zero LLM arithmetic).
 */
import { toMinor } from "./logic.ts";
import type { Bill, Txn } from "./types.ts";

export const BILL_CATEGORIES = [
  "Food",
  "Groceries",
  "Shopping",
  "Utilities",
  "Electricity",
  "Water",
  "Internet",
  "Mobile",
  "Rent",
  "Transportation",
  "Fuel",
  "Healthcare",
  "Education",
  "Entertainment",
  "Insurance",
  "Subscriptions",
  "Travel",
  "Other",
] as const;

export type BillCategory = (typeof BILL_CATEGORIES)[number];

export type BillLineItem = {
  description: string;
  amountMinor: number | null;
  quantity?: number;
};

export type NormalizedBillExtraction = {
  provider: string;
  billTitle: string;
  invoiceNumber: string;
  subtotalMinor: number | null;
  taxMinor: number | null;
  discountMinor: number | null;
  totalPayableMinor: number | null;
  currency: string;
  invoiceDate: string | null;
  dueDate: string | null;
  paymentDate: string | null;
  paymentMethod: string;
  paymentStatus: "unpaid" | "paid" | "unknown";
  category: BillCategory;
  description: string;
  recurrenceHint: "" | "weekly" | "monthly" | "yearly";
  lineItems: BillLineItem[];
  confidence: "high" | "medium" | "low";
  needsAmountConfirmation: boolean;
};

export type DuplicateMatch = {
  isDuplicate: boolean;
  reason: string;
  matchedType?: "bill" | "transaction";
  matchedId?: number;
};

export type RecurringSuggestion = {
  isRecurring: boolean;
  cadence: "weekly" | "monthly" | "yearly";
  suggestedDueDay: number;
  suggestedAmountMinor: number;
  message: string;
};

export function normalizeMerchantKey(name: string): string {
  return (name || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .slice(0, 80);
}

const CATEGORY_KEYWORDS: { category: BillCategory; re: RegExp }[] = [
  { category: "Electricity", re: /\b(electric(?:ity)?|power|bescom|tneb|msedcl|tata\s*power|adani\s*electric|discom|kwh|energy\s*charge)\b/i },
  { category: "Water", re: /\b(water\s*bill|bwssb|water\s*supply|sewerage|municipal\s*water)\b/i },
  { category: "Internet", re: /\b(broadband|fiber|fibernet|wifi|internet|act\s*fibernet|jiofiber|airtel\s*xstream)\b/i },
  { category: "Mobile", re: /\b(mobile\s*recharge|prepaid|postpaid|telecom|airtel|jio|vodafone|\bvi\b|bsnl|data\s*plan)\b/i },
  { category: "Utilities", re: /\b(gas\s*bill|indane|bharat\s*gas|hp\s*gas|lpg|utility|utilities)\b/i },
  { category: "Rent", re: /\b(rent|landlord|lease|house\s*rent|apartment\s*rent|maintenance\s*fee)\b/i },
  { category: "Groceries", re: /\b(grocery|groceries|supermarket|dmart|bigbasket|blinkit|zepto|instamart|reliance\s*fresh|more\s*store|spencer|whole\s*foods)\b/i },
  { category: "Food", re: /\b(restaurant|cafe|coffee|swiggy|zomato|ubereats|doordash|dining|bakery|pizza|burger|starbucks|mcdonald)\b/i },
  { category: "Fuel", re: /\b(fuel|petrol|diesel|iocl|indian\s*oil|bharat\s*petroleum|bpcl|hpcl|shell|gas\s*station)\b/i },
  { category: "Transportation", re: /\b(uber|ola|rapido|metro|rail|irctc|bus|cab|taxi|toll|fastag|parking)\b/i },
  { category: "Healthcare", re: /\b(hospital|clinic|pharmacy|apollo|medplus|1mg|medical|doctor|lab|diagnostic|medicine|dental)\b/i },
  { category: "Education", re: /\b(tuition|school|college|university|course|udemy|coursera|exam\s*fee|books|education)\b/i },
  { category: "Insurance", re: /\b(insurance|premium|lic|policy|hdfc\s*ergo|icici\s*lombard|health\s*cover|term\s*plan)\b/i },
  { category: "Subscriptions", re: /\b(subscription|netflix|spotify|prime\s*video|disney|hotstar|youtube\s*premium|icloud|google\s*one|chatgpt|saas|monthly\s*plan)\b/i },
  { category: "Entertainment", re: /\b(movie|cinema|pvr|inox|bookmyshow|concert|game|steam|playstation)\b/i },
  { category: "Travel", re: /\b(flight|indigo|air\s*india|hotel|airbnb|makemytrip|goibibo|booking\.com|resort)\b/i },
  { category: "Shopping", re: /\b(shopping|shop|clothes|clothing|apparel|shoes|footwear|mall|amazon|flipkart|myntra|ajio|meesho|nykaa|apple\s*store|croma|electronics|gadget|retail|invoice|order)\b/i },
];

export function inferBillCategory(
  provider: string,
  textHint: string,
  merchantPrefs: Record<string, string> = {},
): BillCategory {
  const key = normalizeMerchantKey(provider);
  if (key && merchantPrefs[key]) {
    const match = BILL_CATEGORIES.find((c) => c.toLowerCase() === merchantPrefs[key].toLowerCase());
    if (match) return match;
  }
  const combined = `${provider} ${textHint}`;
  for (const rule of CATEGORY_KEYWORDS) {
    if (rule.re.test(combined)) return rule.category;
  }
  return "Other";
}

function asIsoDate(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const trimmed = v.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) return trimmed.slice(0, 10);
  // Handle DD/MM/YYYY or DD-MM-YYYY common in Indian bills
  const dmy = trimmed.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})$/);
  if (dmy) {
    const dd = dmy[1].padStart(2, "0");
    const mm = dmy[2].padStart(2, "0");
    const yyyy = dmy[3];
    if (Number(mm) >= 1 && Number(mm) <= 12 && Number(dd) >= 1 && Number(dd) <= 31) {
      return `${yyyy}-${mm}-${dd}`;
    }
  }
  return null;
}

function pickMinor(v: unknown, currency: string): number | null {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number" && Number.isFinite(v) && v >= 0) {
    return currency === "JPY" ? Math.round(v) : Math.round(v * 100);
  }
  if (typeof v === "string") {
    return toMinor(v, currency);
  }
  return null;
}

/**
 * Safely parse structured JSON extracted by Sarvam Document AI (`sarvam-vision-v1`).
 * Never invents missing amounts or dates; flags `needsAmountConfirmation` when unclear.
 */
export function parseExtractedBillJson(
  rawJson: string,
  fallbackCurrency = "INR",
  merchantPrefs: Record<string, string> = {},
  filenameHint = "",
): NormalizedBillExtraction {
  let obj: Record<string, unknown> = {};
  try {
    const parsed = JSON.parse(rawJson);
    if (parsed && typeof parsed === "object") {
      obj = (parsed.data && typeof parsed.data === "object" ? parsed.data : parsed) as Record<string, unknown>;
    }
  } catch {
    obj = {};
  }

  const currency = typeof obj.currency === "string" && obj.currency.trim()
    ? obj.currency.trim().toUpperCase().slice(0, 8)
    : fallbackCurrency || "INR";

  const provider = typeof obj.merchant === "string"
    ? obj.merchant.trim().slice(0, 120)
    : typeof obj.provider === "string"
      ? obj.provider.trim().slice(0, 120)
      : "";

  const billTitle = typeof obj.bill_title === "string" && obj.bill_title.trim()
    ? obj.bill_title.trim().slice(0, 120)
    : typeof obj.document_type === "string" && obj.document_type.trim()
      ? obj.document_type.trim().slice(0, 80)
      : provider || filenameHint.replace(/\.[^.]+$/, "").slice(0, 80) || "Uploaded bill";

  const invoiceNumber = typeof obj.invoice_number === "string"
    ? obj.invoice_number.trim().slice(0, 80)
    : typeof obj.bill_number === "string"
      ? obj.bill_number.trim().slice(0, 80)
      : "";

  const subtotalMinor = pickMinor(obj.subtotal ?? obj.sub_total, currency);
  const taxMinor = pickMinor(obj.tax ?? obj.tax_amount ?? obj.gst ?? obj.total_tax, currency);
  const discountMinor = pickMinor(obj.discount ?? obj.discount_amount, currency);
  const grandTotalMinor = pickMinor(obj.grand_total ?? obj.net_payable ?? obj.final_bill_amount ?? obj.final_amount, currency);
  const amountDueMinor = pickMinor(obj.amount_due ?? obj.total_payable ?? obj.payable_amount, currency);
  const amountPaidMinor = pickMinor(obj.amount_paid ?? obj.paid_amount, currency);
  const totalMinor = pickMinor(obj.total_amount ?? obj.total, currency);
  const paymentMethod = typeof obj.payment_method === "string" ? obj.payment_method.trim().slice(0, 40) : "";

  const rawStatus = String(obj.payment_status ?? "").toLowerCase();
  let paymentStatus: "unpaid" | "paid" | "unknown" = "unknown";
  if (rawStatus.includes("unpaid") || rawStatus.includes("pending") || rawStatus.includes("due")) {
    paymentStatus = "unpaid";
  } else if (rawStatus.includes("paid") || rawStatus.includes("completed") || rawStatus.includes("settled")) {
    paymentStatus = "paid";
  } else if (amountPaidMinor && amountPaidMinor > 0 && (!amountDueMinor || amountDueMinor === 0)) {
    paymentStatus = "paid";
  } else if (amountDueMinor && amountDueMinor > 0 && (!amountPaidMinor || amountPaidMinor === 0)) {
    paymentStatus = "unpaid";
  }

  // Strictly prioritize Grand Total > Total Amount > Net Payable / Amount Due > Amount Paid.
  // Never confuse subtotal, GST/tax, discount, or previous balance for the final bill amount!
  const totalPayableMinor =
    grandTotalMinor ??
    totalMinor ??
    (paymentStatus === "unpaid" ? amountDueMinor : null) ??
    (paymentStatus === "paid" ? amountPaidMinor : null) ??
    amountDueMinor ??
    amountPaidMinor ??
    (subtotalMinor !== null ? subtotalMinor + (taxMinor ?? 0) - (discountMinor ?? 0) : null);

  const invoiceDate = asIsoDate(obj.invoice_date ?? obj.date);
  const dueDate = asIsoDate(obj.due_date);
  const paymentDate = asIsoDate(obj.payment_date);

  const suggestedCat = typeof obj.suggested_category === "string" ? obj.suggested_category.trim() : "";
  const categoryMatch = BILL_CATEGORIES.find((c) => c.toLowerCase() === suggestedCat.toLowerCase());
  const category: BillCategory =
    categoryMatch ?? inferBillCategory(provider, `${billTitle} ${filenameHint} ${obj.description ?? ""}`, merchantPrefs);

  const rawRec = String(obj.recurrence ?? obj.recurrence_hint ?? "").toLowerCase();
  const recurrenceHint: "" | "weekly" | "monthly" | "yearly" =
    rawRec.includes("month") || ["Electricity", "Water", "Internet", "Mobile", "Rent", "Subscriptions"].includes(category)
      ? "monthly"
      : rawRec.includes("week")
        ? "weekly"
        : rawRec.includes("year") || rawRec.includes("annual") || category === "Insurance"
          ? "yearly"
          : "";

  const lineItems: BillLineItem[] = Array.isArray(obj.line_items)
    ? obj.line_items.slice(0, 20).map((item) => {
        const row = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
        return {
          description: String(row.description ?? row.name ?? row.item ?? "Item").slice(0, 120),
          amountMinor: pickMinor(row.amount ?? row.price ?? row.total, currency),
          quantity:
            typeof row.quantity === "number"
              ? row.quantity
              : typeof row.qty === "number"
                ? row.qty
                : undefined,
        };
      })
    : [];

  const needsAmountConfirmation = totalPayableMinor === null || totalPayableMinor <= 0;
  const confidence: "high" | "medium" | "low" = needsAmountConfirmation
    ? "low"
    : provider && (invoiceDate || dueDate)
      ? "high"
      : "medium";

  const description = typeof obj.description === "string" && obj.description.trim()
    ? obj.description.trim().slice(0, 240)
    : provider || billTitle;

  return {
    provider,
    billTitle,
    invoiceNumber,
    subtotalMinor,
    taxMinor,
    discountMinor,
    totalPayableMinor,
    currency,
    invoiceDate,
    dueDate,
    paymentDate,
    paymentMethod,
    paymentStatus,
    category,
    description,
    recurrenceHint,
    lineItems,
    confidence,
    needsAmountConfirmation,
  };
}

/** Deterministic duplicate check before saving any bill or expense. */
export function detectDuplicateBill(
  candidate: Pick<NormalizedBillExtraction, "provider" | "invoiceNumber" | "totalPayableMinor" | "invoiceDate" | "dueDate">,
  existingBills: Pick<Bill, "id" | "name" | "amountMinor" | "nextDue" | "active">[],
  existingTxns: Pick<Txn, "id" | "kind" | "amountMinor" | "note" | "merchant" | "occurredOn">[],
  existingExtractions: { id: number; provider: string; invoiceNumber: string; totalPayableMinor: number | null; status: string }[] = [],
): DuplicateMatch {
  const merchantKey = normalizeMerchantKey(candidate.provider);
  const invNorm = (candidate.invoiceNumber || "").trim().toLowerCase();

  if (invNorm && merchantKey) {
    const extHit = existingExtractions.find(
      (e) =>
        e.status !== "dismissed" &&
        normalizeMerchantKey(e.provider) === merchantKey &&
        e.invoiceNumber.trim().toLowerCase() === invNorm,
    );
    if (extHit) {
      return {
        isDuplicate: true,
        reason:
          extHit.status === "proposed"
            ? `Invoice #${candidate.invoiceNumber} from ${candidate.provider} was already uploaded and is awaiting confirmation.`
            : `Invoice #${candidate.invoiceNumber} from ${candidate.provider} appears to have already been recorded.`,
      };
    }
  }

  if (candidate.totalPayableMinor && candidate.totalPayableMinor > 0) {
    // Check existing unpaid bills with matching provider + amount + due date
    if (merchantKey && candidate.dueDate) {
      const billHit = existingBills.find(
        (b) =>
          b.active &&
          b.amountMinor === candidate.totalPayableMinor &&
          b.nextDue === candidate.dueDate &&
          normalizeMerchantKey(b.name).includes(merchantKey.split(" ")[0] || "___"),
      );
      if (billHit) {
        return {
          isDuplicate: true,
          reason: `A bill for "${billHit.name}" with the same amount and due date (${billHit.nextDue}) already exists.`,
          matchedType: "bill",
          matchedId: billHit.id,
        };
      }
    }

    // Check existing paid expense transactions with matching merchant + amount + date
    if (merchantKey && candidate.invoiceDate) {
      const txHit = existingTxns.find(
        (t) =>
          t.kind === "expense" &&
          t.amountMinor === candidate.totalPayableMinor &&
          t.occurredOn === candidate.invoiceDate &&
          (normalizeMerchantKey(t.note).includes(merchantKey.split(" ")[0] || "___") ||
            normalizeMerchantKey(t.merchant).includes(merchantKey.split(" ")[0] || "___")),
      );
      if (txHit) {
        return {
          isDuplicate: true,
          reason: `An expense matching "${txHit.note || txHit.merchant}" on ${txHit.occurredOn} with the same amount is already recorded.`,
          matchedType: "transaction",
          matchedId: txHit.id,
        };
      }
    }
  }

  return { isDuplicate: false, reason: "" };
}

/** Detect recurring bill pattern from previous uploaded bills with the same provider. */
export function detectRecurringBillPattern(
  candidate: Pick<NormalizedBillExtraction, "provider" | "totalPayableMinor" | "dueDate" | "invoiceDate" | "category">,
  pastExtractions: { provider: string; invoiceDate: string | null; dueDate: string | null; totalPayableMinor: number | null }[],
): RecurringSuggestion | null {
  const key = normalizeMerchantKey(candidate.provider);
  if (!key || !candidate.totalPayableMinor) return null;
  const refDate = candidate.dueDate || candidate.invoiceDate;
  const refTime = refDate ? new Date(`${refDate}T00:00:00Z`).getTime() : NaN;
  const sameProvider = pastExtractions.filter((p) => {
    if (normalizeMerchantKey(p.provider) !== key) return false;
    const prevDate = p.dueDate || p.invoiceDate;
    if (!prevDate || !Number.isFinite(refTime)) return false;
    const prevTime = new Date(`${prevDate}T00:00:00Z`).getTime();
    const diffDays = Math.abs(refTime - prevTime) / (1000 * 60 * 60 * 24);
    // Ignore same-day/within-week re-uploads or duplicates when suggesting recurring schedules.
    return diffDays >= 7;
  });
  if (sameProvider.length < 1) return null;

  const dueDay = refDate ? Number(refDate.slice(8, 10)) || 1 : 1;
  return {
    isRecurring: true,
    cadence: candidate.category === "Insurance" ? "yearly" : "monthly",
    suggestedDueDay: dueDay,
    suggestedAmountMinor: candidate.totalPayableMinor,
    message: `Detected previous bill(s) from ${candidate.provider}. Consider tracking this as a recurring ${candidate.category === "Insurance" ? "yearly" : "monthly"} bill around day ${dueDay}.`,
  };
}
