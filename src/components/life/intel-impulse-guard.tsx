import {
  BellPlus,
  Calculator,
  MessageCircle,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { AudioPlayerControls, DictateButton } from "@/components/life/voice-controls";
import { Badge, Button, Card, Field, Select, TextInput } from "@/components/life/ui";
import {
  createReminder,
  deleteImpulseCheck,
  listImpulseChecks,
  runImpulseCheck,
  simulateNegotiationTurn,
} from "@/lib/lifeos/api";
import { NEGOTIATION_SCENARIOS, type NegotiationScenarioId } from "@/lib/lifeos/fin-intel";
import type { ImpulseCheckRecord } from "@/lib/lifeos/fin-intel.server";
import { formatMoney } from "@/lib/lifeos/logic";
import { useLife } from "@/lib/lifeos/store";
import { cn } from "@/lib/utils";

type Guideline = { label: string; value: string; status: "green" | "yellow" | "red"; note: string };

export function ImpulseGuardPanel({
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
  const [checks, setChecks] = useState<ImpulseCheckRecord[]>([]);
  const [selected, setSelected] = useState<ImpulseCheckRecord | null>(null);
  const [guidelines, setGuidelines] = useState<Guideline[]>([]);
  const [busy, setBusy] = useState(false);

  const [itemName, setItemName] = useState("");
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState("Electronics");
  const [scenario, setScenario] = useState<NegotiationScenarioId>("no_cost_emi");
  const [tenureMonths, setTenureMonths] = useState("12");
  const [annualRatePct, setAnnualRatePct] = useState("12");
  const [existingEmis, setExistingEmis] = useState("0");

  // Negotiation simulator state
  const [showSim, setShowSim] = useState(false);
  const [userReply, setUserReply] = useState("");
  const [simTurns, setSimTurns] = useState<{ role: "seller" | "you" | "coach"; text: string }[]>([]);

  const fmt = (m: number, cur = currency) => formatMoney(m, cur, locale);

  async function load() {
    try {
      const list = await listImpulseChecks();
      setChecks(list);
      if (list[0] && !selected) setSelected(list[0]);
    } catch {
      toast.error("Could not load past purchase checks.");
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function handleCheck() {
    if (!itemName.trim() || Number(amount) <= 0) {
      toast.error("Enter a purchase name and amount.");
      return;
    }
    setBusy(true);
    try {
      const res = await runImpulseCheck({
        data: {
          itemName: itemName.trim(),
          amount,
          category,
          scenario,
          tenureMonths: Number(tenureMonths) || 0,
          annualRatePct: Number(annualRatePct) || 0,
          existingEmis: existingEmis || "0",
        },
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setSelected(res.check);
      setGuidelines(res.guidelines);
      setChecks((prev) => [res.check, ...prev]);
      toast.success(
        res.check.verdict === "wait"
          ? "Better to wait 48 hours before buying!"
          : res.check.verdict === "caution"
            ? "Fits tightly — review the guidelines below."
            : "Fits within your safe-to-spend guidelines.",
      );
    } catch {
      toast.error("Could not check purchase right now.");
    } finally {
      setBusy(false);
    }
  }

  function startNegotiation() {
    const sc = NEGOTIATION_SCENARIOS.find((x) => x.id === scenario) ?? NEGOTIATION_SCENARIOS[0]!;
    setShowSim(true);
    setSimTurns([{ role: "seller", text: sc.pitch }]);
  }

  async function sendNegotiationReply() {
    if (!userReply.trim()) return;
    const reply = userReply.trim();
    setUserReply("");
    setSimTurns((prev) => [...prev, { role: "you", text: reply }]);
    setBusy(true);
    try {
      const res = await simulateNegotiationTurn({
        data: { scenario, itemName: itemName || "this purchase", userReply: reply, languageCode: voiceLang },
      });
      if (res.ok) {
        setSimTurns((prev) => [
          ...prev,
          { role: "coach", text: res.coachFeedback },
          { role: "seller", text: res.followUpPitch },
        ]);
      }
    } catch {
      toast.error("Could not reach the coaching simulator.");
    } finally {
      setBusy(false);
    }
  }

  async function setCooldownReminder(check: ImpulseCheckRecord) {
    const in48h = new Date(Date.now() + 48 * 3600_000).toISOString();
    try {
      const res = await createReminder({
        data: {
          title: `48h impulse check: Do I still need ${check.itemName}? (${fmt(check.amountMinor, check.currency)})`,
          remindAt: in48h,
        },
      });
      if (res.ok) {
        toast.success("48-hour cooling-off reminder added!");
        await refresh();
      } else {
        toast.error(res.error);
      }
    } catch {
      toast.error("Could not set reminder.");
    }
  }

  return (
    <div className="space-y-5">
      <div className="fundie-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold text-muted">Describe your purchase or tap Start Voice Session</p>
          <DictateButton
            languageCode={voiceLang}
            label="Start Voice Session"
            onDictated={(text) => {
              const amtMatch = text.match(/([0-9,]+(?:\.\d+)?)/);
              if (amtMatch?.[1]) setAmount(amtMatch[1].replace(/,/g, ""));
              setItemName(text.slice(0, 60));
              toast.success("Voice input ready — review and click Check Purchase.");
            }}
          />
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="What do you want to buy?">
            <TextInput value={itemName} onChange={(e) => setItemName(e.target.value)} placeholder="e.g. Smartphone" />
          </Field>
          <Field label={`Amount (${currency})`}>
            <TextInput value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder="30000" />
          </Field>
          <Field label="Sales Pressure Scenario">
            <Select value={scenario} onChange={(e) => setScenario(e.target.value as NegotiationScenarioId)}>
              {NEGOTIATION_SCENARIOS.map((sc) => (
                <option key={sc.id} value={sc.id}>{sc.title}</option>
              ))}
            </Select>
          </Field>
          <Field label="Category">
            <TextInput value={category} onChange={(e) => setCategory(e.target.value)} placeholder="Electronics" />
          </Field>
        </div>

        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <Field label="EMI Tenure (months, 0 = cash)">
            <TextInput value={tenureMonths} onChange={(e) => setTenureMonths(e.target.value)} inputMode="numeric" placeholder="12" />
          </Field>
          <Field label="Annual Interest Rate (%)">
            <TextInput value={annualRatePct} onChange={(e) => setAnnualRatePct(e.target.value)} inputMode="decimal" placeholder="12" />
          </Field>
          <Field label={`Existing Monthly EMIs (${currency})`}>
            <TextInput value={existingEmis} onChange={(e) => setExistingEmis(e.target.value)} inputMode="decimal" placeholder="0" />
          </Field>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          <Button intent="sun" disabled={busy} onClick={() => void handleCheck()}>
            <Calculator className="size-4" />
            {busy ? "Checking…" : "Check Purchase & Calculate EMI"}
          </Button>
          <Button intent="quiet" onClick={startNegotiation}>
            <MessageCircle className="size-4" /> Practice Negotiation
          </Button>
        </div>
      </div>

      {/* Analysis Result */}
      {selected ? (
        <Card className="fundie-pop-bounce space-y-4 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-display text-2xl font-bold">{selected.itemName}</h3>
                <Badge tone={selected.verdict === "wait" ? "danger" : selected.verdict === "caution" ? "warn" : "good"}>
                  {selected.verdict === "wait" ? "Wait before purchasing" : selected.verdict === "caution" ? "Proceed with caution" : "Fits guidelines"}
                </Badge>
              </div>
              <p className="mt-1 text-sm text-muted">{selected.summary}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <AudioPlayerControls text={selected.summary} languageCode={voiceLang} speaker={speaker} label="Listen" />
              <Button size="sm" intent="quiet" onClick={() => void setCooldownReminder(selected)}>
                <BellPlus className="size-4" /> Set 48h Reminder
              </Button>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border-2 border-line bg-paper p-3.5">
              <p className="text-[11px] font-bold uppercase text-muted">Purchase Amount</p>
              <p className="mt-1 font-display text-2xl font-bold num">{fmt(selected.amountMinor, selected.currency)}</p>
            </div>
            <div className="rounded-2xl border-2 border-line bg-paper p-3.5">
              <p className="text-[11px] font-bold uppercase text-muted">Estimated EMI</p>
              <p className="mt-1 font-display text-2xl font-bold num">
                {selected.emiMinor > 0 ? `${fmt(selected.emiMinor, selected.currency)}/mo` : "Cash"}
              </p>
              {selected.totalInterestMinor > 0 ? (
                <p className="text-[11px] text-muted num">Total interest: {fmt(selected.totalInterestMinor, selected.currency)}</p>
              ) : null}
            </div>
            <div className="rounded-2xl border-2 border-line bg-paper p-3.5">
              <p className="text-[11px] font-bold uppercase text-muted">Affordability Score</p>
              <p className={cn("mt-1 font-display text-2xl font-bold num", selected.affordabilityScore >= 75 ? "text-good" : selected.affordabilityScore >= 55 ? "text-warn" : "text-danger")}>
                {selected.affordabilityScore}/100
              </p>
            </div>
            <div className="rounded-2xl border-2 border-line bg-paper p-3.5">
              <p className="text-[11px] font-bold uppercase text-muted">Impulse Risk Score</p>
              <p className={cn("mt-1 font-display text-2xl font-bold num", selected.impulseRiskScore >= 60 ? "text-danger" : selected.impulseRiskScore >= 35 ? "text-warn" : "text-good")}>
                {selected.impulseRiskScore}/100
              </p>
            </div>
          </div>

          {guidelines.length > 0 ? (
            <div className="grid gap-2.5 sm:grid-cols-3">
              {guidelines.map((g) => (
                <div
                  key={g.label}
                  className={cn(
                    "rounded-2xl border-2 p-3 text-xs",
                    g.status === "green" ? "border-good/35 bg-good-soft/50" : g.status === "yellow" ? "border-warn/35 bg-warn-soft/50" : "border-danger/35 bg-danger/10",
                  )}
                >
                  <div className="flex items-center justify-between gap-2 font-bold">
                    <span>{g.label}</span>
                    <span className="num">{g.value}</span>
                  </div>
                  <p className="mt-1 text-muted">{g.note}</p>
                </div>
              ))}
            </div>
          ) : null}
        </Card>
      ) : null}

      {/* Interactive AI Sales Negotiation Simulator */}
      {showSim ? (
        <Card className="space-y-3 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-xl font-bold">AI Sales Pressure Simulator</h3>
            <Button size="sm" intent="ghost" onClick={() => setShowSim(false)}>Close</Button>
          </div>
          <div className="max-h-72 space-y-2.5 overflow-y-auto rounded-2xl bg-paper p-3">
            {simTurns.map((turn, idx) => (
              <div
                key={idx}
                className={cn(
                  "rounded-2xl px-3.5 py-2.5 text-sm",
                  turn.role === "seller"
                    ? "border border-danger/30 bg-danger/10 text-ink"
                    : turn.role === "coach"
                      ? "border border-good/35 bg-good-soft text-good font-medium"
                      : "ms-auto max-w-[85%] bg-accent text-white",
                )}
              >
                <p className="mb-0.5 text-[10px] font-extrabold uppercase tracking-wider opacity-75">
                  {turn.role === "seller" ? "Sales Pitch" : turn.role === "coach" ? "Money Coach" : "Your Reply"}
                </p>
                <p>{turn.text}</p>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <TextInput
              value={userReply}
              onChange={(e) => setUserReply(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && void sendNegotiationReply()}
              placeholder="Practice saying no — e.g. 'I'll check my budget and decide in 48 hours'"
              className="flex-1"
            />
            <Button intent="lime" disabled={busy || !userReply.trim()} onClick={() => void sendNegotiationReply()}>
              Send Reply
            </Button>
          </div>
        </Card>
      ) : null}

      {/* History */}
      <Card className="p-4">
        <h3 className="font-display text-lg font-bold">Past Purchase Checks ({checks.length})</h3>
        {checks.length === 0 ? (
          <p className="mt-2 text-xs text-muted">No checks yet. Describe a purchase above before you buy!</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {checks.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border-2 border-line/70 bg-paper/60 px-3.5 py-2.5 text-sm">
                <button type="button" onClick={() => setSelected(c)} className="flex flex-1 flex-wrap items-center gap-2 text-start">
                  <span className="font-bold">{c.itemName}</span>
                  <span className="num text-xs text-muted">{fmt(c.amountMinor, c.currency)}</span>
                  <Badge tone={c.verdict === "wait" ? "danger" : c.verdict === "caution" ? "warn" : "good"}>
                    Score {c.affordabilityScore}/100
                  </Badge>
                </button>
                <Button
                  size="icon"
                  intent="ghost"
                  aria-label="Delete check"
                  onClick={async () => {
                    await deleteImpulseCheck({ data: { id: c.id } });
                    setChecks((prev) => prev.filter((x) => x.id !== c.id));
                    if (selected?.id === c.id) setSelected(null);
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
