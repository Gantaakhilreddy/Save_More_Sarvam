import {
  AlertTriangle,
  Building2,
  FileText,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { AudioPlayerControls } from "@/components/life/voice-controls";
import { Badge, Button, Card, Field, Select, TextArea, TextInput } from "@/components/life/ui";
import { getBearerToken } from "@/lib/auth/client";
import {
  analyzeCompanyFiling,
  deleteFilingAnalysis,
  extractFilingFields,
  listFilingAnalyses,
} from "@/lib/lifeos/api";
import { extractFilingFieldsFromText, type ExtractedFilingFields } from "@/lib/lifeos/fin-intel";
import type { FilingAnalysisRecord } from "@/lib/lifeos/fin-intel.server";
import { cn } from "@/lib/utils";

export function BhavSafetyPanel({
  voiceLang = "en-IN",
  speaker = "shubh",
}: {
  voiceLang?: string;
  speaker?: string;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [list, setList] = useState<FilingAnalysisRecord[]>([]);
  const [selected, setSelected] = useState<FilingAnalysisRecord | null>(null);
  const [busy, setBusy] = useState(false);

  const [companyName, setCompanyName] = useState("");
  const [ticker, setTicker] = useState("");
  const [exchange, setExchange] = useState<"NSE" | "BSE">("NSE");
  const [period, setPeriod] = useState("");
  const [sourceDocName, setSourceDocName] = useState("");
  const [filingText, setFilingText] = useState("");
  const [revenueGrowthPct, setRevenueGrowthPct] = useState("");
  const [profitGrowthPct, setProfitGrowthPct] = useState("");
  const [debtToEquity, setDebtToEquity] = useState("");
  const [promoterPledgePct, setPromoterPledgePct] = useState("");
  const [cashFlowPos, setCashFlowPos] = useState<"" | "yes" | "no">("");
  const [auditorFlag, setAuditorFlag] = useState<"" | "clean" | "flagged">("");
  const [autoFillBusy, setAutoFillBusy] = useState(false);

  function applyExtractedFields(fields: ExtractedFilingFields, overwrite = false): number {
    let count = 0;
    if (fields.companyName && (overwrite || !companyName.trim())) {
      setCompanyName(fields.companyName);
      count += 1;
    }
    if (fields.ticker && (overwrite || !ticker.trim())) {
      setTicker(fields.ticker);
      count += 1;
    }
    if (fields.exchange && (overwrite || !ticker.trim())) {
      setExchange(fields.exchange);
      count += 1;
    }
    if (fields.period && (overwrite || !period.trim())) {
      setPeriod(fields.period);
      count += 1;
    }
    if (fields.revenueGrowthPct != null && (overwrite || revenueGrowthPct === "")) {
      setRevenueGrowthPct(String(fields.revenueGrowthPct));
      count += 1;
    }
    if (fields.profitGrowthPct != null && (overwrite || profitGrowthPct === "")) {
      setProfitGrowthPct(String(fields.profitGrowthPct));
      count += 1;
    }
    if (fields.debtToEquity != null && (overwrite || debtToEquity === "")) {
      setDebtToEquity(String(fields.debtToEquity));
      count += 1;
    }
    if (fields.promoterPledgePct != null && (overwrite || promoterPledgePct === "")) {
      setPromoterPledgePct(String(fields.promoterPledgePct));
      count += 1;
    }
    if (fields.operatingCashFlowPositive != null && (overwrite || cashFlowPos === "")) {
      setCashFlowPos(fields.operatingCashFlowPositive ? "yes" : "no");
      count += 1;
    }
    if (fields.auditorRedFlag != null && (overwrite || auditorFlag === "")) {
      setAuditorFlag(fields.auditorRedFlag ? "flagged" : "clean");
      count += 1;
    }
    return count;
  }

  function clearForm() {
    setCompanyName("");
    setTicker("");
    setExchange("NSE");
    setPeriod("");
    setSourceDocName("");
    setFilingText("");
    setRevenueGrowthPct("");
    setProfitGrowthPct("");
    setDebtToEquity("");
    setPromoterPledgePct("");
    setCashFlowPos("");
    setAuditorFlag("");
  }

  function syncMetricsFromAnalysis(a: FilingAnalysisRecord) {
    if (a.companyName) setCompanyName(a.companyName);
    if (a.ticker) setTicker(a.ticker);
    if (a.exchange === "NSE" || a.exchange === "BSE") setExchange(a.exchange);
    if (a.period) setPeriod(a.period);
    if (a.metrics.revenueGrowthPct != null) setRevenueGrowthPct(String(a.metrics.revenueGrowthPct));
    if (a.metrics.profitGrowthPct != null) setProfitGrowthPct(String(a.metrics.profitGrowthPct));
    if (a.metrics.debtToEquity != null) setDebtToEquity(String(a.metrics.debtToEquity));
    if (a.metrics.promoterPledgePct != null) setPromoterPledgePct(String(a.metrics.promoterPledgePct));
    if (a.metrics.operatingCashFlowPositive != null) setCashFlowPos(a.metrics.operatingCashFlowPositive ? "yes" : "no");
    if (a.metrics.auditorRedFlag != null) setAuditorFlag(a.metrics.auditorRedFlag ? "flagged" : "clean");
  }

  async function runAutoFill(rawText: string, docName = sourceDocName, overwrite = false) {
    const clean = rawText.trim();
    if (!clean && !docName.trim()) {
      toast.error("Paste a filing excerpt or upload a file first.");
      return;
    }
    // Instant local deterministic pass first so inputs fill immediately
    const localFields = extractFilingFieldsFromText(clean, docName);
    const localCount = applyExtractedFields(localFields, overwrite);

    setAutoFillBusy(true);
    try {
      const res = await extractFilingFields({
        data: { filingText: clean.slice(0, 12_000), sourceDocName: docName.trim() || undefined },
      });
      if (res.ok) {
        const serverCount = applyExtractedFields(res.fields, overwrite);
        const total = Math.max(localCount, serverCount, res.filledCount);
        if (total > 0) {
          toast.success(`Auto-filled ${total} field${total === 1 ? "" : "s"} — review before analyzing.`);
        } else {
          toast.message("No verifiable figures found in the excerpt. You can enter them manually.");
        }
      }
    } catch {
      if (localCount > 0) {
        toast.success(`Auto-filled ${localCount} field${localCount === 1 ? "" : "s"} locally — review before analyzing.`);
      } else {
        toast.error("Could not auto-fill from this text.");
      }
    } finally {
      setAutoFillBusy(false);
    }
  }

  async function load() {
    try {
      const data = await listFilingAnalyses();
      setList(data);
      if (data[0] && !selected) setSelected(data[0]);
    } catch {
      toast.error("Could not load filing analyses.");
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function handleFileUpload(file: File | undefined) {
    if (!file) return;
    setSourceDocName(file.name);
    const isText =
      file.type.startsWith("text/") ||
      file.type === "application/json" ||
      /\.(txt|md|csv|json)$/i.test(file.name);
    if (isText) {
      const txt = (await file.text()).slice(0, 12_000);
      setFilingText(txt);
      await runAutoFill(txt, file.name, true);
      return;
    }
    setBusy(true);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("action", "parse");
      const headers: Record<string, string> = {};
      const token = getBearerToken();
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch("/api/ai/document", { method: "POST", headers, body: form });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        text?: string;
        data?: string;
        markdown?: string;
      };
      const rawParsed = json.text || json.markdown || json.data || "";
      let extractedText = rawParsed;
      if (rawParsed.trim().startsWith("{")) {
        try {
          const inner = JSON.parse(rawParsed) as { text?: string; markdown?: string; content?: string; pages?: { text?: string; markdown?: string }[] };
          extractedText =
            inner.markdown ||
            inner.text ||
            inner.content ||
            (Array.isArray(inner.pages) ? inner.pages.map((p) => p.markdown || p.text || "").join("\n") : "") ||
            rawParsed;
        } catch {
          // keep rawParsed
        }
      }
      if (!json.ok || !extractedText.trim()) {
        // Still try extracting company/ticker/period from filename!
        const fnameFields = extractFilingFieldsFromText("", file.name);
        applyExtractedFields(fnameFields, false);
        toast.error(json.error || "Could not parse filing PDF. You can paste key text or enter numbers below.");
        return;
      }
      const clipped = extractedText.slice(0, 12_000);
      setFilingText(clipped);
      await runAutoFill(clipped, file.name, true);
    } catch {
      toast.error("Upload failed. You can paste filing excerpts directly.");
    } finally {
      setBusy(false);
    }
  }

  async function runAnalysis() {
    const localAuto = filingText.trim() || sourceDocName.trim()
      ? extractFilingFieldsFromText(filingText, sourceDocName)
      : null;
    const effectiveCompany = companyName.trim() || localAuto?.companyName || "";
    if (!effectiveCompany) {
      toast.error("Enter a company name, upload a filing, or paste an excerpt with the company name.");
      return;
    }
    if (!companyName.trim() && localAuto?.companyName) setCompanyName(localAuto.companyName);
    setBusy(true);
    try {
      const res = await analyzeCompanyFiling({
        data: {
          companyName: effectiveCompany,
          ticker: (ticker.trim() || localAuto?.ticker || "") || undefined,
          exchange: ticker.trim() ? exchange : (localAuto?.exchange || exchange),
          period: (period.trim() || localAuto?.period || "") || undefined,
          sourceDocName: sourceDocName.trim() || undefined,
          filingText: filingText.trim() || undefined,
          languageCode: voiceLang,
          metrics: {
            revenueGrowthPct: revenueGrowthPct !== "" ? Number(revenueGrowthPct) : null,
            profitGrowthPct: profitGrowthPct !== "" ? Number(profitGrowthPct) : null,
            debtToEquity: debtToEquity !== "" ? Number(debtToEquity) : null,
            promoterPledgePct: promoterPledgePct !== "" ? Number(promoterPledgePct) : null,
            operatingCashFlowPositive: cashFlowPos === "" ? null : cashFlowPos === "yes",
            auditorRedFlag: auditorFlag === "" ? null : auditorFlag === "flagged",
          },
        },
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      syncMetricsFromAnalysis(res.analysis);
      setSelected(res.analysis);
      setList((prev) => [res.analysis, ...prev]);
      toast.success("Filing safety scorecard generated!");
    } catch {
      toast.error("Could not analyze filing right now.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="fundie-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold text-muted">Upload a filing or enter reported figures below</p>
          <div>
            <input
              ref={fileRef}
              type="file"
              accept=".pdf,.txt,image/*"
              className="hidden"
              onChange={(e) => {
                void handleFileUpload(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            <Button size="sm" intent="quiet" disabled={busy} onClick={() => fileRef.current?.click()}>
              <Upload className="size-4" /> Upload Filing
            </Button>
          </div>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Company Name">
            <TextInput value={companyName} onChange={(e) => setCompanyName(e.target.value)} placeholder="e.g. Infosys" />
          </Field>
          <Field label="Ticker Symbol">
            <TextInput value={ticker} onChange={(e) => setTicker(e.target.value)} placeholder="INFY" />
          </Field>
          <Field label="Exchange">
            <Select value={exchange} onChange={(e) => setExchange(e.target.value as "NSE" | "BSE")}>
              <option value="NSE">NSE</option>
              <option value="BSE">BSE</option>
            </Select>
          </Field>
          <Field label="Reporting Period">
            <TextInput value={period} onChange={(e) => setPeriod(e.target.value)} placeholder="Q2 FY27" />
          </Field>
        </div>

        <div className="mt-3 grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <Field label="Revenue %"><TextInput value={revenueGrowthPct} inputMode="decimal" onChange={(e) => setRevenueGrowthPct(e.target.value)} placeholder="12" /></Field>
          <Field label="Profit %"><TextInput value={profitGrowthPct} inputMode="decimal" onChange={(e) => setProfitGrowthPct(e.target.value)} placeholder="15" /></Field>
          <Field label="Debt/Equity"><TextInput value={debtToEquity} inputMode="decimal" onChange={(e) => setDebtToEquity(e.target.value)} placeholder="0.3" /></Field>
          <Field label="Pledge %"><TextInput value={promoterPledgePct} inputMode="decimal" onChange={(e) => setPromoterPledgePct(e.target.value)} placeholder="0" /></Field>
          <Field label="Operating Cash Flow">
            <Select value={cashFlowPos} onChange={(e) => setCashFlowPos(e.target.value as "" | "yes" | "no")}>
              <option value="">Not specified</option>
              <option value="yes">Positive</option>
              <option value="no">Negative</option>
            </Select>
          </Field>
          <Field label="Auditor Note">
            <Select value={auditorFlag} onChange={(e) => setAuditorFlag(e.target.value as "" | "clean" | "flagged")}>
              <option value="">Not specified</option>
              <option value="clean">Clean</option>
              <option value="flagged">Qualified / Flagged</option>
            </Select>
          </Field>
        </div>

        <div className="mt-3">
          <Field label="Paste Filing Excerpt (auto-fills fields from text you paste or upload)">
            <TextArea
              rows={3}
              className="min-h-20"
              value={filingText}
              onChange={(e) => setFilingText(e.target.value)}
              onPaste={(e) => {
                const pasted = e.clipboardData.getData("text");
                if (pasted) {
                  const merged = (filingText ? `${filingText}\n${pasted}` : pasted).slice(0, 12_000);
                  const fields = extractFilingFieldsFromText(merged, sourceDocName);
                  const filled = applyExtractedFields(fields, false);
                  if (filled > 0) {
                    toast.success(`Auto-filled ${filled} field${filled === 1 ? "" : "s"} from pasted text.`);
                  }
                }
              }}
              placeholder="Paste quarterly highlights, company/ticker, revenue %, PAT %, debt-to-equity, cash flow, promoter pledge, or auditor remarks…"
            />
          </Field>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          <Button intent="lime" disabled={busy || autoFillBusy} onClick={() => void runAnalysis()}>
            <Search className="size-4" />
            {busy ? "Analyzing…" : "Analyze Financials"}
          </Button>
          <Button
            intent="quiet"
            disabled={busy || autoFillBusy || (!filingText.trim() && !sourceDocName.trim())}
            onClick={() => void runAutoFill(filingText, sourceDocName, true)}
          >
            <Sparkles className="size-4" />
            {autoFillBusy ? "Auto-filling…" : "Auto-fill from Text"}
          </Button>
          <Button intent="ghost" disabled={busy || autoFillBusy} onClick={clearForm}>
            <RotateCcw className="size-4" />
            Clear
          </Button>
        </div>
      </div>

      {/* Scorecard */}
      {selected ? (
        <Card className="fundie-pop-bounce space-y-4 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-display text-2xl font-bold">{selected.companyName}</h3>
                {selected.ticker ? <Badge tone="neutral">{selected.exchange}: {selected.ticker}</Badge> : null}
                <Badge tone={selected.overallRisk === "low" ? "good" : selected.overallRisk === "high" ? "danger" : "warn"}>
                  {selected.overallRisk.replace("_", " ").toUpperCase()} RISK
                </Badge>
              </div>
              <p className="text-xs text-muted">{selected.period || "Period not specified"} · Score: <strong className="num text-ink">{selected.healthScore}/100</strong></p>
            </div>
            <AudioPlayerControls text={selected.plainExplanation} languageCode={voiceLang} speaker={speaker} label="Listen to Briefing" />
          </div>

          <p className="rounded-2xl bg-paper p-4 text-sm leading-relaxed text-ink">{selected.plainExplanation}</p>

          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {selected.dimensions.map((d) => (
              <div
                key={d.id}
                className={cn(
                  "rounded-2xl border-2 p-3 text-xs",
                  d.status === "positive"
                    ? "border-good/35 bg-good-soft/50"
                    : d.status === "risk"
                      ? "border-danger/35 bg-danger/10"
                      : "border-line bg-paper",
                )}
              >
                <div className="flex items-center justify-between gap-2 font-bold">
                  <span>{d.label}</span>
                  <span className="num">{d.valueLabel}</span>
                </div>
                <p className="mt-1 text-muted">{d.explanation}</p>
              </div>
            ))}
          </div>

          {selected.redFlags.length > 0 ? (
            <div className="space-y-1.5 rounded-2xl border-2 border-danger/35 bg-danger/10 p-4 text-xs">
              <p className="flex items-center gap-1.5 font-extrabold uppercase text-danger">
                <AlertTriangle className="size-4" /> Potential Red Flags
              </p>
              {selected.redFlags.map((rf, i) => (
                <p key={i} className="text-ink">• {rf}</p>
              ))}
            </div>
          ) : null}

          {selected.citations.length > 0 ? (
            <div className="rounded-2xl border border-line bg-paper p-3 text-xs">
              <p className="font-bold uppercase tracking-wider text-muted">Sources</p>
              {selected.citations.map((c, i) => (
                <p key={i} className="mt-1 flex items-center gap-1.5"><FileText className="size-3.5 text-accent" /> {c.source} · {c.period} ({c.reference})</p>
              ))}
            </div>
          ) : null}

          <p className="text-[11px] font-medium text-muted">{selected.summary}</p>
        </Card>
      ) : null}

      {/* History */}
      <Card className="p-4">
        <h3 className="font-display text-lg font-bold">Saved Company Checks ({list.length})</h3>
        {list.length === 0 ? (
          <p className="mt-2 text-xs text-muted">No analyses saved yet.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {list.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border-2 border-line/70 bg-paper/60 px-3.5 py-2.5 text-sm">
                <button type="button" onClick={() => setSelected(a)} className="flex flex-1 flex-wrap items-center gap-2 text-start">
                  <span className="font-bold">{a.companyName}</span>
                  <span className="text-xs text-muted">{a.period}</span>
                  <Badge tone={a.overallRisk === "low" ? "good" : a.overallRisk === "high" ? "danger" : "warn"}>
                    {a.healthScore}/100
                  </Badge>
                </button>
                <Button
                  size="icon"
                  intent="ghost"
                  aria-label="Delete analysis"
                  onClick={async () => {
                    await deleteFilingAnalysis({ data: { id: a.id } });
                    setList((prev) => prev.filter((x) => x.id !== a.id));
                    if (selected?.id === a.id) setSelected(null);
                  }}
                >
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
