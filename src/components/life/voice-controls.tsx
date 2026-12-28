import { AlertTriangle, Camera, Loader2, Mic, Pause, Play, Receipt, RefreshCw, Square, Upload, Volume2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Badge, Button, Field, Modal, Select, TextInput } from "@/components/life/ui";
import { confirmBillProposal } from "@/lib/lifeos/api";
import { BILL_CATEGORIES } from "@/lib/lifeos/bills";
import { useI18n } from "@/components/life/i18n-provider";
import { formatMoney } from "@/lib/lifeos/logic";
import { useLife } from "@/lib/lifeos/store";
import type { BillProposal } from "@/lib/lifeos/types";
import { cn } from "@/lib/utils";

/**
 * Full playback controls (Play / Pause / Resume / Stop) for generated spoken audio.
 * Never auto-plays — respects explicit user click & selected language/voice.
 */
export function AudioPlayerControls({
  text,
  languageCode = "en-IN",
  speaker = "shubh_en_narration",
  label = "Listen",
  className,
}: {
  text: string;
  languageCode?: string;
  speaker?: string;
  label?: string;
  className?: string;
}) {
  const [loading, setLoading] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [paused, setPaused] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, []);

  async function start() {
    if (!text.trim()) return;
    if (paused && audioRef.current) {
      void audioRef.current.play();
      setPaused(false);
      setPlaying(true);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/ai/speak", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: text.slice(0, 1500), languageCode, speaker }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; audioBase64?: string; mimeType?: string; error?: string };
      if (!data.ok || !data.audioBase64) {
        toast.error(data.error || "Voice processing is currently unavailable. Please try again.");
        return;
      }
      const src = `data:${data.mimeType || "audio/wav"};base64,${data.audioBase64}`;
      const audio = new Audio(src);
      audioRef.current = audio;
      audio.onended = () => {
        setPlaying(false);
        setPaused(false);
      };
      await audio.play();
      setPlaying(true);
      setPaused(false);
    } catch {
      toast.error("Voice processing is currently unavailable. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  function pause() {
    if (!audioRef.current) return;
    audioRef.current.pause();
    setPaused(true);
    setPlaying(false);
  }

  function stop() {
    if (!audioRef.current) return;
    audioRef.current.pause();
    audioRef.current.currentTime = 0;
    setPaused(false);
    setPlaying(false);
  }

  return (
    <span className={cn("inline-flex items-center gap-1", className)}>
      {!playing ? (
        <Button size="sm" intent="quiet" disabled={loading} onClick={() => void start()}>
          {loading ? <Loader2 className="size-3.5 animate-spin" /> : paused ? <Play className="size-3.5" /> : <Volume2 className="size-3.5" />}
          {loading ? "Preparing…" : paused ? "Resume" : label}
        </Button>
      ) : (
        <Button size="sm" intent="quiet" onClick={pause}>
          <Pause className="size-3.5" /> Pause
        </Button>
      )}
      {(playing || paused) ? (
        <Button size="sm" intent="ghost" onClick={stop} aria-label="Stop audio">
          <Square className="size-3.5" />
        </Button>
      ) : null}
    </span>
  );
}

/**
 * Polished Voice Dictate button (calls `/api/ai/dictate` with optional vocabulary context).
 * Always surfaces the generated text to the caller for review before submitting records.
 */
export function DictateButton({
  languageCode = "en-IN",
  contextTerms = [],
  onDictated,
  label = "Dictate",
}: {
  languageCode?: string;
  contextTerms?: string[];
  onDictated: (polishedText: string, rawTranscript?: string) => void;
  label?: string;
}) {
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  async function toggle() {
    if (recording && recorderRef.current) {
      recorderRef.current.stop();
      setRecording(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      chunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: "audio/webm" });
        setBusy(true);
        try {
          const form = new FormData();
          form.append("file", blob, "dictation.webm");
          form.append("language_code", languageCode);
          if (contextTerms.length) form.append("context_terms", contextTerms.slice(0, 40).join(","));
          const res = await fetch("/api/ai/dictate", { method: "POST", body: form });
          const data = (await res.json().catch(() => ({}))) as { ok?: boolean; text?: string; rawTranscript?: string; error?: string };
          if (!data.ok || !data.text) {
            toast.error(data.error || "Voice processing is currently unavailable. Please try again.");
            return;
          }
          onDictated(data.text, data.rawTranscript);
        } catch {
          toast.error("Voice processing is currently unavailable. Please try again.");
        } finally {
          setBusy(false);
        }
      };
      recorderRef.current = rec;
      rec.start();
      setRecording(true);
    } catch {
      toast.error("Microphone permission is required for voice dictation.");
    }
  }

  return (
    <Button size="sm" intent={recording ? "danger" : "quiet"} disabled={busy} onClick={() => void toggle()}>
      {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Mic className="size-3.5" />}
      {busy ? "Processing…" : recording ? "Stop" : label}
    </Button>
  );
}

/**
 * Complete Money Bill & Receipt Scanner (`Upload` + `Camera Capture` + `Preview` +
 * real AI vision/OCR extraction + editable `Confirm & Add Expense` / `Add to Bills` modal).
 * Uses the exact same `/api/ai/document` + `confirmBillProposal` pipeline as Assistant chat.
 */
export function ReceiptScanButton({
  onExtracted,
  mode = "modal",
  label,
}: {
  onExtracted?: (extracted: {
    merchant?: string;
    amount?: string;
    subtotal?: string;
    tax?: string;
    discount?: string;
    date?: string;
    category?: string;
    currency?: string;
    lineItems?: { description: string; amountMinor: number | null; quantity?: number }[];
    raw: string;
  }) => void;
  mode?: "modal" | "inline";
  label?: string;
}) {
  const ws = useLife((s) => s.ws);
  const refresh = useLife((s) => s.refresh);
  const { t, tCat, lang } = useI18n();
  const locale = lang || ws?.profile.locale || "en";

  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>("");
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState("");
  const [proposal, setProposal] = useState<BillProposal | null>(null);

  const [provider, setProvider] = useState("");
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState("Other");
  const [date, setDate] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [allowDup, setAllowDup] = useState(false);
  const [saving, setSaving] = useState(false);

  async function scanFile(selected: File) {
    if (selected.size > 10 * 1024 * 1024) {
      toast.error("File exceeds 10 MB limit.");
      return;
    }
    setFile(selected);
    setScanError("");
    setProposal(null);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(URL.createObjectURL(selected));
    if (mode === "modal") setOpen(true);
    setScanning(true);

    try {
      const form = new FormData();
      form.append("file", selected);
      form.append("action", "extract");
      const headers: Record<string, string> = {};
      try {
        const token = window.sessionStorage.getItem("grok-auth.bearer-token");
        if (token) headers.Authorization = `Bearer ${token}`;
      } catch {
        /* ignore */
      }
      const res = await fetch("/api/ai/document", { method: "POST", headers, body: form });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        proposal?: BillProposal;
        extracted?: string;
        error?: string;
      };
      if (!data.ok || !data.proposal) {
        const msg = data.error || "We couldn't extract details from this bill. Please retry or enter manually.";
        setScanError(msg);
        if (mode === "inline") toast.error(msg);
        return;
      }
      const p = data.proposal;
      setProposal(p);
      setProvider(p.provider || p.billTitle || "");
      const toMajStr = (minor: number | null | undefined) => {
        if (minor == null || !Number.isFinite(minor) || minor <= 0) return "";
        return p.currency === "JPY" ? String(minor) : String(minor / 100);
      };
      const amtStr = toMajStr(p.totalPayableMinor);
      setAmount(amtStr);
      setCategory(p.category || "Other");
      setDate(p.invoiceDate || p.paymentDate || "");
      setDueDate(p.dueDate || "");
      setAllowDup(false);

      onExtracted?.({
        merchant: p.provider || p.billTitle,
        amount: amtStr || undefined,
        subtotal: toMajStr(p.subtotalMinor) || undefined,
        tax: toMajStr(p.taxMinor) || undefined,
        date: p.invoiceDate || p.paymentDate || undefined,
        category: p.category,
        currency: p.currency,
        lineItems: p.lineItems,
        raw: data.extracted || "",
      });
    } catch {
      const msg = "Could not reach the scanning service. Please try again.";
      setScanError(msg);
      if (mode === "inline") toast.error(msg);
    } finally {
      setScanning(false);
    }
  }

  async function confirm(action: "save_expense" | "save_bill") {
    if (!proposal) return;
    setSaving(true);
    try {
      const res = await confirmBillProposal({
        data: {
          extractionId: proposal.extractionId,
          action,
          provider: provider.trim() || "Bill",
          amount,
          category,
          invoiceDate: date || undefined,
          dueDate: dueDate || date || undefined,
          createReminderDays: action === "save_bill" ? 3 : null,
          allowDuplicate: allowDup,
        },
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      await refresh();
      toast.success(
        action === "save_expense"
          ? `Added expense ${provider || ""} to Money ledger`
          : `Added unpaid bill ${provider || ""} to Bills & Subscriptions`,
      );
      setOpen(false);
    } catch {
      toast.error("Could not save transaction right now.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <span className="inline-flex flex-wrap items-center gap-2">
        <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full bg-accent px-3.5 text-xs font-medium text-accent-fg hover:opacity-90">
          <Receipt className="size-3.5" />
          {t("money.scanBill")}
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp,application/pdf"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void scanFile(f);
              e.target.value = "";
            }}
          />
        </label>
        <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full bg-card px-3.5 text-xs font-medium text-ink shadow-card hover:bg-paper">
          <Camera className="size-3.5 text-accent" />
          {t("money.camera")}
          <input
            type="file"
            accept="image/*"
            capture="environment"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void scanFile(f);
              e.target.value = "";
            }}
          />
        </label>
      </span>

      <Modal open={open} onClose={() => setOpen(false)} title={t("money.scanBill")}>
        <div className="space-y-4">
          {previewUrl ? (
            file?.type === "application/pdf" ? (
              <iframe src={previewUrl} title={file.name} className="h-48 w-full rounded-xl border border-line" />
            ) : (
              <img src={previewUrl} alt={file?.name || "Bill"} className="max-h-56 w-full rounded-xl border border-line bg-paper object-contain" />
            )
          ) : null}

          {scanning ? (
            <div className="flex items-center gap-2.5 rounded-xl bg-accent-soft/60 p-3 text-sm text-accent">
              <Loader2 className="size-4 animate-spin" />
              {t("money.scanning")}
            </div>
          ) : null}

          {scanError ? (
            <div className="space-y-2 rounded-xl border border-danger/30 bg-danger/10 p-3 text-xs text-danger">
              <p>{scanError}</p>
              {file ? (
                <Button size="sm" intent="quiet" onClick={() => void scanFile(file)}>
                  <RefreshCw className="size-3.5" /> Retry scanning
                </Button>
              ) : null}
            </div>
          ) : null}

          {proposal && !scanning ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={proposal.confidence === "high" ? "good" : "warn"}>{proposal.confidence} confidence</Badge>
                <Badge tone={proposal.paymentStatus === "paid" ? "good" : proposal.paymentStatus === "unpaid" ? "warn" : "neutral"}>
                  {proposal.paymentStatus === "paid" ? "Paid receipt" : proposal.paymentStatus === "unpaid" ? "Unpaid bill" : "Confirm status"}
                </Badge>
              </div>

              {proposal.duplicateWarning ? (
                <div className="rounded-xl border border-warn/40 bg-warn/10 p-2.5 text-xs text-warn">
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

              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={t("money.merchant")}>
                  <TextInput value={provider} onChange={(e) => setProvider(e.target.value)} />
                </Field>
                <Field label={`${t("money.grandTotal")} (${proposal.currency}) *`}>
                  <TextInput
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    inputMode="decimal"
                    placeholder={t("assistant.lowConfidence")}
                    className={cn(proposal.needsAmountConfirmation && "border-warn")}
                  />
                </Field>
                <Field label={t("tasks.category")}>
                  <Select value={category} onChange={(e) => setCategory(e.target.value)}>
                    {BILL_CATEGORIES.map((c) => <option key={c} value={c}>{tCat(c)}</option>)}
                  </Select>
                </Field>
                <Field label={t("money.date")}>
                  <TextInput type="date" value={date} onChange={(e) => setDate(e.target.value)} />
                </Field>
              </div>

              {(proposal.subtotalMinor !== null || proposal.taxMinor !== null) ? (
                <div className="flex flex-wrap gap-3 rounded-xl bg-paper p-2.5 text-xs text-muted">
                  {proposal.subtotalMinor !== null ? <span>{t("money.subtotal")}: <strong className="num text-ink">{formatMoney(proposal.subtotalMinor, proposal.currency, locale)}</strong></span> : null}
                  {proposal.taxMinor !== null ? <span>{t("money.tax")}: <strong className="num text-ink">{formatMoney(proposal.taxMinor, proposal.currency, locale)}</strong></span> : null}
                  {proposal.invoiceNumber ? <span>{t("money.invoiceNo")}: <strong className="num text-ink">{proposal.invoiceNumber}</strong></span> : null}
                </div>
              ) : null}

              {proposal.lineItems.length > 0 ? (
                <div className="max-h-32 overflow-y-auto rounded-xl bg-paper p-2.5 text-xs">
                  <p className="mb-1 font-medium text-muted">{t("money.lineItems")} ({proposal.lineItems.length})</p>
                  <ul className="space-y-1">
                    {proposal.lineItems.map((it, i) => (
                      <li key={`${it.description}-${i}`} className="flex justify-between gap-2">
                        <span>{it.description}{it.quantity ? ` ×${it.quantity}` : ""}</span>
                        <span className="num">{it.amountMinor !== null ? formatMoney(it.amountMinor, proposal.currency, locale) : "—"}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              <div className="flex flex-wrap justify-end gap-2">
                {file ? (
                  <Button size="sm" intent="ghost" onClick={() => void scanFile(file)}>
                    <RefreshCw className="size-3.5" /> {t("common.retry")}
                  </Button>
                ) : null}
                <Button size="sm" intent="quiet" disabled={saving || !amount.trim()} onClick={() => void confirm("save_bill")}>
                  {t("money.addToBills")}
                </Button>
                <Button size="sm" intent="primary" disabled={saving || !amount.trim()} onClick={() => void confirm("save_expense")}>
                  <Upload className="size-3.5" /> {t("money.confirmAddExpense")}
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      </Modal>
    </>
  );
}
