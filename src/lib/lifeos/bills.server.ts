/**
 * Persistent AI Bill Understanding, Duplicate Detection, Merchant Memory &
 * Money Synchronization Service (server-only).
 */
import { getSql } from "@/lib/db";
import {
  BILL_CATEGORIES,
  detectDuplicateBill,
  detectRecurringBillPattern,
  normalizeMerchantKey,
  parseExtractedBillJson,
} from "@/lib/lifeos/bills";
import {
  createBill,
  createReminder,
  createTransaction,
  ensureProfile,
  loadWorkspace,
  markBillPaid,
} from "@/lib/lifeos/data.server";
import { logFinanceAudit } from "@/lib/lifeos/finance.server";
import { clip, shiftDay, todayKey, toMinor } from "@/lib/lifeos/logic";
import { hasSarvamKey, sarvamChat, sarvamDecide, sarvamExtractDocument, sarvamParseDocument, sarvamVisionExtractBill } from "@/lib/lifeos/sarvam.server";
import type { BillProposal, Result } from "@/lib/lifeos/types";

type Row = Record<string, unknown>;

function str(v: unknown): string {
  return v == null ? "" : String(v);
}
function num(v: unknown): number {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
}
function dateText(v: unknown): string | null {
  if (v == null || v === "") return null;
  if (typeof v === "string") return v.slice(0, 10);
  if (v instanceof Date) {
    return `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, "0")}-${String(v.getDate()).padStart(2, "0")}`;
  }
  return String(v).slice(0, 10);
}

const COMPLETE_BILL_SCHEMA = JSON.stringify({
  type: "object",
  properties: {
    merchant: { type: "string" },
    bill_title: { type: "string" },
    invoice_number: { type: "string" },
    subtotal: { type: "number" },
    tax: { type: "number" },
    amount_due: { type: "number" },
    amount_paid: { type: "number" },
    total_amount: { type: "number" },
    currency: { type: "string" },
    invoice_date: { type: "string" },
    due_date: { type: "string" },
    payment_date: { type: "string" },
    payment_status: { type: "string" },
    suggested_category: { type: "string" },
    description: { type: "string" },
    recurrence: { type: "string" },
    line_items: { type: "array", items: { type: "object" } },
  },
});

export async function analyzeUploadedBill(
  userId: string,
  att: { name: string; mimeType: string; data: string },
  textHint = "",
): Promise<{ ok: true; proposal: BillProposal } | { ok: false; error: string }> {
  const sql = await ensureProfile(userId);
  const ws = await loadWorkspace(userId);
  const defaultCurrency = ws.financeConfig.currency || ws.profile.currency || "INR";

  // 1. Save private document reference first (deleting document later never deletes confirmed financial records).
  const bytes = Buffer.from(att.data, "base64");
  const dataUrl = `data:${att.mimeType};base64,${att.data}`;
  const docRows = await sql<{ id: number }>`
    insert into documents (user_id, filename, mime, size_bytes, text_content, data_url, tags, category, source, ocr_status)
    values (${userId}, ${clip(att.name, 140)}, ${att.mimeType}, ${bytes.length}, '', ${dataUrl.slice(0, 2_000_000)}, 'bill,ai', 'Bills', 'assistant', ${hasSarvamKey() ? "pending" : "none"})
    returning id
  `;
  const documentId = docRows[0]?.id ?? null;

  // 2. Load merchant category preferences & past extractions for duplicate/recurring checks.
  const [prefRows, pastRows] = await Promise.all([
    sql<Row>`select merchant_key, category from merchant_categories where user_id = ${userId}`,
    sql<Row>`select id, provider, invoice_number, total_payable_minor, invoice_date::text as inv_d, due_date::text as due_d, status from bill_extractions where user_id = ${userId} order by id desc limit 100`,
  ]);
  const merchantPrefs: Record<string, string> = {};
  for (const p of prefRows) merchantPrefs[str(p.merchant_key)] = str(p.category);

  // 3. Extract structured bill fields using fast native Vision (`glm5.3-flash`) for images,
  // and Document AI (`sarvam-vision-v1`) + 105B JSON fallback for PDFs / multi-page documents.
  let rawExtracted = "{}";
  if (hasSarvamKey()) {
    let okExtracted = false;
    if (att.mimeType.startsWith("image/")) {
      const vis = await sarvamVisionExtractBill(att.data, att.mimeType, userId);
      if (vis.ok) {
        rawExtracted = vis.extracted;
        okExtracted = true;
      }
    }
    if (!okExtracted) {
      const ext = await sarvamExtractDocument(new Uint8Array(bytes), att.name, att.mimeType, COMPLETE_BILL_SCHEMA, userId);
      if (ext.ok) {
        rawExtracted = ext.extracted;
        okExtracted = true;
      }
    }
    if (!okExtracted) {
      const parsedDoc = await sarvamParseDocument(new Uint8Array(bytes), att.name, att.mimeType, userId);
      if (parsedDoc.ok && parsedDoc.text.trim()) {
        const llmParse = await sarvamChat({
          userId,
          jsonMode: true,
          model: "sarvam-105b-conversations",
          maxTokens: 900,
          messages: [
            {
              role: "system",
              content: "Extract bill JSON only (merchant, invoice_number, subtotal, tax, discount, grand_total, amount_due, amount_paid, currency, invoice_date, due_date, payment_method, payment_status, suggested_category, line_items). Never invent missing values.",
            },
            { role: "user", content: parsedDoc.text.slice(0, 8000) },
          ],
        });
        if (llmParse.ok) {
          const jm = llmParse.content.match(/\{[\s\S]*\}/);
          if (jm) {
            rawExtracted = jm[0];
            okExtracted = true;
          }
        }
      }
    }
    if (documentId) {
      await sql`
        update documents set ocr_status = ${okExtracted ? "done" : "error"}, extracted_json = ${okExtracted ? rawExtracted.slice(0, 20_000) : ""}
        where id = ${documentId} and user_id = ${userId}
      `;
    }
  }

  // 4. Deterministic parsing, fallback categorization & optional Prism refinement
  const parsed = parseExtractedBillJson(rawExtracted, defaultCurrency, merchantPrefs, `${att.name} ${textHint}`);

  if (parsed.category === "Other" && hasSarvamKey() && (parsed.provider || parsed.billTitle || textHint)) {
    const prism = await sarvamDecide(
      `Bill/Receipt: ${parsed.provider} | ${parsed.billTitle} | ${textHint}`,
      {
        category: {
          type: "choice",
          instructions: "Choose the single best personal expense category for this bill or receipt.",
          options: [...BILL_CATEGORIES],
        },
        paid: {
          type: "choice",
          instructions: "Based on the document details, is this an unpaid bill due later or an already paid receipt?",
          options: ["unpaid", "paid", "unknown"],
        },
      },
      userId,
    );
    if (prism.ok) {
      const catVal = prism.answers.category?.value;
      if (typeof catVal === "string" && (BILL_CATEGORIES as readonly string[]).includes(catVal)) {
        parsed.category = catVal as typeof parsed.category;
      }
      if (parsed.paymentStatus === "unknown") {
        const payVal = prism.answers.paid?.value;
        if (payVal === "unpaid" || payVal === "paid") parsed.paymentStatus = payVal;
      }
    }
  }

  // 5. Duplicate & recurring bill pattern checks (pure deterministic logic)
  const dup = detectDuplicateBill(
    parsed,
    ws.bills,
    ws.transactions,
    pastRows.map((r) => ({
      id: num(r.id),
      provider: str(r.provider),
      invoiceNumber: str(r.invoice_number),
      totalPayableMinor: r.total_payable_minor == null ? null : num(r.total_payable_minor),
      status: str(r.status),
    })),
  );

  const recurring = detectRecurringBillPattern(
    parsed,
    pastRows.map((r) => ({
      provider: str(r.provider),
      invoiceDate: dateText(r.inv_d),
      dueDate: dateText(r.due_d),
      totalPayableMinor: r.total_payable_minor == null ? null : num(r.total_payable_minor),
    })),
  );

  // 6. Persist structured extraction record
  const inserted = await sql<{ id: number }>`
    insert into bill_extractions (
      user_id, document_id, provider, bill_title, invoice_number,
      subtotal_minor, tax_minor, total_payable_minor, currency,
      invoice_date, due_date, payment_date, payment_status, category,
      description, recurrence_hint, line_items_json, confidence, status,
      duplicate_warning, recurring_suggestion, raw_extracted_json
    )
    values (
      ${userId}, ${documentId}, ${parsed.provider}, ${parsed.billTitle}, ${parsed.invoiceNumber},
      ${parsed.subtotalMinor}, ${parsed.taxMinor}, ${parsed.totalPayableMinor}, ${parsed.currency},
      ${parsed.invoiceDate}, ${parsed.dueDate}, ${parsed.paymentDate}, ${parsed.paymentStatus}, ${parsed.category},
      ${parsed.description}, ${parsed.recurrenceHint}, ${JSON.stringify(parsed.lineItems)}, ${parsed.confidence}, 'proposed',
      ${dup.reason}, ${recurring?.message ?? ""}, ${rawExtracted.slice(0, 20_000)}
    )
    returning id
  `;

  const proposal: BillProposal = {
    extractionId: inserted[0].id,
    documentId,
    provider: parsed.provider,
    billTitle: parsed.billTitle,
    invoiceNumber: parsed.invoiceNumber,
    subtotalMinor: parsed.subtotalMinor,
    taxMinor: parsed.taxMinor,
    totalPayableMinor: parsed.totalPayableMinor,
    currency: parsed.currency,
    invoiceDate: parsed.invoiceDate,
    dueDate: parsed.dueDate,
    paymentDate: parsed.paymentDate,
    paymentStatus: parsed.paymentStatus,
    category: parsed.category,
    description: parsed.description,
    recurrenceHint: parsed.recurrenceHint,
    lineItems: parsed.lineItems,
    confidence: parsed.confidence,
    needsAmountConfirmation: parsed.needsAmountConfirmation,
    duplicateWarning: dup.reason,
    recurringSuggestion: recurring?.message ?? "",
    status: "proposed",
    linkedBillId: null,
    linkedTransactionId: null,
  };

  return { ok: true, proposal };
}

export async function confirmBillProposal(
  userId: string,
  input: {
    extractionId: number;
    action: "save_bill" | "save_expense" | "dismiss";
    amount?: string;
    provider?: string;
    category?: string;
    dueDate?: string;
    invoiceDate?: string;
    cadence?: string;
    createReminderDays?: number | null;
    allowDuplicate?: boolean;
  },
): Promise<Result<{ status: string; linkedBillId?: number; linkedTransactionId?: number }>> {
  const sql = await ensureProfile(userId);
  const rows = await sql<Row>`select * from bill_extractions where id = ${input.extractionId} and user_id = ${userId}`;
  const ex = rows[0];
  if (!ex) return { ok: false, error: "Bill record not found." };

  if (input.action === "dismiss") {
    await sql`update bill_extractions set status = 'dismissed', updated_at = now() where id = ${input.extractionId} and user_id = ${userId}`;
    return { ok: true, status: "dismissed" };
  }

  const currency = str(ex.currency) || "INR";
  const amountMinor = input.amount !== undefined
    ? toMinor(input.amount, currency)
    : (ex.total_payable_minor == null ? null : num(ex.total_payable_minor));
  if (!amountMinor || amountMinor <= 0) {
    return { ok: false, error: "Please enter a valid positive bill amount before saving." };
  }

  if (str(ex.duplicate_warning) && !input.allowDuplicate) {
    return { ok: false, error: "This looks like a duplicate bill. Check 'Save anyway' if it is a separate transaction." };
  }

  const provider = clip(input.provider, 120) || str(ex.provider) || str(ex.bill_title) || "Bill";
  const category = clip(input.category, 40) || str(ex.category) || "Other";
  const majorStr = currency === "JPY" ? String(amountMinor) : (amountMinor / 100).toFixed(2);
  const today = todayKey("UTC");

  // Remember user-approved merchant → category preference for future bills
  const mKey = normalizeMerchantKey(provider);
  if (mKey && category) {
    await sql`
      insert into merchant_categories (user_id, merchant_key, merchant_name, category, updated_at)
      values (${userId}, ${mKey}, ${provider}, ${category}, now())
      on conflict (user_id, merchant_key) do update set category = excluded.category, updated_at = now()
    `;
  }

  if (input.action === "save_bill") {
    if (ex.linked_bill_id != null) {
      return { ok: true, status: "saved_bill", linkedBillId: num(ex.linked_bill_id) };
    }
    const due = input.dueDate || dateText(ex.due_date) || shiftDay(today, 7);
    const cadence = input.cadence === "weekly" || input.cadence === "yearly" ? input.cadence : (str(ex.recurrence_hint) === "yearly" ? "yearly" : str(ex.recurrence_hint) === "weekly" ? "weekly" : "monthly");
    const billRes = await createBill(userId, {
      name: provider,
      amount: majorStr,
      currency,
      cadence,
      nextDue: due,
      category,
      reminderDays: input.createReminderDays ?? 3,
      source: "ai_bill",
    });
    if (!billRes.ok) return billRes;

    await sql`
      update bill_extractions
      set status = 'saved_bill', linked_bill_id = ${billRes.id}, provider = ${provider},
          category = ${category}, total_payable_minor = ${amountMinor}, due_date = ${due}, updated_at = now()
      where id = ${input.extractionId} and user_id = ${userId}
    `;
    await logFinanceAudit(sql, userId, "bill_saved_from_ai", "bill", billRes.id, `${provider} (${due})`, amountMinor, currency);

    // Optional bill due-date reminder
    if (input.createReminderDays !== null && input.createReminderDays !== undefined && input.createReminderDays >= 0) {
      const remDay = shiftDay(due, -Math.min(30, Math.round(input.createReminderDays)));
      await createReminder(userId, {
        title: `Pay ${provider} (${currency} ${majorStr}) due ${due}`,
        remindAt: `${remDay}T09:00:00Z`,
        source: "ai",
      });
    }

    return { ok: true, status: "saved_bill", linkedBillId: billRes.id };
  }

  // save_expense (already paid receipt)
  if (ex.linked_transaction_id != null) {
    return { ok: true, status: "saved_expense", linkedTransactionId: num(ex.linked_transaction_id) };
  }
  const txDate = input.invoiceDate || dateText(ex.payment_date) || dateText(ex.invoice_date) || today;
  const txRes = await createTransaction(userId, {
    kind: "expense",
    amount: majorStr,
    currency,
    category,
    merchant: provider,
    note: provider,
    occurredOn: txDate,
    account: "main",
    source: "ai_bill",
    reference: str(ex.invoice_number) ? `inv:${str(ex.invoice_number).slice(0, 32)}` : "bill_receipt",
    idempotencyKey: input.allowDuplicate ? null : `bill_ext:${input.extractionId}`,
  });
  if (!txRes.ok) return txRes;

  await sql`
    update bill_extractions
    set status = 'saved_expense', linked_transaction_id = ${txRes.id}, provider = ${provider},
        category = ${category}, total_payable_minor = ${amountMinor}, invoice_date = ${txDate}, updated_at = now()
    where id = ${input.extractionId} and user_id = ${userId}
  `;
  await logFinanceAudit(sql, userId, "expense_saved_from_ai", "transaction", txRes.id, provider, amountMinor, currency);

  return { ok: true, status: "saved_expense", linkedTransactionId: txRes.id };
}

export async function markExtractedBillPaid(userId: string, extractionId: number): Promise<Result> {
  const sql = await ensureProfile(userId);
  const rows = await sql<Row>`select linked_bill_id from bill_extractions where id = ${extractionId} and user_id = ${userId}`;
  const billId = rows[0]?.linked_bill_id == null ? null : num(rows[0].linked_bill_id);
  if (!billId) return { ok: false, error: "No linked unpaid bill found." };
  const res = await markBillPaid(userId, billId);
  if (!res.ok) return res;
  await sql`update bill_extractions set payment_status = 'paid', status = 'saved_expense', updated_at = now() where id = ${extractionId} and user_id = ${userId}`;
  return { ok: true };
}
