/**
 * Deterministic 10-Language Indian Monetary Amount & Transaction Detector.
 * Supports English, Hindi, Telugu, Tamil, Kannada, Malayalam, Bengali, Marathi,
 * Gujarati, and Punjabi — native scripts, code-mixed phrases (Hinglish, Tenglish,
 * Tanglish, etc.), ALL Indic numeral scripts (०-९, ౦-౯, ௦-௯, ೦-೯, ൦-൯, ০-৯, ૦-૯, ੦-੯),
 * shorthand multipliers (2k, 1.5k, 1L, 1.5 lakh), multiple transactions per message,
 * payment methods, relative dates, and strict guards against hypotheticals/questions.
 */
import { inferBillCategory, type BillCategory } from "./bills.ts";
import { detectLanguage, normalizeIndicDigits, type LanguageCode } from "./i18n.ts";
import { shiftDay } from "./logic.ts";

export type DetectedTxn = {
  kind: "expense" | "income" | "refund" | "transfer";
  amountMajor: number;
  amountMinor: number;
  currency: string;
  category: BillCategory | "Salary" | "Income" | "Savings" | "Investments";
  merchant: string;
  description: string;
  occurredOn: string;
  paymentMethod: string;
  account: "main" | "savings" | "investments";
  confidence: "high" | "medium" | "low";
  rawSegment: string;
  detectedLanguage: LanguageCode;
};

export type DetectionResult = {
  isHypotheticalOrQuestion: boolean;
  needsClarification: boolean;
  detectedLanguage: LanguageCode;
  transactions: DetectedTxn[];
};

const QUESTION_OR_HYPOTHETICAL_RE =
  /^\s*(?:what|how|why|when|where|can\s+i|should\s+i|could\s+i|would|if\s+i|is\s+it|do\s+i|did\s+i|tell\s+me|explain|show\s+me|check\s+if|suppose|imagine|hypothetically)\b|\?\s*$|(?:\b(?:kitna|kitne|kya|kaise|enta|evlo|evvalavu|eshtu|ethra|koto|kiti|ketla|kinna)\b)|(?:कितना|कितने|क्या|कैसे|ఎంత|ఏమిటి|எவ்வளவு|என்ன|ಎಷ್ಟು|ಏನು|എത്ര|എന്ത്|কত|কী|किती|काय|કેટલા|કેટલું|શું|ਕਿੰਨਾ|ਕਿੰਨੇ|(?:^|\s)ਕੀ(?=\s|\?|$))/i;

const FINANCIAL_ACTION_RE =
  /(?:\b(?:spent|spend|paid|pay|bought|buy|purchased|purchase|ordered|order|add|added|log|logged|record|recorded|received|receive|got\s+paid|earned|earn|credited|salary|bonus|refund|refunded|cashback|saved|transferred|invested|rent\s+is|bill\s+is|cost|charged|kharch|karchu|kharchu|selavu|chelavu|khoroch|kiya|kiye|chesanu|chesa|pannen|madide|cheythu|korechi|kela|kele|karya|karyu|kita|kite|diya|dila|dilam|ichanu|koduthen|kotte|koduthu|aapyu|ditta|mila|mile|vachindi|vandhadhu|banditu|kitti|pelam|milala|malyo|milya|jeetham|sambalam|sambala|shambalam|beton|pagar|tankhwah|tankhah|vetan)\b|खर्च|किए|किया|दिए|दिया|भुगतान|खरीदा|खरीदे|मिले|मिला|वेतन|तनख्वाह|పొదుపు|ఖర్చు|చేశాను|చేశా|ఇచ్చాను|వచ్చింది|జీతం|కొన్నాను|చెల్లించాను|செலவு|செய்தேன்|கொடுத்தேன்|வந்தது|சம்பளம்|ಖರ್ಚು|ಮಾಡಿದ್ದೇನೆ|ಮಾಡಿದೆ|ಕೊಟ್ಟೆ|ಬಂತು|ಸಂಬಳ|ചെലവഴിച്ചു|ചെലവ്|ചെയ്തു|നൽകി|ലഭിച്ചു|ശമ്പളം|খরচ|করেছি|দিলাম|পেলাম|বেতন|केले|केला|दिले|मिळाले|पगार|ખર્ચ્યા|ખર્ચ|આપ્યા|મળ્યા|પગાર|ਖਰਚ|ਕੀਤੇ|ਦਿੱਤੇ|ਮਿਲਿਆ|ਤਨਖਾਹ)/i;

const INCOME_RE =
  /(?:\b(?:received|receive|got\s+paid|earned|earn|credited|salary|freelance\s+payment|bonus|income|dividend|stipend|jeetham|sambalam|sambala|shambalam|beton|pagar|tankhwah|tankhah|vetan|mila|mile|vachindi|vandhadhu|banditu|kitti|pelam|milala|malyo|milya)\b|मिला|मिले|वेतन|तनख्वाह|आय|कमाई|వచ్చింది|జీతం|ఆదాయం|సంపాదించాను|வந்தது|சம்பளம்|வருமானம்|ಬಂತು|ಸಂಬಳ|ಆದಾಯ|ലഭിച്ചു|ശമ്പളം|വരുമാനം|পেলাম|বেতন|আয়|मिळाले|पगार|उत्पन्न|મળ્યા|પગાર|આવક|ਮਿਲਿਆ|ਤਨਖਾਹ|ਆਮਦਨ)/i;

const REFUND_RE =
  /(?:\b(?:refund|refunded|cashback|reimburs\w*|returned\s+item)\b|रिफंड|वापसी|రీఫండ్|திரும்பப்|ಮರುಪಾವತಿ|റീഫണ്ട്|ফেরত|परतावा|રિફંડ|ਰਿਫੰਡ)/i;

const SAVINGS_TRANSFER_RE =
  /(?:\b(?:saved|put\s+in\s+savings|transferred\s+to\s+savings|moved\s+to\s+savings)\b|बचत\s*में|पొదుపు|சேமிப்பு|ಉಳಿತಾಯ|സമ്പാദ്യം|সঞ্চয়|बचत|બચત|ਬਚਤ)/i;

const INVEST_TRANSFER_RE =
  /(?:\b(?:invested|sip|mutual\s+fund\s+allocation|put\s+in\s+investments|transferred\s+to\s+investments)\b|निवेश|పెట్టుబడి|முதலீடு|ಹೂಡಿಕೆ|നിക്ഷേപം|বিনিয়োগ|गुंतवणूक|રોકાણ|ਨਿਵੇਸ਼)/i;

// Multilingual expense category cues (canonical English category keys stay untouched in DB)
const MULTILINGUAL_CATEGORY_PATTERNS: { category: BillCategory; re: RegExp }[] = [
  { category: "Groceries", re: /किराना|किराने|కిరాణా|సరుకులు|மளிகை|ದಿನಸಿ|പലചരക്ക്|বাজার|মুদি|किराणा|किराण्यावर|કરિયાણું|કરિયાણા|ਕਰਿਆਨਾ|ਕਰਿਆਨੇ|\b(?:groceries?|kirana|kiranam|maligai|dinasi|palacharakku|bajar|kariyana|kariyane)\b/i },
  { category: "Food", re: /खाना|खाने|भोजन|नाश्ता|చాయ్|టిఫిన్|భోజనం|ఆహారం|உணவு|சாப்பாடு|ಊಟ|ತಿಂಡಿ|ഭക്ഷണം|খাবার|জেवण|जेवण|જમવાનું|ખોરાક|ਖਾਣਾ|\b(?:food|dinner|lunch|breakfast|snack|meal|coffee|tea|chai|tiffin|bhojanam|sapadu|oota|khabar)\b/i },
  { category: "Rent", re: /किराया|అద్దె|வாடகை|ಬಾಡಿಗೆ|വാടക|ভাড়া|भाडे|ભાડું|ਕਿਰਾਇਆ/i },
  { category: "Electricity", re: /बिजली|కరెంట్|విద్యుత్|மின்சாரம்|ವಿದ್ಯುತ್|വൈദ്യുതി|বিদ্যুৎ|वीज|વીજળી|ਬਿਜਲੀ/i },
  { category: "Fuel", re: /पेट्रोल|डीजल|పెట్రోల్|డీజిల్|பெட்ரோல்|ಪೆಟ್ರೋಲ್|പെട്രോൾ|পেট্রোল|पेट्रोल|પેટ્રોલ|ਪੈਟਰੋਲ/i },
  { category: "Transportation", re: /ऑटो|कैब|बస్|బస్సు|రవాణా|பேருந்து|ಸಾರಿಗೆ|ബസ്|বাস|बस|બસ|ਬੱਸ|యాత్ర|किराया\s*ऑटो/i },
  { category: "Healthcare", re: /दवा|अस्पताल|డాక్టర్|మందులు|மருத்துவம்|ಔಷಧ|മരുന്ന്|ওষুধ|औषध|દવા|ਦਵਾਈ/i },
  { category: "Shopping", re: /खरीदारी|कपड़े|షాపింగ్|బట్టలు|ஷாப்பிங்|ಶಾಪಿಂಗ್|ഷോപ്പിംഗ്|কেনাকাটা|खरेदी|ખરીદી|ਖਰੀਦਦਾਰੀ/i },
];

const PAYMENT_METHOD_PATTERNS: { label: string; re: RegExp }[] = [
  { label: "UPI", re: /\b(?:upi|gpay|google\s*pay|phonepe|paytm|bhim)\b/i },
  { label: "Credit Card", re: /\b(?:credit\s*card|cc)\b/i },
  { label: "Debit Card", re: /\b(?:debit\s*card)\b/i },
  { label: "Card", re: /\b(?:card|visa|mastercard|rupay)\b/i },
  { label: "Cash", re: /\bcash\b|नकद|నగదు|ரொக்கம்|ನಗದು|പണം|নগদ|रोख|રોકડ|ਨਕਦ/i },
  { label: "Net Banking", re: /\b(?:net\s*banking|neft|imps|rtgs|bank\s*transfer)\b/i },
];

const INDIC_CURRENCY_WORD_RE =
  /(?:₹|\brs\.?|\binr\b|\brupees?\b|\broopayalu\b|\brupaye\b|\brupiya\b|\broobai\b|\brupai\b|\broopa\b|\btaka\b|रुपये|रुपया|रु\.?|రూపాయలు|రూ\.?|ரூபாய்|ರೂಪಾಯಿ|രൂപ|টাকা|રૂપિયા|ਰੁਪਏ)/i;

function detectPaymentMethod(text: string): string {
  for (const p of PAYMENT_METHOD_PATTERNS) {
    if (p.re.test(text)) return p.label;
  }
  return "";
}

function detectDate(text: string, today: string): string {
  const norm = normalizeIndicDigits(text);
  const iso = norm.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (iso) return iso[1];
  if (/\byesterday\b|कल\s*बीता|निన్న|నిన్న|நேற்று|ನಿನ್ನೆ|ഇന്നലെ|গতকাল|काल|ગઈકાલે|ਕੱਲ੍ਹ/i.test(text)) {
    return shiftDay(today, -1);
  }
  if (/\bday\s+before\s+yesterday\b/i.test(text)) return shiftDay(today, -2);
  const daysAgo = norm.match(/\b(\d{1,2})\s+days?\s+ago\b/i);
  if (daysAgo) return shiftDay(today, -Math.min(30, Number(daysAgo[1])));
  return today;
}

/** Parse shorthand numeric multipliers (`2k`, `1.5k`, `1L`, `1.5 lakh`, `2.5 thousand`, `₹1,200.50`). */
function parseAmountToken(numRaw: string, unitRaw: string): number | null {
  const cleaned = numRaw.replace(/,/g, "").trim();
  const base = Number(cleaned);
  if (!Number.isFinite(base) || base <= 0) return null;
  const u = (unitRaw || "").toLowerCase().trim();
  if (u === "k" || u.startsWith("thousand")) return base * 1_000;
  if (u === "l" || u.startsWith("lakh") || u.startsWith("lac")) return base * 100_000;
  if (u === "cr" || u.startsWith("crore")) return base * 10_000_000;
  return base;
}

/** Extract monetary amount candidate from a clause after normalizing Indic digits. */
function extractAmountFromClause(
  rawClause: string,
  defaultCurrency = "INR",
): { amountMajor: number; currency: string; matched: string } | null {
  const clause = normalizeIndicDigits(rawClause);
  const masked = clause
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, " ")
    .replace(/\b\d{1,2}[\/-]\d{1,2}[\/-]\d{2,4}\b/g, " ")
    .replace(/\b\d{1,2}:\d{2}\b/g, " ")
    .replace(/\b\d+(?:\.\d+)?\s*%/g, " ")
    .replace(/\b\d{10,13}\b/g, " ")
    .replace(/\b\d+(?:\.\d+)?\s*(?:kg|g|gm|ml|ltr|litres?|pcs?|pieces?|items?|hours?|hrs?|mins?|days?|months?|years?)\b/gi, " ");

  const explicitRe =
    /(?:(₹|rs\.?|inr|\$|usd|eur|€|gbp|£)\s*)?(\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)\s*(k|thousand|lakhs?|lacs?|crores?|cr|l(?=\b))?\s*(rs\.?|inr|rupees?|roopayalu|rupaye|rupiya|roobai|rupai|roopa|taka|bucks|usd|dollars?|रुपये|रुपया|రూపాయలు|ரூபாய்|ರೂಪಾಯಿ|രൂപ|টাকা|રૂપિયા|ਰੁਪਏ)?/gi;

  let best: { amountMajor: number; currency: string; matched: string; score: number } | null = null;
  let m: RegExpExecArray | null;
  while ((m = explicitRe.exec(masked)) !== null) {
    const prefix = m[1] || "";
    const numStr = m[2];
    const mult = m[3] || "";
    const suffix = m[4] || "";
    const amountMajor = parseAmountToken(numStr, mult);
    if (!amountMajor || amountMajor <= 0 || amountMajor > 100_000_000) continue;

    // Avoid plain years like "2026" unless prefixed with currency or clearly a round spend amount like 2000
    const rawNum = numStr.replace(/,/g, "");
    const isLikelyYear =
      !prefix &&
      !suffix &&
      !mult &&
      /^20\d{2}$/.test(rawNum) &&
      Number(rawNum) % 50 !== 0;
    if (isLikelyYear) continue;

    const currency =
      prefix === "$" || /usd|dollar/i.test(suffix)
        ? "USD"
        : prefix === "€"
          ? "EUR"
          : prefix === "£"
            ? "GBP"
            : prefix || suffix || INDIC_CURRENCY_WORD_RE.test(rawClause)
              ? "INR"
              : defaultCurrency;

    let score = 0;
    if (prefix) score += 5;
    if (suffix) score += 4;
    if (mult) score += 4;
    if (numStr.includes(",")) score += 2;
    if (amountMajor >= 10) score += 1;

    if (!best || score > best.score) {
      best = { amountMajor, currency, matched: m[0].trim(), score };
    }
  }
  return best ? { amountMajor: best.amountMajor, currency: best.currency, matched: best.matched } : null;
}

function inferMultilingualCategory(
  merchant: string,
  clause: string,
  merchantPrefs: Record<string, string>,
): BillCategory {
  const base = inferBillCategory(merchant, clause, merchantPrefs);
  if (base !== "Other") return base;
  for (const rule of MULTILINGUAL_CATEGORY_PATTERNS) {
    if (rule.re.test(clause) || rule.re.test(merchant)) return rule.category;
  }
  return "Other";
}

function extractDescription(
  clause: string,
  amountToken: string,
  kind: DetectedTxn["kind"],
  category: string,
): { description: string; merchant: string } {
  const norm = normalizeIndicDigits(clause);
  const withoutAmt = norm.replace(amountToken, " ");
  const prepMatch = withoutAmt.match(/\b(?:on|for|at|from|to|towards)\s+([a-zA-Z0-9&'.\-\s]{2,48})/i);
  if (prepMatch) {
    const clean = prepMatch[1]
      .replace(/\b(?:yesterday|today|via\s+\w+|using\s+\w+|with\s+\w+|by\s+\w+|in\s+cash|rupees|rs|inr)\b/gi, "")
      .replace(/[.,!?]+$/, "")
      .trim();
    if (clean) {
      const titled = clean.charAt(0).toUpperCase() + clean.slice(1);
      return { description: titled, merchant: titled };
    }
  }
  // If original text contains non-ASCII Indic script, preserve the concise original phrase (great for audit & clarity)
  if (/[^\x00-\x7F]/.test(clause)) {
    const trimmed = clause.trim().replace(/[।.!?]+$/, "").slice(0, 80);
    return { description: trimmed || category, merchant: category };
  }
  const stripped = withoutAmt
    .replace(/\b(?:i|nenu|naan|naanu|njan|ami|mi|hu|main|maine|aaj|eroju|yesterday|today|just|spent|spend|paid|bought|purchased|ordered|add|added|received|earned|got|my|is|a|an|the|ki|pe|par|rs\.?|inr|rupees|roopayalu|rupaye|chesanu|chesa|kharch|kiya|upi|cash|card|gpay|phonepe|paytm)\b/gi, " ")
    .replace(/\s+/g, " ")
    .replace(/^[\s,.:;-]+|[\s,.:;-]+$/g, "")
    .trim();
  if (stripped.length >= 2) {
    const titled = stripped.charAt(0).toUpperCase() + stripped.slice(1);
    return { description: titled.slice(0, 80), merchant: titled.slice(0, 60) };
  }
  const fallback = kind === "income" ? "Income" : kind === "refund" ? "Refund" : kind === "transfer" ? "Transfer" : category !== "Other" ? category : "Expense";
  return { description: fallback, merchant: "" };
}

/**
 * Detect one or more real financial transactions from natural-language chat text
 * in any of the 10 supported Indian languages (native script or code-mixed).
 */
export function detectTransactionsFromText(
  text: string,
  today: string,
  defaultCurrency = "INR",
  merchantPrefs: Record<string, string> = {},
): DetectionResult {
  const clean = (text || "").trim();
  const detectedLanguage = detectLanguage(clean, "en");
  if (!clean) {
    return { isHypotheticalOrQuestion: false, needsClarification: false, detectedLanguage, transactions: [] };
  }

  // Never auto-record questions, hypotheticals, or spending lookup queries in any language!
  if (QUESTION_OR_HYPOTHETICAL_RE.test(clean) && !/\b(?:add|record|log|save)\b/i.test(clean)) {
    return { isHypotheticalOrQuestion: true, needsClarification: false, detectedLanguage, transactions: [] };
  }
  if (!FINANCIAL_ACTION_RE.test(clean)) {
    return { isHypotheticalOrQuestion: false, needsClarification: false, detectedLanguage, transactions: [] };
  }

  const effectiveDefaultCurrency =
    detectedLanguage !== "en" || INDIC_CURRENCY_WORD_RE.test(clean) ? "INR" : defaultCurrency;

  // Split multi-clause messages while keeping thousands separators ("₹1,200") intact.
  const clauses = clean
    .split(/\s*(?:,\s+|\band\b|\bthen\b|\balso\b|;\s*|\bమరియు\b|\bऔर\b|\bமற்றும்\b|\bಮತ್ತು\b|\bഒപ്പം\b|\bএবং\b|\bआणि\b|\bઅને\b|\bਅਤੇ\b)\s*/i)
    .map((c) => c.trim())
    .filter(Boolean);

  const transactions: DetectedTxn[] = [];
  let inheritedKind: DetectedTxn["kind"] = "expense";
  let inheritedDate = detectDate(clean, today);
  const globalPayment = detectPaymentMethod(clean);

  if (REFUND_RE.test(clean) && !INCOME_RE.test(clean)) inheritedKind = "refund";
  else if (INCOME_RE.test(clean) && clauses.length === 1) inheritedKind = "income";
  else if (SAVINGS_TRANSFER_RE.test(clean) && clauses.length === 1) inheritedKind = "transfer";
  else if (INVEST_TRANSFER_RE.test(clean) && clauses.length === 1) inheritedKind = "transfer";

  for (const clause of clauses) {
    const amt = extractAmountFromClause(clause, effectiveDefaultCurrency);
    if (!amt) continue;

    let kind: DetectedTxn["kind"] = inheritedKind;
    let account: DetectedTxn["account"] = "main";
    if (REFUND_RE.test(clause)) kind = "refund";
    else if (INCOME_RE.test(clause)) kind = "income";
    else if (INVEST_TRANSFER_RE.test(clause)) {
      kind = "transfer";
      account = "investments";
    } else if (SAVINGS_TRANSFER_RE.test(clause)) {
      kind = "transfer";
      account = "savings";
    } else if (/\b(?:spent|paid|bought|ordered|rent|bill)\b|खर्च|ఖర్చు|செலவு|ಖರ್ಚು|ചെലവ്|খরচ|खर्च|ખર્ચ|ਖਰਚ/i.test(clause)) {
      kind = "expense";
    }
    inheritedKind = kind;

    const explicitClauseDate = /(?:\d{4}-\d{2}-\d{2}|yesterday|days?\s+ago|నిన్న|நேற்று|ನಿನ್ನೆ|ഇന്നലെ|গতকাল|काल|ગઈકાલે|ਕੱਲ੍ਹ)/i.test(normalizeIndicDigits(clause));
    const occurredOn = explicitClauseDate ? detectDate(clause, today) : inheritedDate;
    inheritedDate = occurredOn;
    const paymentMethod = detectPaymentMethod(clause) || globalPayment;

    const provisionalCategory =
      kind === "income"
        ? /salary|वेतन|तनख्वाह|జీతం|சம்பளம்|ಸಂಬಳ|ശമ്പളം|বেতন|पगार|પગાર|ਤਨਖਾਹ|jeetham|sambalam|beton|pagar|tankhwah|tankhah/i.test(clause)
          ? "Salary"
          : "Income"
        : kind === "transfer"
          ? account === "investments"
            ? "Investments"
            : "Savings"
          : inferMultilingualCategory("", clause, merchantPrefs);

    const { description, merchant } = extractDescription(clause, amt.matched, kind, provisionalCategory);
    const category: DetectedTxn["category"] =
      kind === "income" || kind === "transfer"
        ? provisionalCategory
        : inferMultilingualCategory(merchant, clause, merchantPrefs);

    const amountMinor = amt.currency === "JPY" ? Math.round(amt.amountMajor) : Math.round(amt.amountMajor * 100);
    transactions.push({
      kind,
      amountMajor: amt.amountMajor,
      amountMinor,
      currency: amt.currency,
      category,
      merchant,
      description,
      occurredOn,
      paymentMethod,
      account,
      confidence: amt.currency && description ? "high" : "medium",
      rawSegment: clause,
      detectedLanguage,
    });
  }

  return {
    isHypotheticalOrQuestion: false,
    needsClarification: false,
    detectedLanguage,
    transactions,
  };
}
