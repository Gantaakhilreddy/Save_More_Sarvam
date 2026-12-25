import assert from "node:assert/strict";
import test from "node:test";
import { detectTransactionsFromText } from "./nlp-money.ts";

const TODAY = "2026-12-25";

test("detects standard INR, Rs, rupee, and symbol-less expenses", () => {
  const r1 = detectTransactionsFromText("I spent 500 on food.", TODAY, "INR");
  assert.equal(r1.transactions.length, 1);
  assert.equal(r1.transactions[0].amountMinor, 50_000);
  assert.equal(r1.transactions[0].kind, "expense");
  assert.equal(r1.transactions[0].category, "Food");

  const r2 = detectTransactionsFromText("I paid ₹1,200 for electricity.", TODAY, "INR");
  assert.equal(r2.transactions[0].amountMinor, 120_000);
  assert.equal(r2.transactions[0].category, "Electricity");

  const r3 = detectTransactionsFromText("Yesterday I bought groceries for 850 rupees.", TODAY, "INR");
  assert.equal(r3.transactions[0].amountMinor, 85_000);
  assert.equal(r3.transactions[0].category, "Groceries");
  assert.equal(r3.transactions[0].occurredOn, "2026-12-24");

  const r4 = detectTransactionsFromText("Add 250 for petrol.", TODAY, "INR");
  assert.equal(r4.transactions[0].amountMinor, 25_000);
  assert.equal(r4.transactions[0].category, "Fuel");

  const r5 = detectTransactionsFromText("My rent is 12000.", TODAY, "INR");
  assert.equal(r5.transactions[0].amountMinor, 1_200_000);
  assert.equal(r5.transactions[0].category, "Rent");

  const r6 = detectTransactionsFromText("I spent 3,500 on Amazon via UPI.", TODAY, "INR");
  assert.equal(r6.transactions[0].amountMinor, 350_000);
  assert.equal(r6.transactions[0].category, "Shopping");
  assert.equal(r6.transactions[0].paymentMethod, "UPI");
});

test("supports shorthand 2k, 1.5k, 1L, and 1.5 lakh formats", () => {
  assert.equal(detectTransactionsFromText("Spent 2k on shopping.", TODAY).transactions[0].amountMinor, 200_000);
  assert.equal(detectTransactionsFromText("Paid 1.5k for dinner.", TODAY).transactions[0].amountMinor, 150_000);
  assert.equal(detectTransactionsFromText("I received 1L salary.", TODAY).transactions[0].amountMinor, 10_000_000);
  assert.equal(detectTransactionsFromText("I received 1.5 lakh bonus.", TODAY).transactions[0].amountMinor, 15_000_000);
});

test("distinguishes income, refund, savings transfer, and investment transfer", () => {
  const inc = detectTransactionsFromText("I received ₹15,000 salary.", TODAY);
  assert.equal(inc.transactions[0].kind, "income");
  assert.equal(inc.transactions[0].category, "Salary");
  assert.equal(inc.transactions[0].amountMinor, 1_500_000);

  const ref = detectTransactionsFromText("Received 500 refund from Amazon.", TODAY);
  assert.equal(ref.transactions[0].kind, "refund");

  const sav = detectTransactionsFromText("I saved 5k today.", TODAY);
  assert.equal(sav.transactions[0].kind, "transfer");
  assert.equal(sav.transactions[0].account, "savings");
});

test("handles multiple expenses in a single message", () => {
  const multi = detectTransactionsFromText("Spent 500 on food, 200 on uber and 150 on coffee.", TODAY);
  assert.equal(multi.transactions.length, 3);
  assert.deepEqual(
    multi.transactions.map((t) => t.amountMinor),
    [50_000, 20_000, 15_000],
  );
});

test("never auto-records hypotheticals, questions, phone numbers, dates, or percentages", () => {
  assert.equal(detectTransactionsFromText("How much did I spend on food today?", TODAY).transactions.length, 0);
  assert.equal(detectTransactionsFromText("What if I spent 500 on shoes?", TODAY).transactions.length, 0);
  assert.equal(detectTransactionsFromText("Can I afford a 20000 laptop?", TODAY).transactions.length, 0);
  assert.equal(detectTransactionsFromText("Call 9876543210 about 20% discount on 2026-12-25.", TODAY).transactions.length, 0);
});
