/**
 * Browser-side PDF & Excel (.xlsx) financial report exporters for LifeOS Money.
 * Dynamically imports jspdf / jspdf-autotable / xlsx so initial page load stays fast.
 * Uses strictly real persisted workspace data — zero mock values.
 */
import type { FinancialSummary } from "@/lib/lifeos/finance";
import type { Bill, SavingsGoal, Txn } from "@/lib/lifeos/types";

export type MoneyExportPayload = {
  month: string;
  currency: string;
  ownerName?: string;
  balances: {
    mainMinor: number;
    savingsMinor: number;
    investmentsMinor: number;
  };
  summary: FinancialSummary;
  transactions: readonly Txn[];
  bills: readonly { bill: Bill; status: string }[];
  goals: readonly SavingsGoal[];
};

function minorToMajor(minor: number, currency: string): number {
  return currency === "JPY" ? Math.round(minor) : Math.round((minor / 100) * 100) / 100;
}

/** PDF-safe formatting (standard Helvetica does not render ₹ glyph reliably). */
function fmtPdf(minor: number, currency: string): string {
  const val = minorToMajor(minor, currency);
  const formatted = val.toLocaleString("en-IN", {
    minimumFractionDigits: currency === "JPY" ? 0 : 2,
    maximumFractionDigits: currency === "JPY" ? 0 : 2,
  });
  return `${currency} ${formatted}`;
}

export async function downloadMoneyPdf(payload: MoneyExportPayload): Promise<void> {
  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
  ]);

  const doc = new jsPDF({ orientation: "portrait", unit: "pt", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const cur = payload.currency || "INR";

  // Branded Header Banner
  doc.setFillColor(89, 110, 255);
  doc.rect(0, 0, pageWidth, 82, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(22);
  doc.text("LifeOS — Save More Money", 40, 38);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  const subtitle = `Monthly Financial Statement · ${payload.month}${payload.ownerName ? ` · ${payload.ownerName}` : ""}`;
  doc.text(subtitle, 40, 58);

  let y = 104;
  doc.setTextColor(23, 28, 43);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text("Accounts & Monthly Summary", 40, y);

  autoTable(doc, {
    startY: y + 8,
    theme: "grid",
    headStyles: { fillColor: [62, 228, 117], textColor: [13, 45, 21], fontStyle: "bold" },
    styles: { fontSize: 9.5, cellPadding: 6 },
    head: [["Metric", "Amount"]],
    body: [
      ["Main Available Balance", fmtPdf(payload.balances.mainMinor, cur)],
      ["Savings Account Balance", fmtPdf(payload.balances.savingsMinor, cur)],
      ["Investments Allocation Ledger", fmtPdf(payload.balances.investmentsMinor, cur)],
      ["Recorded Income (" + payload.month + ")", fmtPdf(payload.summary.incomeMinor, cur)],
      ["Recorded Expenses (net)", fmtPdf(payload.summary.expenseMinor, cur)],
      ["Safe-to-Spend Estimate", fmtPdf(payload.summary.safeToSpendMinor, cur)],
      ["Upcoming Bills Reserve", fmtPdf(payload.summary.upcomingBillsMinor, cur)],
      ["Emergency Reserve", fmtPdf(payload.summary.emergencyReserveMinor, cur)],
      [
        "Monthly Savings Rate",
        payload.summary.savingsRatePct === null ? "N/A" : `${payload.summary.savingsRatePct}%`,
      ],
    ],
  });

  const lastY = () => (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 40;

  // Category Budgets & Spending
  if (payload.summary.categories.length > 0) {
    y = lastY() + 24;
    if (y > 700) {
      doc.addPage();
      y = 48;
    }
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.text("Spending by Category", 40, y);
    autoTable(doc, {
      startY: y + 8,
      theme: "striped",
      headStyles: { fillColor: [89, 110, 255], textColor: [255, 255, 255] },
      styles: { fontSize: 9, cellPadding: 5 },
      head: [["Category", "Spent", "Budget", "Usage", "Status"]],
      body: payload.summary.categories.map((c) => [
        c.category,
        fmtPdf(c.spentMinor, cur),
        c.budgetMinor === null ? "-" : fmtPdf(c.budgetMinor, cur),
        c.utilizationPct === null ? "-" : `${c.utilizationPct}%`,
        c.alertLevel.toUpperCase(),
      ]),
    });
  }

  // Savings Goals
  if (payload.goals.length > 0) {
    y = lastY() + 24;
    if (y > 700) {
      doc.addPage();
      y = 48;
    }
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.text("Savings Goals", 40, y);
    autoTable(doc, {
      startY: y + 8,
      theme: "striped",
      headStyles: { fillColor: [244, 92, 182], textColor: [255, 255, 255] },
      styles: { fontSize: 9, cellPadding: 5 },
      head: [["Goal", "Saved", "Target", "Progress", "Status"]],
      body: payload.goals.map((g) => [
        g.name,
        fmtPdf(g.currentAmountMinor, g.currency),
        fmtPdf(g.targetAmountMinor, g.currency),
        `${g.progressPct}%`,
        g.status.toUpperCase(),
      ]),
    });
  }

  // Bills & Subscriptions
  if (payload.bills.length > 0) {
    y = lastY() + 24;
    if (y > 700) {
      doc.addPage();
      y = 48;
    }
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.text("Bills & Subscriptions", 40, y);
    autoTable(doc, {
      startY: y + 8,
      theme: "striped",
      headStyles: { fillColor: [145, 94, 247], textColor: [255, 255, 255] },
      styles: { fontSize: 9, cellPadding: 5 },
      head: [["Bill", "Amount", "Next Due", "Cadence", "Status"]],
      body: payload.bills.map(({ bill: b, status }) => [
        b.name,
        fmtPdf(b.amountMinor, b.currency),
        b.nextDue,
        b.cadence,
        status.replace("_", " ").toUpperCase(),
      ]),
    });
  }

  // Transactions Table
  y = lastY() + 24;
  if (y > 700) {
    doc.addPage();
    y = 48;
  }
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text(`Transactions (${payload.month})`, 40, y);
  autoTable(doc, {
    startY: y + 8,
    theme: "striped",
    headStyles: { fillColor: [23, 28, 43], textColor: [255, 255, 255] },
    styles: { fontSize: 8.5, cellPadding: 4.5 },
    head: [["Date", "Type", "Category", "Description", "Account", "Amount"]],
    body:
      payload.transactions.length === 0
        ? [["-", "-", "-", "No transactions recorded for this month", "-", "-"]]
        : payload.transactions.map((t) => [
            t.occurredOn,
            t.kind.toUpperCase(),
            t.category,
            t.note || t.merchant || "-",
            t.account || "main",
            fmtPdf(t.amountMinor, t.currency),
          ]),
  });

  // Footer with page numbers
  const pages = doc.getNumberOfPages();
  const pageHeight = doc.internal.pageSize.getHeight();
  for (let i = 1; i <= pages; i += 1) {
    doc.setPage(i);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(120, 128, 150);
    doc.text(
      `Generated from real LifeOS records · Page ${i} of ${pages}`,
      40,
      pageHeight - 22,
    );
  }

  doc.save(`lifeos-money-${payload.month}.pdf`);
}

export async function downloadMoneyExcel(payload: MoneyExportPayload): Promise<void> {
  const XLSX = await import("xlsx");
  const cur = payload.currency || "INR";
  const wb = XLSX.utils.book_new();

  // Sheet 1: Summary
  const summaryRows = [
    ["Metric", "Value", "Currency"],
    ["Month", payload.month, ""],
    ["Main Available Balance", minorToMajor(payload.balances.mainMinor, cur), cur],
    ["Savings Account Balance", minorToMajor(payload.balances.savingsMinor, cur), cur],
    ["Investments Allocation Ledger", minorToMajor(payload.balances.investmentsMinor, cur), cur],
    ["Recorded Income", minorToMajor(payload.summary.incomeMinor, cur), cur],
    ["Salary Income", minorToMajor(payload.summary.salaryIncomeMinor, cur), cur],
    ["Other Income", minorToMajor(payload.summary.otherIncomeMinor, cur), cur],
    ["Recorded Expenses (net)", minorToMajor(payload.summary.expenseMinor, cur), cur],
    ["Safe-to-Spend", minorToMajor(payload.summary.safeToSpendMinor, cur), cur],
    ["Upcoming Bills", minorToMajor(payload.summary.upcomingBillsMinor, cur), cur],
    ["Emergency Reserve", minorToMajor(payload.summary.emergencyReserveMinor, cur), cur],
    ["Savings Rate (%)", payload.summary.savingsRatePct ?? "", ""],
  ];
  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  wsSummary["!cols"] = [{ wch: 30 }, { wch: 18 }, { wch: 10 }];
  XLSX.utils.book_append_sheet(wb, wsSummary, "Summary");

  // Sheet 2: Transactions
  const txRows = payload.transactions.map((t) => ({
    Date: t.occurredOn,
    Type: t.kind,
    Category: t.category,
    Description: t.note || t.merchant || "",
    Account: t.account || "main",
    Amount: minorToMajor(t.amountMinor, t.currency),
    Currency: t.currency,
    Source: t.source || "manual",
  }));
  const wsTx = XLSX.utils.json_to_sheet(
    txRows.length
      ? txRows
      : [{ Date: "", Type: "", Category: "", Description: "No transactions for this month", Account: "", Amount: 0, Currency: cur, Source: "" }],
  );
  wsTx["!cols"] = [
    { wch: 12 },
    { wch: 12 },
    { wch: 18 },
    { wch: 32 },
    { wch: 14 },
    { wch: 14 },
    { wch: 9 },
    { wch: 12 },
  ];
  XLSX.utils.book_append_sheet(wb, wsTx, "Transactions");

  // Sheet 3: Budgets
  const budgetRows = payload.summary.categories.map((c) => ({
    Category: c.category,
    Spent: minorToMajor(c.spentMinor, cur),
    Budget: c.budgetMinor === null ? "" : minorToMajor(c.budgetMinor, cur),
    Remaining: c.remainingMinor === null ? "" : minorToMajor(c.remainingMinor, cur),
    UtilizationPct: c.utilizationPct ?? "",
    Status: c.alertLevel,
  }));
  const wsBudgets = XLSX.utils.json_to_sheet(
    budgetRows.length ? budgetRows : [{ Category: "No budgets or spending", Spent: 0, Budget: "", Remaining: "", UtilizationPct: "", Status: "ok" }],
  );
  wsBudgets["!cols"] = [{ wch: 20 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 15 }, { wch: 12 }];
  XLSX.utils.book_append_sheet(wb, wsBudgets, "Budgets");

  // Sheet 4: Bills
  const billRows = payload.bills.map(({ bill: b, status }) => ({
    Bill: b.name,
    Category: b.category,
    Amount: minorToMajor(b.amountMinor, b.currency),
    Currency: b.currency,
    NextDue: b.nextDue,
    Cadence: b.cadence,
    Status: status,
    Active: b.active ? "Yes" : "No",
  }));
  const wsBills = XLSX.utils.json_to_sheet(
    billRows.length ? billRows : [{ Bill: "No bills added", Category: "", Amount: 0, Currency: cur, NextDue: "", Cadence: "", Status: "", Active: "" }],
  );
  wsBills["!cols"] = [{ wch: 24 }, { wch: 16 }, { wch: 14 }, { wch: 10 }, { wch: 12 }, { wch: 12 }, { wch: 12 }, { wch: 8 }];
  XLSX.utils.book_append_sheet(wb, wsBills, "Bills");

  // Sheet 5: Savings Goals
  const goalRows = payload.goals.map((g) => ({
    Goal: g.name,
    Category: g.category,
    Saved: minorToMajor(g.currentAmountMinor, g.currency),
    Target: minorToMajor(g.targetAmountMinor, g.currency),
    Remaining: minorToMajor(g.remainingMinor, g.currency),
    ProgressPct: g.progressPct,
    Status: g.status,
    Currency: g.currency,
  }));
  const wsGoals = XLSX.utils.json_to_sheet(
    goalRows.length ? goalRows : [{ Goal: "No savings goals", Category: "", Saved: 0, Target: 0, Remaining: 0, ProgressPct: 0, Status: "", Currency: cur }],
  );
  wsGoals["!cols"] = [{ wch: 24 }, { wch: 16 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 12 }, { wch: 12 }, { wch: 9 }];
  XLSX.utils.book_append_sheet(wb, wsGoals, "Savings Goals");

  XLSX.writeFile(wb, `lifeos-money-${payload.month}.xlsx`);
}
