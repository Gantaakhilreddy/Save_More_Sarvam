/**
 * Core 10-Language Indian Multilingual Architecture for LifeOS / Save More.
 * Pure module — works identically on browser and server (zero DB calls).
 */

export const SUPPORTED_LANGUAGE_CODES = [
  "en",
  "hi",
  "te",
  "ta",
  "kn",
  "ml",
  "bn",
  "mr",
  "gu",
  "pa",
] as const;

export type LanguageCode = (typeof SUPPORTED_LANGUAGE_CODES)[number];

export type LanguageMeta = {
  code: LanguageCode;
  label: string;
  englishName: string;
  bcp47: string;
  intlLocale: string;
  currencyWord: string;
  sarvamTtsSupported: boolean;
  sarvamSttSupported: boolean;
};

export const SUPPORTED_LANGUAGES: readonly LanguageMeta[] = [
  { code: "en", label: "English", englishName: "English", bcp47: "en-IN", intlLocale: "en-IN", currencyWord: "rupees", sarvamTtsSupported: true, sarvamSttSupported: true },
  { code: "hi", label: "हिन्दी", englishName: "Hindi", bcp47: "hi-IN", intlLocale: "hi-IN", currencyWord: "रुपये", sarvamTtsSupported: true, sarvamSttSupported: true },
  { code: "te", label: "తెలుగు", englishName: "Telugu", bcp47: "te-IN", intlLocale: "te-IN", currencyWord: "రూపాయలు", sarvamTtsSupported: true, sarvamSttSupported: true },
  { code: "ta", label: "தமிழ்", englishName: "Tamil", bcp47: "ta-IN", intlLocale: "ta-IN", currencyWord: "ரூபாய்", sarvamTtsSupported: true, sarvamSttSupported: true },
  { code: "kn", label: "ಕನ್ನಡ", englishName: "Kannada", bcp47: "kn-IN", intlLocale: "kn-IN", currencyWord: "ರೂಪಾಯಿ", sarvamTtsSupported: true, sarvamSttSupported: true },
  { code: "ml", label: "മലയാളം", englishName: "Malayalam", bcp47: "ml-IN", intlLocale: "ml-IN", currencyWord: "രൂപ", sarvamTtsSupported: true, sarvamSttSupported: true },
  { code: "bn", label: "বাংলা", englishName: "Bengali", bcp47: "bn-IN", intlLocale: "bn-IN", currencyWord: "টাকা", sarvamTtsSupported: true, sarvamSttSupported: true },
  { code: "mr", label: "मराठी", englishName: "Marathi", bcp47: "mr-IN", intlLocale: "mr-IN", currencyWord: "रुपये", sarvamTtsSupported: true, sarvamSttSupported: true },
  { code: "gu", label: "ગુજરાતી", englishName: "Gujarati", bcp47: "gu-IN", intlLocale: "gu-IN", currencyWord: "રૂપિયા", sarvamTtsSupported: true, sarvamSttSupported: true },
  { code: "pa", label: "ਪੰਜਾਬੀ", englishName: "Punjabi", bcp47: "pa-IN", intlLocale: "pa-IN", currencyWord: "ਰੁਪਏ", sarvamTtsSupported: true, sarvamSttSupported: true },
] as const;

const LANG_BY_CODE = new Map<LanguageCode, LanguageMeta>(
  SUPPORTED_LANGUAGES.map((l) => [l.code, l]),
);

export function isLanguageCode(value: unknown): value is LanguageCode {
  return typeof value === "string" && (SUPPORTED_LANGUAGE_CODES as readonly string[]).includes(value);
}

export function normalizeLanguageCode(value: unknown, fallback: LanguageCode = "en"): LanguageCode {
  if (typeof value !== "string") return fallback;
  const clean = value.trim().toLowerCase().slice(0, 5);
  const short = clean.split("-")[0];
  return isLanguageCode(short) ? short : fallback;
}

export function getLanguageMeta(code: unknown): LanguageMeta {
  return LANG_BY_CODE.get(normalizeLanguageCode(code)) ?? SUPPORTED_LANGUAGES[0];
}

export function toSarvamLanguageCode(code: unknown): string {
  return getLanguageMeta(code).bcp47;
}

export function fromSarvamLanguageCode(bcp47: unknown, fallback: LanguageCode = "en"): LanguageCode {
  return normalizeLanguageCode(bcp47, fallback);
}

/**
 * Convert Indic regional numeral scripts to ASCII digits (0-9).
 * Covers Devanagari (hi/mr), Bengali (bn), Gurmukhi (pa), Gujarati (gu),
 * Tamil (ta), Telugu (te), Kannada (kn), and Malayalam (ml).
 */
const INDIC_DIGIT_BASES = [
  0x0966, // Devanagari (०-९)
  0x09e6, // Bengali (০-৯)
  0x0a66, // Gurmukhi (੦-੯)
  0x0ae6, // Gujarati (૦-૯)
  0x0be6, // Tamil (௦-௯)
  0x0c66, // Telugu (౦-౯)
  0x0ce6, // Kannada (೦-೯)
  0x0d66, // Malayalam (൦-൯)
];

export function normalizeIndicDigits(input: string): string {
  if (!input) return "";
  let out = "";
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    let mapped = false;
    for (const base of INDIC_DIGIT_BASES) {
      if (code >= base && code <= base + 9) {
        out += String(code - base);
        mapped = true;
        break;
      }
    }
    if (!mapped) out += input[i];
  }
  return out;
}

// Marathi-distinct Devanagari words/suffixes vs Hindi
const MARATHI_DEVANAGARI_RE =
  /(?:मी|आहे|केले|केला|केलं|झाले|झाला|माझे|माझ्या|किराण्यावर|किराणा|किती|खर्च\s*केले|पैसे\s*दिले|आज\s*मी|पगार|आले|मिळाले|कसे|तुम्ही|मला|आणि)/;

// Romanized / code-mixed Indian language markers
const ROMANIZED_MARKERS: { code: LanguageCode; re: RegExp }[] = [
  { code: "te", re: /\b(?:nenu|naaku|ee\s*roju|eroju|chesanu|chesa|kharchu|karchu|enta|roopayalu|rupayalu|jeetham|vachindi|ichanu|konna|dabbu|kiranam|pampandi)\b/i },
  { code: "hi", re: /\b(?:maine|mujhe|aaj|kitna|kitne|kharch|kiya|kiye|rupaye|rupya|paise|tankhwah|vetan|mila|mile|diya|diye|kirana|batao|bataiye|mera|meri|mere|hoon|hain)\b/i },
  { code: "ta", re: /\b(?:naan|enakku|indru|evlo|evvalavu|selavu|pannen|panninen|roobai|rubai|sambalam|vandhadhu|koduthen|maligai|sollunga)\b/i },
  { code: "kn", re: /\b(?:naanu|nanage|ivattu|eshtu|kharchu|madide|madidde|rupai|sambala|banditu|kotte|dinasi|heli)\b/i },
  { code: "ml", re: /\b(?:njan|enikku|innu|ethra|chelavu|cheythu|roopa|shambalam|kitti|koduthu|palacharakku|parayu)\b/i },
  { code: "bn", re: /\b(?:ami|amar|aajke|koto|khoroch|korechi|dilam|pelam|taka|beton|bajar|bolun)\b/i },
  { code: "mr", re: /\b(?:mi|mala|aaj|kiti|kharch|kela|kele|pagar|milala|dila|kirana|sanga)\b/i },
  { code: "gu", re: /\b(?:hu|mane|aaje|ketla|kharch|karya|karyu|rupiya|pagar|malyo|aapyu|kariyana|kaho)\b/i },
  { code: "pa", re: /\b(?:main|mainu|ajj|kinna|kinne|kharch|kita|kite|rupaye|tankhah|milya|ditta|kariyana|dasso)\b/i },
];

/**
 * Detect the language of a user message across all 10 supported Indian languages.
 * Checks native Unicode script ranges first (with Marathi vs Hindi disambiguation),
 * then romanized/code-mixed vocabulary, falling back to `fallback`.
 */
export function detectLanguage(text: string, fallback: LanguageCode = "en"): LanguageCode {
  const clean = (text || "").trim();
  if (!clean) return fallback;

  const counts: Partial<Record<LanguageCode, number>> = {};
  for (let i = 0; i < clean.length; i += 1) {
    const c = clean.charCodeAt(i);
    if (c >= 0x0c00 && c <= 0x0c7f) counts.te = (counts.te ?? 0) + 1;
    else if (c >= 0x0b80 && c <= 0x0bff) counts.ta = (counts.ta ?? 0) + 1;
    else if (c >= 0x0c80 && c <= 0x0cff) counts.kn = (counts.kn ?? 0) + 1;
    else if (c >= 0x0d00 && c <= 0x0d7f) counts.ml = (counts.ml ?? 0) + 1;
    else if (c >= 0x0980 && c <= 0x09ff) counts.bn = (counts.bn ?? 0) + 1;
    else if (c >= 0x0a80 && c <= 0x0aff) counts.gu = (counts.gu ?? 0) + 1;
    else if (c >= 0x0a00 && c <= 0x0a7f) counts.pa = (counts.pa ?? 0) + 1;
    else if (c >= 0x0900 && c <= 0x097f) counts.hi = (counts.hi ?? 0) + 1;
  }

  let bestScript: LanguageCode | null = null;
  let bestCount = 0;
  for (const [code, cnt] of Object.entries(counts) as [LanguageCode, number][]) {
    if (cnt > bestCount) {
      bestCount = cnt;
      bestScript = code;
    }
  }
  if (bestScript && bestCount >= 2) {
    if (bestScript === "hi" && MARATHI_DEVANAGARI_RE.test(clean)) return "mr";
    return bestScript;
  }
  if (bestScript === "hi" && MARATHI_DEVANAGARI_RE.test(clean)) return "mr";
  if (bestScript) return bestScript;

  // Code-mixed / romanized detection
  for (const m of ROMANIZED_MARKERS) {
    if (m.re.test(clean)) return m.code;
  }

  // If pure Latin text with meaningful length, default to English unless caller passed explicit preference
  if (/[a-zA-Z]{3,}/.test(clean)) return "en";
  return fallback;
}

/** Detect if a user explicitly asks the AI to reply in a specific supported language. */
export function detectRequestedResponseLanguage(text: string): LanguageCode | null {
  const clean = (text || "").toLowerCase();
  const patterns: { code: LanguageCode; re: RegExp }[] = [
    { code: "hi", re: /\b(?:reply|respond|answer|speak|translate|write|talk|explain)\s+(?:in|to)\s+hindi\b|हिन्दी\s+में\s+(?:बताओ|लिखो|बोलो|जवाब)/i },
    { code: "te", re: /\b(?:reply|respond|answer|speak|translate|write|talk|explain)\s+(?:in|to)\s+telugu\b|తెలుగులో\s+(?:చెప్పండి|రాయండి|జవాబు)/i },
    { code: "ta", re: /\b(?:reply|respond|answer|speak|translate|write|talk|explain)\s+(?:in|to)\s+tamil\b|தமிழில்\s+(?:சொல்லுங்கள்|பதில்)/i },
    { code: "kn", re: /\b(?:reply|respond|answer|speak|translate|write|talk|explain)\s+(?:in|to)\s+kannada\b|ಕನ್ನಡದಲ್ಲಿ\s+(?:ಹೇಳಿ|ಉತ್ತರಿಸಿ)/i },
    { code: "ml", re: /\b(?:reply|respond|answer|speak|translate|write|talk|explain)\s+(?:in|to)\s+malayalam\b|മലയാളത്തിൽ\s+(?:പറയൂ|മറുപടി)/i },
    { code: "bn", re: /\b(?:reply|respond|answer|speak|translate|write|talk|explain)\s+(?:in|to)\s+bengali\b|বাংলায়\s+(?:বলুন|উত্তর)/i },
    { code: "mr", re: /\b(?:reply|respond|answer|speak|translate|write|talk|explain)\s+(?:in|to)\s+marathi\b|मराठीत\s+(?:सांगा|उत्तर)/i },
    { code: "gu", re: /\b(?:reply|respond|answer|speak|translate|write|talk|explain)\s+(?:in|to)\s+gujarati\b|ગુજરાતીમાં\s+(?:કહો|જવાબ)/i },
    { code: "pa", re: /\b(?:reply|respond|answer|speak|translate|write|talk|explain)\s+(?:in|to)\s+punjabi\b|ਪੰਜਾਬੀ\s+ਵਿੱਚ\s+(?:ਦੱਸੋ|ਜਵਾਬ)/i },
    { code: "en", re: /\b(?:reply|respond|answer|speak|translate|write|talk|explain)\s+(?:in|to)\s+english\b/i },
  ];
  for (const p of patterns) {
    if (p.re.test(clean)) return p.code;
  }
  return null;
}
