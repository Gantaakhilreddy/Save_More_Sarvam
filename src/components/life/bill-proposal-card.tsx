import { AlertTriangle, ArrowRight, CheckCircle2, Receipt, RefreshCw } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { Badge, Button, Field, Select, TextInput } from "@/components/life/ui";
import { useI18n } from "@/components/life/i18n-provider";
import { confirmBillProposal } from "@/lib/lifeos/api";
import { BILL_CATEGORIES } from "@/lib/lifeos/bills";
import { formatMoney } from "@/lib/lifeos/logic";
import { useLife } from "@/lib/lifeos/store";
import type { BillProposal } from "@/lib/lifeos/types";
import { cn } from "@/lib/utils";

export function BillProposalCard({ proposal }: { proposal: BillProposal }) {
  const ws = useLife((s) => s.ws);
  const refresh = useLife((s) => s.refresh);
  const { t, tCat, lang } = useI18n();
  const locale = lang || ws?.profile.locale || "en";

  const [status, setStatus] = useState(proposal.status);
  const [provider, setProvider] = useState(proposal.provider || proposal.billTitle);
  const [amount, setAmount] = useState(
    proposal.totalPayableMinor
      ? proposal.currency === "JPY"
        ? String(proposal.totalPayableMinor)
        : String(proposal.totalPayableMinor / 100)
      : "",
  );
  const [category, setCategory] = useState(proposal.category || "Other");
  const [dueDate, setDueDate] = useState(proposal.dueDate || "");
  const [invoiceDate, setInvoiceDate] = useState(proposal.invoiceDate || "");
  const [remind, setRemind] = useState(proposal.paymentStatus === "unpaid");
  const [allowDup, setAllowDup] = useState(false);
  const [busy, setBusy] = useState(false);

  async function act(action: "save_bill" | "save_expense" | "dismiss") {
    setBusy(true);
    try {
      const res = await confirmBillProposal({
        data: {
          extractionId: proposal.extractionId,
          action,
          provider,
          amount,
          category,
          dueDate: dueDate || undefined,
          invoiceDate: invoiceDate || undefined,
          createReminderDays: remind ? 3 : null,
          allowDuplicate: allowDup,
        },
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setStatus(res.status as BillProposal["status"]);
      await refresh();
      toast.success(
        action === "save_bill"
          ? "Added to Bills & Subscriptions (commitment updated)"
          : action === "save_expense"
            ? "Recorded paid expense in Money ledger"
            : "Dismissed",
      );
    } catch {
      toast.error("Could not update bill record right now.");
    } finally {
      setBusy(false);
    }
  }

  if (status === "saved_bill" || status === "saved_expense") {
    return (
      <div className="is-done-card mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-good/30 bg-good-soft/40 p-3 text-xs">
        <span className="flex items-center gap-2 font-medium text-good">
          <CheckCircle2 className="size-4" />
          {status === "saved_bill"
            ? `Saved unpaid bill "${provider}" to Bills & Subscriptions`
            : `Recorded paid expense "${provider}" in Money`}
        </span>
        <Link to="/money" className="inline-flex items-center gap-1 font-semibold text-accent hover:underline">
          View Money <ArrowRight className="size-3" />
        </Link>
      </div>
    );
  }

  if (status === "dismissed") {
    return <p className="mt-2 text-xs text-muted">Bill proposal dismissed.</p>;
  }

  return (
    <div className="mt-3 space-y-3 rounded-2xl border border-line bg-paper/80 p-3.5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
          <Receipt className="size-4 text-accent" />
          {t("assistant.detectedBill")}
        </span>
        <div className="flex flex-wrap gap-1.5">
          <Badge tone={proposal.paymentStatus === "paid" ? "good" : proposal.paymentStatus === "unpaid" ? "warn" : "neutral"}>
            {proposal.paymentStatus === "paid" ? t("money.paid") : proposal.paymentStatus === "unpaid" ? t("money.unpaid") : t("assistant.confirmStatus")}
          </Badge>
          <Badge tone={proposal.confidence === "high" ? "good" : "warn"}>
            {proposal.confidence === "high" ? "✓" : t("assistant.lowConfidence")}
          </Badge>
        </div>
      </div>

      {proposal.duplicateWarning ? (
        <div className="rounded-xl border border-warn/40 bg-warn/10 p-2.5 text-warn">
          <p className="flex items-center gap-1.5 font-medium">
            <AlertTriangle className="size-3.5 shrink-0" />
            {proposal.duplicateWarning}
          </p>
          <label className="mt-1.5 flex items-center gap-1.5 text-[11px] text-ink">
            <input type="checkbox" checked={allowDup} onChange={(e) => setAllowDup(e.target.checked)} className="accent-accent" />
            Save anyway (separate transaction)
          </label>
        </div>
      ) : null}

      {proposal.recurringSuggestion ? (
        <p className="flex items-center gap-1.5 rounded-xl bg-accent-soft/60 px-2.5 py-2 text-accent">
          <RefreshCw className="size-3.5 shrink-0" />
          {proposal.recurringSuggestion}
        </p>
      ) : null}

      <div className="grid gap-2 sm:grid-cols-2">
        <Field label={t("money.merchant")}>
          <TextInput value={provider} onChange={(e) => setProvider(e.target.value)} className="h-9 text-xs" />
        </Field>
        <Field label={`${t("money.amount")} (${proposal.currency})${proposal.needsAmountConfirmation ? " *" : ""}`}>
          <TextInput
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            inputMode="decimal"
            placeholder={t("assistant.lowConfidence")}
            className={cn("h-9 text-xs", proposal.needsAmountConfirmation && "border-warn")}
          />
        </Field>
        <Field label={t("tasks.category")}>
          <Select value={category} onChange={(e) => setCategory(e.target.value)} className="h-9 text-xs">
            {BILL_CATEGORIES.map((c) => <option key={c} value={c}>{tCat(c)}</option>)}
          </Select>
        </Field>
        <Field label={proposal.paymentStatus === "paid" ? t("money.date") : t("tasks.dueDate")}>
          <TextInput
            type="date"
            value={proposal.paymentStatus === "paid" ? invoiceDate : dueDate}
            onChange={(e) => (proposal.paymentStatus === "paid" ? setInvoiceDate(e.target.value) : setDueDate(e.target.value))}
            className="h-9 text-xs"
          />
        </Field>
      </div>

      {(proposal.subtotalMinor !== null || proposal.taxMinor !== null) ? (
        <div className="flex flex-wrap gap-3 text-[11px] text-muted">
          {proposal.subtotalMinor !== null ? <span>{t("money.subtotal")}: <strong className="num text-ink">{formatMoney(proposal.subtotalMinor, proposal.currency, locale)}</strong></span> : null}
          {proposal.taxMinor !== null ? <span>{t("money.tax")}: <strong className="num text-ink">{formatMoney(proposal.taxMinor, proposal.currency, locale)}</strong></span> : null}
          {proposal.invoiceNumber ? <span>{t("money.invoiceNo")}: <strong className="num text-ink">{proposal.invoiceNumber}</strong></span> : null}
        </div>
      ) : null}

      <label className="flex items-center gap-2 text-[11px] text-ink">
        <input type="checkbox" checked={remind} onChange={(e) => setRemind(e.target.checked)} className="accent-accent" />
        {t("assistant.reminderBeforeDue")}
      </label>

      <div className="flex flex-wrap gap-2">
        <Button size="sm" intent="primary" disabled={busy || !amount.trim()} onClick={() => void act("save_bill")}>
          {t("money.addToBills")}
        </Button>
        <Button size="sm" intent="quiet" disabled={busy || !amount.trim()} onClick={() => void act("save_expense")}>
          {t("money.recordPaidExpense")}
        </Button>
        <Button size="sm" intent="ghost" disabled={busy} onClick={() => void act("dismiss")}>
          {t("common.dismiss")}
        </Button>
      </div>
    </div>
  );
}
