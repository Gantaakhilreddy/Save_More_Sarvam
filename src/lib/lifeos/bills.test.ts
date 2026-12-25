import assert from "node:assert/strict";
import test from "node:test";
import {
  BILL_CATEGORIES,
  detectDuplicateBill,
  detectRecurringBillPattern,
  inferBillCategory,
  parseExtractedBillJson,
} from "./bills.ts";

test("infers exact expense categories and respects remembered merchant preferences", () => {
  assert.equal(inferBillCategory("BESCOM", "Electricity consumption kWh"), "Electricity");
  assert.equal(inferBillCategory("ACT Fibernet", "Monthly broadband"), "Internet");
  assert.equal(inferBillCategory("DMart", "Supermarket receipt"), "Groceries");
  assert.equal(inferBillCategory("Indian Oil", "Petrol fill"), "Fuel");
  assert.equal(inferBillCategory("Custom Vendor", "Invoice", { "custom vendor": "Subscriptions" }), "Subscriptions");
  assert.ok(BILL_CATEGORIES.includes("Electricity"));
  assert.ok(BILL_CATEGORIES.includes("Subscriptions"));
});

test("parses structured unpaid electricity bill without inventing missing values", () => {
  const parsed = parseExtractedBillJson(
    JSON.stringify({
      merchant: "BESCOM Electricity",
      invoice_number: "EL-2026-12",
      subtotal: 1650,
      tax: 200,
      amount_due: 1850,
      currency: "INR",
      invoice_date: "10/12/2026",
      due_date: "2026-12-28",
      payment_status: "pending",
    }),
    "INR",
  );
  assert.equal(parsed.provider, "BESCOM Electricity");
  assert.equal(parsed.totalPayableMinor, 185_000);
  assert.equal(parsed.subtotalMinor, 165_000);
  assert.equal(parsed.taxMinor, 20_000);
  assert.equal(parsed.invoiceDate, "2026-12-10");
  assert.equal(parsed.dueDate, "2026-12-28");
  assert.equal(parsed.paymentStatus, "unpaid");
  assert.equal(parsed.category, "Electricity");
  assert.equal(parsed.needsAmountConfirmation, false);
});

test("flags missing or unclear amounts for explicit user confirmation", () => {
  const parsed = parseExtractedBillJson(JSON.stringify({ merchant: "Unknown Shop" }), "INR");
  assert.equal(parsed.totalPayableMinor, null);
  assert.equal(parsed.needsAmountConfirmation, true);
  assert.equal(parsed.confidence, "low");
});

test("detects duplicate bills, duplicate paid receipts, and duplicate invoice numbers", () => {
  const dupInv = detectDuplicateBill(
    { provider: "BESCOM", invoiceNumber: "EL-99", totalPayableMinor: 185_000, invoiceDate: "2026-12-10", dueDate: "2026-12-28" },
    [],
    [],
    [{ id: 1, provider: "BESCOM", invoiceNumber: "EL-99", totalPayableMinor: 185_000, status: "saved_bill" }],
  );
  assert.equal(dupInv.isDuplicate, true);

  const dupBill = detectDuplicateBill(
    { provider: "BESCOM", invoiceNumber: "", totalPayableMinor: 185_000, invoiceDate: "2026-12-10", dueDate: "2026-12-28" },
    [{ id: 5, name: "BESCOM Electricity", amountMinor: 185_000, nextDue: "2026-12-28", active: true }],
    [],
    [],
  );
  assert.equal(dupBill.isDuplicate, true);
  assert.equal(dupBill.matchedType, "bill");

  const dupTx = detectDuplicateBill(
    { provider: "DMart", invoiceNumber: "", totalPayableMinor: 245_000, invoiceDate: "2026-12-15", dueDate: null },
    [],
    [{ id: 9, kind: "expense", amountMinor: 245_000, note: "DMart Groceries", merchant: "DMart", occurredOn: "2026-12-15" }],
    [],
  );
  assert.equal(dupTx.isDuplicate, true);
  assert.equal(dupTx.matchedType, "transaction");
});

test("detects recurring bill pattern from previous uploaded bills", () => {
  const rec = detectRecurringBillPattern(
    { provider: "BESCOM", totalPayableMinor: 185_000, dueDate: "2026-12-28", invoiceDate: "2026-12-10", category: "Electricity" },
    [{ provider: "BESCOM", invoiceDate: "2026-11-10", dueDate: "2026-11-28", totalPayableMinor: 172_000 }],
  );
  assert.ok(rec?.isRecurring);
  assert.equal(rec?.cadence, "monthly");
  assert.equal(rec?.suggestedDueDay, 28);
});
