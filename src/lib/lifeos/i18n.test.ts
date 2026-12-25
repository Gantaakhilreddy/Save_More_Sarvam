import assert from "node:assert/strict";
import test from "node:test";
import {
  detectLanguage,
  detectRequestedResponseLanguage,
  normalizeIndicDigits,
  SUPPORTED_LANGUAGE_CODES,
  SUPPORTED_LANGUAGES,
  toSarvamLanguageCode,
} from "./i18n.ts";
import { detectTransactionsFromText } from "./nlp-money.ts";
import { DICTIONARIES, translateCategory, translateKey } from "./translations/index.ts";
import { en } from "./translations/en.ts";

test("all 10 Indian languages are configured with native labels and BCP-47 codes", () => {
  assert.deepEqual(
    [...SUPPORTED_LANGUAGE_CODES],
    ["en", "hi", "te", "ta", "kn", "ml", "bn", "mr", "gu", "pa"],
  );
  assert.equal(SUPPORTED_LANGUAGES.length, 10);
  assert.equal(toSarvamLanguageCode("te"), "te-IN");
  assert.equal(toSarvamLanguageCode("pa"), "pa-IN");
  assert.equal(toSarvamLanguageCode("bn"), "bn-IN");
});

test("all 10 translation dictionaries have 100% key parity with zero empty strings", () => {
  const enKeys = Object.keys(en);
  for (const code of SUPPORTED_LANGUAGE_CODES) {
    const dict = DICTIONARIES[code];
    assert.ok(dict, `Missing dictionary for ${code}`);
    for (const key of enKeys) {
      const val = dict[key as keyof typeof en];
      assert.equal(typeof val, "string", `Missing key "${key}" in ${code}`);
      assert.ok(val.trim().length > 0, `Empty translation for "${key}" in ${code}`);
    }
  }
  assert.equal(translateKey("hi", "money.budgetAlert", { category: "किराना", pct: 80 }), "आपने अपने किराना बजट का 80% खर्च कर लिया है।");
  assert.equal(translateKey("te", "money.budgetAlert", { category: "కిరాణా", pct: 80 }), "మీరు మీ కిరాణా బడ్జెట్‌లో 80% ఖర్చు చేశారు.");
  assert.equal(translateCategory("ta", "Groceries"), "மளிகைப் பொருட்கள்");
});

test("normalizeIndicDigits converts all 8 Indic numeral scripts to ASCII", () => {
  assert.equal(normalizeIndicDigits("५००"), "500"); // Devanagari (hi/mr)
  assert.equal(normalizeIndicDigits("౫౦౦"), "500"); // Telugu
  assert.equal(normalizeIndicDigits("௫௦௦"), "500"); // Tamil
  assert.equal(normalizeIndicDigits("೫೦೦"), "500"); // Kannada
  assert.equal(normalizeIndicDigits("൦൫൦"), "050"); // Malayalam
  assert.equal(normalizeIndicDigits("৫০০"), "500"); // Bengali
  assert.equal(normalizeIndicDigits("૫૦૦"), "500"); // Gujarati
  assert.equal(normalizeIndicDigits("੫੦੦"), "500"); // Punjabi (Gurmukhi)
  assert.equal(normalizeIndicDigits("₹౭౦౦"), "₹700");
});

test("detectLanguage identifies all 10 native scripts, Marathi vs Hindi, and code-mixed input", () => {
  assert.equal(detectLanguage("I spent 500 on groceries."), "en");
  assert.equal(detectLanguage("मैंने किराने पर 500 रुपये खर्च किए।"), "hi");
  assert.equal(detectLanguage("నేను కిరాణా సరుకుల కోసం 500 రూపాయలు ఖర్చు చేశాను."), "te");
  assert.equal(detectLanguage("நான் மளிகைப் பொருட்களுக்கு 500 ரூபாய் செலவு செய்தேன்."), "ta");
  assert.equal(detectLanguage("ನಾನು ದಿನಸಿ ಸಾಮಾನುಗಳಿಗೆ 500 ರೂಪಾಯಿ ಖರ್ಚು ಮಾಡಿದ್ದೇನೆ."), "kn");
  assert.equal(detectLanguage("ഞാൻ പലചരക്ക് സാധനങ്ങൾക്കായി 500 രൂപ ചെലവഴിച്ചു."), "ml");
  assert.equal(detectLanguage("আমি বাজারের জন্য ৫০০ টাকা খরচ করেছি।"), "bn");
  assert.equal(detectLanguage("मी किराण्यावर ५०० रुपये खर्च केले."), "mr");
  assert.equal(detectLanguage("મેં કરિયાણા માટે ૫૦૦ રૂપિયા ખર્ચ્યા."), "gu");
  assert.equal(detectLanguage("ਮੈਂ ਕਰਿਆਨੇ ਲਈ 500 ਰੁਪਏ ਖਰਚ ਕੀਤੇ।"), "pa");
  assert.equal(detectLanguage("Nenu 500 groceries ki spend chesanu."), "te");
  assert.equal(detectLanguage("Aaj 2000 shopping pe kharch kiya."), "hi");
  assert.equal(detectRequestedResponseLanguage("Please reply in Tamil"), "ta");
  assert.equal(detectRequestedResponseLanguage("తెలుగులో చెప్పండి"), "te");
});

test("detectTransactionsFromText extracts ₹500 Groceries across ALL 10 languages and code-mixed phrases", () => {
  const cases: { lang: string; text: string; expectedMinor: number; expectedCat: string }[] = [
    { lang: "en", text: "I spent 500 on groceries.", expectedMinor: 50000, expectedCat: "Groceries" },
    { lang: "hi", text: "मैंने किराने पर 500 रुपये खर्च किए।", expectedMinor: 50000, expectedCat: "Groceries" },
    { lang: "te", text: "నేను కిరాణా సరుకుల కోసం 500 రూపాయలు ఖర్చు చేశాను.", expectedMinor: 50000, expectedCat: "Groceries" },
    { lang: "ta", text: "நான் மளிகைப் பொருட்களுக்கு 500 ரூபாய் செலவு செய்தேன்.", expectedMinor: 50000, expectedCat: "Groceries" },
    { lang: "kn", text: "ನಾನು ದಿನಸಿ ಸಾಮಾನುಗಳಿಗೆ 500 ರೂಪಾಯಿ ಖರ್ಚು ಮಾಡಿದ್ದೇನೆ.", expectedMinor: 50000, expectedCat: "Groceries" },
    { lang: "ml", text: "ഞാൻ പലചരക്ക് സാധനങ്ങൾക്കായി 500 രൂപ ചെലവഴിച്ചു.", expectedMinor: 50000, expectedCat: "Groceries" },
    { lang: "bn", text: "আমি বাজারের জন্য ৫০০ টাকা খরচ করেছি।", expectedMinor: 50000, expectedCat: "Groceries" },
    { lang: "mr", text: "मी किराण्यावर ५०० रुपये खर्च केले.", expectedMinor: 50000, expectedCat: "Groceries" },
    { lang: "gu", text: "મેં કરિયાણા માટે ૫૦૦ રૂપિયા ખર્ચ્યા.", expectedMinor: 50000, expectedCat: "Groceries" },
    { lang: "pa", text: "ਮੈਂ ਕਰਿਆਨੇ ਲਈ 500 ਰੁਪਏ ਖਰਚ ਕੀਤੇ।", expectedMinor: 50000, expectedCat: "Groceries" },
    { lang: "te-mix", text: "Nenu 500 groceries ki spend chesanu.", expectedMinor: 50000, expectedCat: "Groceries" },
    { lang: "hi-mix", text: "Aaj 2000 shopping pe kharch kiya.", expectedMinor: 200000, expectedCat: "Shopping" },
    { lang: "food-mix", text: "Food ki 350 rupees spend chesa.", expectedMinor: 35000, expectedCat: "Food" },
    { lang: "te-num", text: "నేను కిరాణా సరుకుల కోసం ౫౦౦ రూపాయలు ఖర్చు చేశాను.", expectedMinor: 50000, expectedCat: "Groceries" },
  ];

  for (const c of cases) {
    const res = detectTransactionsFromText(c.text, "2026-12-25", "INR");
    assert.equal(res.transactions.length, 1, `Expected 1 txn for ${c.lang}: "${c.text}"`);
    assert.equal(res.transactions[0].kind, "expense", `Expected expense for ${c.lang}`);
    assert.equal(res.transactions[0].amountMinor, c.expectedMinor, `Amount mismatch for ${c.lang}`);
    assert.equal(res.transactions[0].currency, "INR", `Currency mismatch for ${c.lang}`);
    assert.equal(res.transactions[0].category, c.expectedCat, `Category mismatch for ${c.lang}`);
  }

  // Regional questions MUST NEVER auto-record transactions
  assert.equal(detectTransactionsFromText("నేను ఈరోజు ఎంత ఖర్చు చేశాను?", "2026-12-25", "INR").transactions.length, 0);
  assert.equal(detectTransactionsFromText("आज मैंने कितना खर्च किया?", "2026-12-25", "INR").transactions.length, 0);
  assert.equal(detectTransactionsFromText("இன்று நான் எவ்வளவு செலவு செய்தேன்?", "2026-12-25", "INR").transactions.length, 0);
});
