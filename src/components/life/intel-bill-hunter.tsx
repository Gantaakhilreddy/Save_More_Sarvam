import {
  AlertOctagon,
  CheckCircle2,
  ClipboardCopy,
  FileSearch,
  MessageSquareWarning,
  Plus,
  Trash2,
  Upload,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { AudioPlayerControls, ReceiptScanButton } from "@/components/life/voice-controls";
import { Badge, Button, Card, Field, TextArea, TextInput } from "@/components/life/ui";
import {
  addAuditedBillToExpenses,
  analyzeBillAudit,
  deleteBillAuditReport,
  listBillAuditReports,
} from "@/lib/lifeos/api";
import type { BillAuditReportRecord } from "@/lib/lifeos/fin-intel.server";
import { formatMoney } from "@/lib/lifeos/logic";
import { useLife } from "@/lib/lifeos/store";
import { cn } from "@/lib/utils";

export function BillFeeHunterPanel({
  currency = "INR",
  locale = "en",
  voiceLang = "en-IN",
  speaker = "shubh",
}: {
  currency?: string;
  locale?: string;
  voiceLang?: string;
  speaker?: string;
}) {
  const refresh = useLife((s) => s.refresh);
  const fileRef = useRef<HTMLInputElement>(null);
  const [reports, setReports] = useState<BillAuditReportRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [merchant, setMerchant] = useState("");
  const [billDate, setBillDate] = useState("");
  const [originalTotal, setOriginalTotal] = useState("");
  const [subtotal, setSubtotal] = useState("");
  const [tax, setTax] = useState("");
  const [discount, setDiscount] = useState("");
  const [rawText, setRawText] = useState("");
  const [items, setItems] = useState<{ name: string; qty: number; amount: string }[]>([]);
  const [fees, setFees] = useState<{ label: string; amount: string }[]>([]);
  const [previewUrl, setPreviewUrl] = useState<string>("");
  const [selected, setSelected] = useState<BillAuditReportRecord | null>(null);
  const [showComplaint, setShowComplaint] = useState(false);

  const fmt = (m: number, cur = currency) => formatMoney(m, cur, locale);

  async function load() {
    setLoading(true);
    try {
      const data = await listBillAuditReports();
      setReports(data);
      if (data[0] && !selected) setSelected(data[0]);
    } catch {
      toast.error("Could not load bill audits right now.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  const FEE_RE = /convenience|platform|handling|booking fee|internet fee|packaging|payment gateway|service charge|staff charge|tip|gratuity|surcharge|extra charge|misc/i;

  function applyExtractedProposal(ex: {
    merchant?: string;
    amount?: string;
    subtotal?: string;
    tax?: string;
    discount?: string;
    date?: string;
    currency?: string;
    lineItems?: { description: string; amountMinor: number | null; quantity?: number }[];
  }) {
    const cur = ex.currency || currency;
    const toMaj = (minor: number | null | undefined) => {
      if (minor == null || !Number.isFinite(minor) || minor <= 0) return "";
      return cur === "JPY" ? String(minor) : String(minor / 100);
    };
    const nextMerchant = ex.merchant || merchant;
    const nextDate = ex.date || billDate;
    const nextTotal = ex.amount || originalTotal;
    const nextSub = ex.subtotal || subtotal;
    const nextTax = ex.tax || tax;
    const nextDisc = ex.discount || discount;

    if (ex.merchant) setMerchant(ex.merchant);
    if (ex.date) setBillDate(ex.date);
    if (ex.amount) setOriginalTotal(ex.amount);
    if (ex.subtotal) setSubtotal(ex.subtotal);
    if (ex.tax) setTax(ex.tax);
    if (ex.discount) setDiscount(ex.discount);

    const parsedItems: { name: string; qty: number; amount: string }[] = [];
    const parsedFees: { label: string; amount: string }[] = [];
    for (const li of ex.lineItems ?? []) {
      const amtStr = toMaj(li.amountMinor);
      if (!li.description || !amtStr) continue;
      if (FEE_RE.test(li.description)) {
        parsedFees.push({ label: li.description, amount: amtStr });
      } else {
        parsedItems.push({ name: li.description, qty: Math.max(1, li.quantity || 1), amount: amtStr });
      }
    }
    if (parsedItems.length) setItems(parsedItems);
    if (parsedFees.length) setFees(parsedFees);

    const lines = [
      nextMerchant ? `Merchant: ${nextMerchant}` : "",
      nextDate ? `Date: ${nextDate}` : "",
      ...parsedItems.map((i) => `${i.name} ${i.amount}`),
      ...parsedFees.map((f) => `${f.label} ${f.amount}`),
      nextSub ? `Subtotal: ${nextSub}` : "",
      nextDisc ? `Discount: ${nextDisc}` : "",
      nextTax ? `GST: ${nextTax}` : "",
      nextTotal ? `Grand Total: ${nextTotal}` : "",
    ].filter(Boolean);
    if (lines.length) setRawText(lines.join("\n"));

    return { nextMerchant, nextDate, nextTotal, nextSub, nextTax, nextDisc, parsedItems, parsedFees, lines };
  }

  async function handleFileUpload(file: File | undefined) {
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      toast.error("File must be under 10 MB.");
      return;
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    if (file.type.startsWith("image/")) setPreviewUrl(URL.createObjectURL(file));
    else setPreviewUrl("");

    setBusy(true);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("action", "extract");
      const headers: Record<string, string> = {};
      try {
        const token = window.sessionStorage.getItem("grok-auth.bearer-token");
        if (token) headers.Authorization = `Bearer ${token}`;
      } catch {
        /* ignore */
      }
      const res = await fetch("/api/ai/document", { method: "POST", headers, body: form });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        proposal?: {
          provider?: string;
          billTitle?: string;
          invoiceDate?: string | null;
          paymentDate?: string | null;
          totalPayableMinor?: number | null;
          subtotalMinor?: number | null;
          taxMinor?: number | null;
          discountMinor?: number | null;
          currency?: string;
          lineItems?: { description: string; amountMinor: number | null; quantity?: number }[];
        };
      };
      if (!json.ok || !json.proposal) {
        toast.error(json.error || "Could not read this bill. Try pasting text or editing manually.");
        return;
      }
      const p = json.proposal;
      const cur = p.currency || currency;
      const toMaj = (minor: number | null | undefined) => {
        if (minor == null || !Number.isFinite(minor) || minor <= 0) return undefined;
        return cur === "JPY" ? String(minor) : String(minor / 100);
      };
      const filled = applyExtractedProposal({
        merchant: p.provider || p.billTitle || undefined,
        date: p.invoiceDate || p.paymentDate || undefined,
        amount: toMaj(p.totalPayableMinor),
        subtotal: toMaj(p.subtotalMinor),
        tax: toMaj(p.taxMinor),
        discount: toMaj(p.discountMinor),
        currency: cur,
        lineItems: p.lineItems,
      });

      if (filled.nextTotal || filled.parsedItems.length) {
        // Automatically run the deterministic checker right after scanning!
        const auditRes = await analyzeBillAudit({
          data: {
            merchant: filled.nextMerchant || undefined,
            billDate: filled.nextDate || undefined,
            currency: cur,
            sourceKind: "scan",
            rawText: filled.lines.join("\n") || undefined,
            originalTotal: filled.nextTotal || undefined,
            subtotal: filled.nextSub || undefined,
            tax: filled.nextTax || undefined,
            discount: filled.nextDisc || undefined,
            items: filled.parsedItems,
            fees: filled.parsedFees,
          },
        });
        if (auditRes.ok) {
          setSelected(auditRes.report);
          setShowComplaint(false);
          setReports((prev) => [auditRes.report, ...prev]);
          toast.success(
            auditRes.report.status === "review_required"
              ? `Scanned & checked — found ${auditRes.report.issues.length} issue(s) to review.`
              : "Scanned & checked — bill looks accurate!",
          );
          return;
        }
      }
      toast.success("Bill scanned — review the fields and click Analyze Bill.");
    } catch {
      toast.error("Upload failed. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function runAudit() {
    setBusy(true);
    try {
      const res = await analyzeBillAudit({
        data: {
          merchant: merchant.trim() || undefined,
          billDate: billDate || undefined,
          currency,
          sourceKind: rawText.trim() ? "text" : "manual",
          rawText: rawText.trim() || undefined,
          originalTotal: originalTotal || undefined,
          subtotal: subtotal || undefined,
          tax: tax || undefined,
          discount: discount || undefined,
          items: items.filter((i) => i.name.trim() && Number(i.amount) > 0),
          fees: fees.filter((f) => f.label.trim() && Number(f.amount) > 0),
        },
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setSelected(res.report);
      setShowComplaint(false);
      setReports((prev) => [res.report, ...prev]);
      toast.success(
        res.report.status === "review_required"
          ? `Found ${res.report.issues.length} issue(s) to review.`
          : "Bill looks accurate!",
      );
    } catch {
      toast.error("Could not analyze this bill right now.");
    } finally {
      setBusy(false);
    }
  }

  async function addToExpenses(report: BillAuditReportRecord, useCalculated: boolean) {
    setBusy(true);
    try {
      const res = await addAuditedBillToExpenses({ data: { reportId: report.id, useCalculated } });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Added to your Money expenses!");
      await Promise.all([load(), refresh()]);
      setSelected((prev) => (prev && prev.id === report.id ? { ...prev, linkedTxnId: res.transactionId } : prev));
    } catch {
      toast.error("Could not save expense.");
    } finally {
      setBusy(false);
    }
  }

  async function removeReport(id: number) {
    try {
      await deleteBillAuditReport({ data: { id } });
      setReports((prev) => prev.filter((r) => r.id !== id));
      if (selected?.id === id) setSelected(null);
      toast.success("Audit deleted.");
    } catch {
      toast.error("Could not delete audit.");
    }
  }

  return (
    <div className="space-y-5">
      <div className="fundie-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold text-muted">Upload a bill, scan with camera, or paste receipt text</p>
          <div className="flex flex-wrap gap-2">
            <input
              ref={fileRef}
              type="file"
              accept="image/*,.pdf"
              className="hidden"
              onChange={(e) => {
                void handleFileUpload(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            <Button size="sm" intent="quiet" disabled={busy} onClick={() => fileRef.current?.click()}>
              <Upload className="size-4" /> Upload Bill
            </Button>
            <ReceiptScanButton
              mode="inline"
              onExtracted={(ext) => {
                applyExtractedProposal(ext);
                toast.success("Bill scanned into Bill Checker — click Analyze Bill to check for extra charges.");
              }}
            />
          </div>
        </div>

        {previewUrl ? (
          <div className="mt-4 flex items-center gap-3 rounded-2xl border border-line bg-paper p-2.5">
            <img src={previewUrl} alt="Uploaded bill preview" className="size-16 rounded-xl object-cover" />
            <div className="min-w-0 flex-1 text-xs">
              <p className="font-bold text-ink">Bill image loaded</p>
              <p className="text-muted">Fields below were auto-filled from your upload.</p>
            </div>
            <Button size="sm" intent="ghost" onClick={() => { URL.revokeObjectURL(previewUrl); setPreviewUrl(""); }}>Clear</Button>
          </div>
        ) : null}

        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Field label="Merchant">
            <TextInput value={merchant} onChange={(e) => setMerchant(e.target.value)} placeholder="e.g. City Cafe" />
          </Field>
          <Field label="Bill Date">
            <TextInput type="date" value={billDate} onChange={(e) => setBillDate(e.target.value)} />
          </Field>
          <Field label={`Original Total (${currency})`}>
            <TextInput value={originalTotal} onChange={(e) => setOriginalTotal(e.target.value)} inputMode="decimal" placeholder="1250" />
          </Field>
          <Field label="Subtotal">
            <TextInput value={subtotal} onChange={(e) => setSubtotal(e.target.value)} inputMode="decimal" placeholder="1000" />
          </Field>
          <Field label="GST / Tax">
            <TextInput value={tax} onChange={(e) => setTax(e.target.value)} inputMode="decimal" placeholder="50" />
          </Field>
        </div>

        <div className="mt-3 grid gap-3 lg:grid-cols-3">
          <Field label="Discount">
            <TextInput value={discount} onChange={(e) => setDiscount(e.target.value)} inputMode="decimal" placeholder="0" />
          </Field>
          <div className="lg:col-span-2">
            <Field label="Paste SMS / Receipt Text (auto-masked for privacy)">
              <TextArea
                rows={3}
                className="min-h-20"
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                placeholder={"Fresh Mart\n2026-12-28\nSubtotal: 1000\nGST: 50\nConvenience Fee 100\nGrand Total: ₹1,150"}
              />
            </Field>
          </div>
        </div>

        {/* Optional explicit fee rows */}
        <div className="mt-3 space-y-2">
          {fees.map((fee, idx) => (
            <div key={idx} className="flex flex-wrap items-end gap-2">
              <div className="w-full min-w-0 sm:min-w-44 sm:flex-1">
                <Field label="Extra Fee Label">
                  <TextInput
                    value={fee.label}
                    onChange={(e) => setFees((arr) => arr.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x)))}
                    placeholder="Service Charge / Convenience Fee"
                  />
                </Field>
              </div>
              <div className="w-full sm:w-36">
                <Field label="Amount">
                  <TextInput
                    value={fee.amount}
                    inputMode="decimal"
                    onChange={(e) => setFees((arr) => arr.map((x, i) => (i === idx ? { ...x, amount: e.target.value } : x)))}
                    placeholder="100"
                  />
                </Field>
              </div>
              <Button size="icon" intent="ghost" onClick={() => setFees((arr) => arr.filter((_, i) => i !== idx))} aria-label="Remove fee">
                <Trash2 className="size-4 text-muted" />
              </Button>
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Button size="sm" intent="quiet" onClick={() => setFees((arr) => [...arr, { label: "", amount: "" }])}>
              <Plus className="size-3.5" /> Add Fee Line
            </Button>
            <Button intent="pink" disabled={busy} onClick={() => void runAudit()}>
              <FileSearch className="size-4" />
              {busy ? "Analyzing…" : "Analyze Bill"}
            </Button>
          </div>
        </div>
      </div>

      {/* Selected Audit Result */}
      {selected ? (
        <Card className="fundie-pop-bounce space-y-4 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-display text-2xl font-bold">{selected.merchant}</h3>
                <Badge tone={selected.status === "review_required" ? "danger" : "good"}>
                  {selected.status === "review_required" ? "Review required" : "Verified accurate"}
                </Badge>
              </div>
              <p className="text-xs text-muted">{selected.billDate} · Sensitive info automatically masked</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" intent="quiet" onClick={() => setShowComplaint((v) => !v)}>
                <MessageSquareWarning className="size-4" /> {showComplaint ? "Hide Complaint" : "Generate Complaint"}
              </Button>
              {selected.linkedTxnId ? (
                <Badge tone="good" className="px-3 py-1.5">
                  <CheckCircle2 className="size-3.5" /> Added to Expenses
                </Badge>
              ) : (
                <Button size="sm" intent="lime" disabled={busy} onClick={() => void addToExpenses(selected, selected.excessMinor > 0)}>
                  Add to Expenses
                </Button>
              )}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border-2 border-line bg-paper p-3.5">
              <p className="text-xs font-bold uppercase text-muted">Original Bill</p>
              <p className="mt-1 font-display text-2xl font-bold num">{fmt(selected.originalTotalMinor, selected.currency)}</p>
            </div>
            <div className="rounded-2xl border-2 border-good/30 bg-good-soft/60 p-3.5">
              <p className="text-xs font-bold uppercase text-good">Calculated Bill</p>
              <p className="mt-1 font-display text-2xl font-bold num text-good">{fmt(selected.calculatedTotalMinor, selected.currency)}</p>
            </div>
            <div className={cn("rounded-2xl border-2 p-3.5", selected.excessMinor > 0 ? "border-danger/40 bg-danger/10" : "border-line bg-paper")}>
              <p className={cn("text-xs font-bold uppercase", selected.excessMinor > 0 ? "text-danger" : "text-muted")}>Potential Excess Charge</p>
              <p className={cn("mt-1 font-display text-2xl font-bold num", selected.excessMinor > 0 ? "text-danger" : "text-ink")}>
                {fmt(selected.excessMinor, selected.currency)}
              </p>
            </div>
          </div>

          {selected.issues.length > 0 ? (
            <div className="space-y-2">
              <p className="text-xs font-extrabold uppercase tracking-wider text-danger">View Issues ({selected.issues.length})</p>
              {selected.issues.map((issue) => (
                <div
                  key={issue.id}
                  className="flex flex-wrap items-start justify-between gap-2 rounded-2xl border-2 border-danger/35 bg-danger/10 px-4 py-3 text-sm"
                >
                  <div className="flex items-start gap-2.5">
                    <AlertOctagon className="mt-0.5 size-4 shrink-0 text-danger" />
                    <div>
                      <p className="font-bold text-danger">{issue.title}</p>
                      <p className="text-xs text-ink/85">{issue.explanation}</p>
                    </div>
                  </div>
                  {issue.excessMinor > 0 ? (
                    <Badge tone="danger" className="num">+{fmt(issue.excessMinor, selected.currency)}</Badge>
                  ) : null}
                </div>
              ))}
            </div>
          ) : (
            <p className="flex items-center gap-2 rounded-2xl bg-good-soft px-4 py-3 text-sm font-semibold text-good">
              <CheckCircle2 className="size-4" /> No suspicious charges or calculation errors detected.
            </p>
          )}

          {showComplaint ? (
            <div className="space-y-2 rounded-2xl border-2 border-line bg-paper p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-extrabold uppercase tracking-wider text-muted">Polite Dispute Message</p>
                <div className="flex flex-wrap gap-2">
                  <AudioPlayerControls text={selected.complaintText} languageCode={voiceLang} speaker={speaker} label="Listen" />
                  <Button
                    size="sm"
                    intent="quiet"
                    onClick={() => {
                      void navigator.clipboard.writeText(selected.complaintText);
                      toast.success("Complaint message copied!");
                    }}
                  >
                    <ClipboardCopy className="size-3.5" /> Copy
                  </Button>
                </div>
              </div>
              <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-ink">{selected.complaintText}</pre>
            </div>
          ) : null}
        </Card>
      ) : null}

      {/* History */}
      <Card className="p-4">
        <h3 className="font-display text-lg font-bold">Saved Bill Checks ({reports.length})</h3>
        {loading ? (
          <p className="mt-2 text-xs text-muted">Loading past bill audits…</p>
        ) : reports.length === 0 ? (
          <p className="mt-2 text-xs text-muted">No bill audits yet. Upload or paste your first bill above.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {reports.map((r) => (
              <li
                key={r.id}
                className={cn(
                  "flex flex-wrap items-center justify-between gap-2 rounded-2xl border-2 px-3.5 py-2.5 text-sm transition-colors",
                  selected?.id === r.id ? "border-accent bg-accent-soft/40" : "border-line/70 bg-paper/60",
                )}
              >
                <button type="button" onClick={() => setSelected(r)} className="flex flex-1 flex-wrap items-center gap-2 text-start">
                  <span className="font-bold">{r.merchant}</span>
                  <span className="num text-xs text-muted">{r.billDate}</span>
                  <Badge tone={r.status === "review_required" ? "danger" : "good"}>
                    {r.excessMinor > 0 ? `Save ${fmt(r.excessMinor, r.currency)}` : "OK"}
                  </Badge>
                </button>
                <Button size="icon" intent="ghost" onClick={() => void removeReport(r.id)} aria-label="Delete audit">
                  <Trash2 className="size-4 text-muted hover:text-danger" />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
