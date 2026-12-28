import { Award, CreditCard, Plus, Sparkles, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { AudioPlayerControls, DictateButton } from "@/components/life/voice-controls";
import { Badge, Button, Card, Field, Select, TextInput } from "@/components/life/ui";
import {
  addCreditCard,
  deleteCreditCard,
  listCreditCardsAndUsage,
  logCardUsage,
  recommendCard,
} from "@/lib/lifeos/api";
import type { CardRecommendationRow, CardUsageSummary, CreditCardProfile } from "@/lib/lifeos/fin-intel";
import { formatMoney } from "@/lib/lifeos/logic";
import { cn } from "@/lib/utils";

export function BachatSaathiPanel({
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
  const [cards, setCards] = useState<CreditCardProfile[]>([]);
  const [usage, setUsage] = useState<CardUsageSummary[]>([]);
  const [cycleId, setCycleId] = useState("");
  const [showAdd, setShowAdd] = useState(false);
  const [busy, setBusy] = useState(false);

  // Non-sensitive card metadata ONLY (NO card number, CVV, PIN, OTP!)
  const [cardForm, setCardForm] = useState({
    cardName: "",
    issuer: "",
    network: "Visa",
    rewardType: "cashback" as "cashback" | "points",
    defaultRewardPct: "1.5",
    onlinePct: "",
    diningPct: "",
    groceriesPct: "",
    travelPct: "",
    billsPct: "",
    monthlyCap: "1000",
    minSpend: "0",
    annualFee: "0",
    fxFeePct: "3.5",
  });

  // Optimizer query
  const [purchaseDesc, setPurchaseDesc] = useState("");
  const [purchaseAmount, setPurchaseAmount] = useState("");
  const [purchaseCategory, setPurchaseCategory] = useState("");
  const [isIntl, setIsIntl] = useState(false);
  const [result, setResult] = useState<{
    category: string;
    best: CardRecommendationRow | null;
    ranked: CardRecommendationRow[];
    warning: string;
  } | null>(null);

  const fmt = (m: number, cur = currency) => formatMoney(m, cur, locale);

  async function load() {
    try {
      const data = await listCreditCardsAndUsage();
      setCards(data.cards);
      setUsage(data.usage);
      setCycleId(data.cycleId);
    } catch {
      toast.error("Could not load your saved cards.");
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function saveCard() {
    if (!cardForm.cardName.trim()) {
      toast.error("Enter a card nickname (no card number needed).");
      return;
    }
    const categoryRates: Record<string, number> = {};
    if (Number(cardForm.onlinePct) > 0) categoryRates.online = Number(cardForm.onlinePct);
    if (Number(cardForm.diningPct) > 0) categoryRates.dining = Number(cardForm.diningPct);
    if (Number(cardForm.groceriesPct) > 0) categoryRates.groceries = Number(cardForm.groceriesPct);
    if (Number(cardForm.travelPct) > 0) categoryRates.travel = Number(cardForm.travelPct);
    if (Number(cardForm.billsPct) > 0) categoryRates.bills = Number(cardForm.billsPct);

    setBusy(true);
    try {
      const res = await addCreditCard({
        data: {
          cardName: cardForm.cardName,
          issuer: cardForm.issuer,
          network: cardForm.network,
          rewardType: cardForm.rewardType,
          currency,
          annualFee: cardForm.annualFee,
          defaultRewardPct: cardForm.defaultRewardPct,
          categoryRates,
          monthlyCap: cardForm.monthlyCap,
          minSpend: cardForm.minSpend,
          fxFeePct: cardForm.fxFeePct,
        },
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Card reward profile saved (zero card numbers stored).");
      setShowAdd(false);
      setCardForm({ ...cardForm, cardName: "", issuer: "" });
      await load();
    } catch {
      toast.error("Could not save card.");
    } finally {
      setBusy(false);
    }
  }

  async function runOptimize() {
    if (Number(purchaseAmount) <= 0) {
      toast.error("Enter a purchase amount.");
      return;
    }
    setBusy(true);
    try {
      const res = await recommendCard({
        data: {
          description: purchaseDesc,
          amount: purchaseAmount,
          category: purchaseCategory || undefined,
          isInternational: isIntl,
          cycleId,
        },
      });
      if (res.ok) {
        setResult({ category: res.category, best: res.best, ranked: res.ranked, warning: res.warning });
      }
    } catch {
      toast.error("Could not compare cards right now.");
    } finally {
      setBusy(false);
    }
  }

  async function trackUsed(row: CardRecommendationRow) {
    try {
      const res = await logCardUsage({
        data: {
          cardId: row.cardId,
          category: result?.category || "general",
          spend: purchaseAmount,
          description: purchaseDesc || "Tracked purchase",
          cycleId,
        },
      });
      if (res.ok) {
        toast.success(`Logged cashback usage on ${row.cardName}!`);
        await load();
      } else {
        toast.error(res.error);
      }
    } catch {
      toast.error("Could not log usage.");
    }
  }

  const usageMap = new Map(usage.map((u) => [u.cardId, u]));

  return (
    <div className="space-y-5">
      <div className="fundie-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold text-muted">Add your card rules or describe a purchase to compare</p>
          <div className="flex flex-wrap gap-2">
            <DictateButton
              languageCode={voiceLang}
              label="Speak Purchase"
              onDictated={(text) => {
                setPurchaseDesc(text);
                const m = text.match(/([0-9,]+(?:\.\d+)?)/);
                if (m?.[1]) setPurchaseAmount(m[1].replace(/,/g, ""));
              }}
            />
            <Button size="sm" intent="primary" onClick={() => setShowAdd((v) => !v)}>
              <Plus className="size-4" /> Add Card
            </Button>
          </div>
        </div>

        {/* Add Card Form */}
        {showAdd ? (
          <div className="mt-4 space-y-3 rounded-2xl border-2 border-line bg-paper p-4">
            <p className="text-xs font-extrabold uppercase tracking-wider text-muted">
              Add Card Reward Profile (NO card numbers / CVV / PIN)
            </p>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="Card Nickname">
                <TextInput value={cardForm.cardName} onChange={(e) => setCardForm({ ...cardForm, cardName: e.target.value })} placeholder="e.g. Cashback Visa" />
              </Field>
              <Field label="Issuer">
                <TextInput value={cardForm.issuer} onChange={(e) => setCardForm({ ...cardForm, issuer: e.target.value })} placeholder="HDFC / SBI / ICICI" />
              </Field>
              <Field label="Reward Type">
                <Select value={cardForm.rewardType} onChange={(e) => setCardForm({ ...cardForm, rewardType: e.target.value as "cashback" | "points" })}>
                  <option value="cashback">Cashback</option>
                  <option value="points">Reward Points</option>
                </Select>
              </Field>
              <Field label="Base Rate (%)">
                <TextInput value={cardForm.defaultRewardPct} inputMode="decimal" onChange={(e) => setCardForm({ ...cardForm, defaultRewardPct: e.target.value })} />
              </Field>
              <Field label="Online %"><TextInput value={cardForm.onlinePct} inputMode="decimal" placeholder="5" onChange={(e) => setCardForm({ ...cardForm, onlinePct: e.target.value })} /></Field>
              <Field label="Dining %"><TextInput value={cardForm.diningPct} inputMode="decimal" placeholder="4" onChange={(e) => setCardForm({ ...cardForm, diningPct: e.target.value })} /></Field>
              <Field label="Groceries %"><TextInput value={cardForm.groceriesPct} inputMode="decimal" placeholder="3" onChange={(e) => setCardForm({ ...cardForm, groceriesPct: e.target.value })} /></Field>
              <Field label="Travel %"><TextInput value={cardForm.travelPct} inputMode="decimal" placeholder="3" onChange={(e) => setCardForm({ ...cardForm, travelPct: e.target.value })} /></Field>
              <Field label="Bills %"><TextInput value={cardForm.billsPct} inputMode="decimal" placeholder="2" onChange={(e) => setCardForm({ ...cardForm, billsPct: e.target.value })} /></Field>
              <Field label={`Monthly Cap (${currency})`}><TextInput value={cardForm.monthlyCap} inputMode="decimal" onChange={(e) => setCardForm({ ...cardForm, monthlyCap: e.target.value })} /></Field>
              <Field label={`Min Spend (${currency})`}><TextInput value={cardForm.minSpend} inputMode="decimal" onChange={(e) => setCardForm({ ...cardForm, minSpend: e.target.value })} /></Field>
              <Field label="Forex Fee %"><TextInput value={cardForm.fxFeePct} inputMode="decimal" onChange={(e) => setCardForm({ ...cardForm, fxFeePct: e.target.value })} /></Field>
            </div>
            <div className="flex justify-end gap-2">
              <Button size="sm" intent="ghost" onClick={() => setShowAdd(false)}>Cancel</Button>
              <Button size="sm" intent="lime" disabled={busy} onClick={() => void saveCard()}>Save Card Profile</Button>
            </div>
          </div>
        ) : null}

        {/* Optimizer Input */}
        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Describe Purchase">
            <TextInput value={purchaseDesc} onChange={(e) => setPurchaseDesc(e.target.value)} placeholder="Amazon online shopping" />
          </Field>
          <Field label={`Purchase Amount (${currency})`}>
            <TextInput value={purchaseAmount} onChange={(e) => setPurchaseAmount(e.target.value)} inputMode="decimal" placeholder="5000" />
          </Field>
          <Field label="Category (auto-detected if blank)">
            <Select value={purchaseCategory} onChange={(e) => setPurchaseCategory(e.target.value)}>
              <option value="">Auto-detect</option>
              <option value="online">Online Shopping</option>
              <option value="dining">Dining / Food</option>
              <option value="groceries">Groceries</option>
              <option value="travel">Travel</option>
              <option value="fuel">Fuel</option>
              <option value="bills">Bills</option>
              <option value="general">General</option>
            </Select>
          </Field>
          <div className="flex items-end gap-2">
            <label className="flex h-11 cursor-pointer items-center gap-2 rounded-xl border border-line bg-paper px-3 text-xs font-semibold">
              <input type="checkbox" checked={isIntl} onChange={(e) => setIsIntl(e.target.checked)} />
              Intl
            </label>
            <Button intent="primary" className="h-11 flex-1" disabled={busy} onClick={() => void runOptimize()}>
              <Sparkles className="size-4" /> Check Best Card
            </Button>
          </div>
        </div>
      </div>

      {/* Recommendation */}
      {result ? (
        <Card className="fundie-pop-bounce space-y-4 p-5">
          {result.warning ? (
            <p className="rounded-2xl bg-warn-soft px-4 py-2.5 text-sm font-semibold text-warn">{result.warning}</p>
          ) : null}
          {result.best ? (
            <div className="fundie-hero-lime p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#0c3b19]/85">
                    <Award className="size-4" /> Best Card for {result.category}
                  </p>
                  <h3 className="mt-1 font-display text-3xl font-bold">{result.best.cardName}</h3>
                  <p className="text-xs font-semibold opacity-80">{result.best.issuer} · {result.best.appliedRatePct}% · {result.best.verifiedNote}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <AudioPlayerControls
                    text={`Use ${result.best.cardName} for expected cashback of ${fmt(result.best.expectedCashbackMinor)} and effective cost ${fmt(result.best.effectiveCostMinor)}.`}
                    languageCode={voiceLang}
                    speaker={speaker}
                    label="Listen"
                  />
                  <Button size="sm" intent="ink" onClick={() => void trackUsed(result.best!)}>Track Cashback</Button>
                </div>
              </div>
              <div className="mt-4 grid gap-2 sm:grid-cols-3">
                <div className="rounded-2xl bg-white/60 px-3.5 py-2.5">
                  <p className="text-[10px] font-extrabold uppercase">Expected Savings</p>
                  <p className="font-display text-2xl font-bold num">{fmt(result.best.effectiveSavingsMinor)}</p>
                </div>
                <div className="rounded-2xl bg-white/60 px-3.5 py-2.5">
                  <p className="text-[10px] font-extrabold uppercase">Effective Cost</p>
                  <p className="font-display text-2xl font-bold num">{fmt(result.best.effectiveCostMinor)}</p>
                </div>
                <div className="rounded-2xl bg-white/60 px-3.5 py-2.5">
                  <p className="text-[10px] font-extrabold uppercase">Remaining Cap</p>
                  <p className="font-display text-2xl font-bold num">
                    {result.best.remainingCapMinor === null ? "No cap" : fmt(result.best.remainingCapMinor)}
                  </p>
                </div>
              </div>
            </div>
          ) : null}

          {result.ranked.length > 1 ? (
            <div className="space-y-2">
              <p className="text-xs font-extrabold uppercase tracking-wider text-muted">Compare Cards</p>
              {result.ranked.map((r, i) => (
                <div
                  key={r.cardId}
                  className={cn(
                    "flex flex-wrap items-center justify-between gap-2 rounded-2xl border-2 px-4 py-3 text-sm",
                    i === 0 ? "border-good/50 bg-good-soft/40" : "border-line bg-paper/60",
                  )}
                >
                  <div>
                    <p className="font-bold">{r.cardName} <span className="text-xs font-medium text-muted">({r.appliedRatePct}%)</span></p>
                    <p className="text-xs text-muted">{r.capReached ? "Monthly limit reached" : !r.meetsMinSpend ? "Below minimum spend" : r.verifiedNote}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="num font-bold text-good">+{fmt(r.effectiveSavingsMinor)}</span>
                    <Button size="sm" intent="quiet" onClick={() => void trackUsed(r)}>Track</Button>
                  </div>
                </div>
              ))}
            </div>
          ) : null}
        </Card>
      ) : null}

      {/* Saved Cards & Monthly Cashback Tracker */}
      <Card className="p-4">
        <h3 className="font-display text-lg font-bold">Your Saved Cards ({cards.length}) · {cycleId}</h3>
        {cards.length === 0 ? (
          <p className="mt-2 text-xs text-muted">No cards added yet. Click <strong>Add Card</strong> above to enter your reward rates.</p>
        ) : (
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {cards.map((c) => {
              const u = usageMap.get(c.id);
              const earned = u?.monthCashbackMinor ?? 0;
              const capPct = c.monthlyCapMinor > 0 ? Math.min(100, Math.round((earned / c.monthlyCapMinor) * 100)) : 0;
              return (
                <div key={c.id} className="rounded-2xl border-2 border-line bg-paper/70 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-display text-lg font-bold">{c.cardName}</p>
                      <p className="text-xs text-muted">{c.issuer} · Base {c.defaultRewardPct}% · {c.rewardType}</p>
                    </div>
                    <Button
                      size="icon"
                      intent="ghost"
                      aria-label="Delete card"
                      onClick={async () => {
                        await deleteCreditCard({ data: { id: c.id } });
                        setCards((prev) => prev.filter((x) => x.id !== c.id));
                      }}
                    >
                      <Trash2 className="size-4 text-muted hover:text-danger" />
                    </Button>
                  </div>
                  <div className="mt-3 flex items-center justify-between text-xs font-semibold">
                    <span>Month Cashback: <span className="num text-good">{fmt(earned, c.currency)}</span></span>
                    {c.monthlyCapMinor > 0 ? (
                      <Badge tone={capPct >= 100 ? "danger" : capPct >= 80 ? "warn" : "neutral"} className="num">
                        {capPct}% of {fmt(c.monthlyCapMinor, c.currency)}
                      </Badge>
                    ) : null}
                  </div>
                  {c.monthlyCapMinor > 0 ? (
                    <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-line">
                      <div
                        className={cn("h-full rounded-full", capPct >= 100 ? "bg-danger" : capPct >= 80 ? "bg-warn" : "bg-good")}
                        style={{ width: `${capPct}%` }}
                      />
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}
