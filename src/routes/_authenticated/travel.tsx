import { createFileRoute } from "@tanstack/react-router";
import { ConfirmButton } from "@/components/life/confirm-action";
import { Check, Plane } from "lucide-react";
import { useState } from "react";
import { SectionIntro } from "@/components/life/section-intro";
import { Badge, Button, DoneCheck, Field, Sample, TextArea, TextInput } from "@/components/life/ui";
import { useI18n } from "@/components/life/i18n-provider";
import { createTrip, createTripItem, deleteTrip, deleteTripItem, toggleTripItem, updateTrip } from "@/lib/lifeos/api";
import { formatMoney } from "@/lib/lifeos/logic";
import { commit, useLife } from "@/lib/lifeos/store";
import type { Trip } from "@/lib/lifeos/types";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/travel")({ component: TravelPage });

function TravelPage() {
  const ws = useLife((s) => s.ws);
  const { t } = useI18n();
  const [form, setForm] = useState({ title: "", destination: "", startsOn: "", endsOn: "", budget: "", notes: "" });
  const [openId, setOpenId] = useState<number | null>(null);
  const [item, setItem] = useState({ title: "", kind: "packing" });
  const [optTripDone, setOptTripDone] = useState<Record<number, boolean>>({});

  if (!ws) return null;


  return (
    <div>
      <SectionIntro
        icon={Plane}
        badge="Trip Planner"
        title={t("travel.title")}
        description="Plan upcoming trips in one place with dates, budgets, packing checklists, daily itineraries, and travel document lists."
        tone="coral"
      />
      <form
        className="grid gap-3 rounded-2xl bg-card p-5 shadow-card md:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          void commit(() => createTrip({ data: { ...form, currency: ws.profile.currency } }), "Trip added").then((ok) => {
            if (ok) setForm({ title: "", destination: "", startsOn: "", endsOn: "", budget: "", notes: "" });
          });
        }}
      >
        <Field label="Trip"><TextInput value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></Field>
        <Field label="Destination"><TextInput value={form.destination} onChange={(e) => setForm({ ...form, destination: e.target.value })} /></Field>
        <Field label="Starts"><TextInput type="date" value={form.startsOn} onChange={(e) => setForm({ ...form, startsOn: e.target.value })} /></Field>
        <Field label="Ends"><TextInput type="date" value={form.endsOn} onChange={(e) => setForm({ ...form, endsOn: e.target.value })} /></Field>
        <Field label="Budget"><TextInput value={form.budget} onChange={(e) => setForm({ ...form, budget: e.target.value })} /></Field>
        <Field label="Notes"><TextArea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="min-h-20" /></Field>
        <Button type="submit" intent="primary" className="w-fit">Create trip</Button>
      </form>

      <ul className="stagger mt-5 space-y-3">
        {ws.trips.map((t) => {
          const done = t.id in optTripDone ? optTripDone[t.id] : t.status === "done";
          const toggleDone = () => {
            const next = !done;
            setOptTripDone((m) => ({ ...m, [t.id]: next }));
            void commit(() =>
              updateTrip({
                data: {
                  id: t.id,
                  title: t.title,
                  destination: t.destination,
                  startsOn: t.startsOn,
                  endsOn: t.endsOn,
                  budget: String(t.currency === "JPY" ? t.budgetMinor : t.budgetMinor / 100),
                  notes: t.notes,
                  status: next ? "done" : "planning",
                  currency: t.currency,
                },
              }),
            ).finally(() => setOptTripDone((m) => { const c = { ...m }; delete c[t.id]; return c; }));
          };
          return (
            <li
              key={t.id}
              className={cn(
                "rounded-2xl bg-card p-5 shadow-card transition-[background-color,box-shadow] duration-300",
                done && "is-done-card",
              )}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <DoneCheck checked={done} onToggle={toggleDone} label={done ? "Reopen trip" : "Mark trip done"} className="mt-1" />
                  <button type="button" className="text-start" onClick={() => setOpenId(openId === t.id ? null : t.id)}>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className={cn("font-display text-2xl", done && "text-good line-through decoration-good/60")}>{t.title}</h2>
                      {done ? <Badge tone="good"><Check className="size-3" />Done</Badge> : null}
                      <Sample source={t.source} />
                    </div>
                    <p className="text-sm text-muted">
                      {t.destination || "Destination not set"} · {t.startsOn || "?"} – {t.endsOn || "?"} · budget {formatMoney(t.budgetMinor, t.currency, ws.profile.locale)}
                    </p>
                  </button>
                </div>
                <div className="flex gap-2">
                  <Button size="sm" intent={done ? "ghost" : "quiet"} className={cn(done ? "bg-good-soft text-good" : "hover:bg-good-soft hover:text-good")} onClick={toggleDone}>
                    {done ? "Reopen" : "Mark done"}
                  </Button>
                <ConfirmButton size="sm" intent="ghost" className="hover:bg-danger/10 hover:text-danger" confirmTitle="Delete trip?" onConfirm={() => commit(() => deleteTrip({ data: { id: t.id } }), "Trip deleted")}>
                    Delete
                </ConfirmButton>
                </div>
              </div>
              <p className="mt-2 ps-9 text-xs text-warn">Nothing is booked.</p>
              {openId === t.id ? <TripBody trip={t} item={item} setItem={setItem} /> : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function TripBody({ trip, item, setItem }: { trip: Trip; item: { title: string; kind: string }; setItem: (v: { title: string; kind: string }) => void }) {
  const [optItems, setOptItems] = useState<Record<number, boolean>>({});
  return (
    <div className="mt-4 border-t border-line/60 pt-3 ps-9">
      {trip.notes ? <p className="whitespace-pre-wrap text-sm text-muted">{trip.notes}</p> : null}
      <ul className="mt-3 space-y-2">
        {trip.items.map((it) => {
          const checked = it.id in optItems ? optItems[it.id] : it.done;
          return (
            <li key={it.id} className={cn("flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-sm transition-colors", checked ? "bg-good-soft/65 text-good" : "bg-paper/60")}>
              <DoneCheck
                size="sm"
                checked={checked}
                label={it.title}
                onToggle={() => {
                  const next = !checked;
                  setOptItems((m) => ({ ...m, [it.id]: next }));
                  void commit(() => toggleTripItem({ data: { id: it.id, done: next } }))
                    .finally(() => setOptItems((m) => { const c = { ...m }; delete c[it.id]; return c; }));
                }}
              />
              <Badge>{it.kind}</Badge>
              <span className={cn("flex-1", checked && "line-through decoration-good/60")}>{it.title}</span>
              <button type="button" className="text-xs text-muted hover:text-danger" onClick={() => void commit(() => deleteTripItem({ data: { id: it.id } }))}>
                Remove
              </button>
            </li>
          );
        })}
      </ul>
      <form className="mt-3 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); void commit(() => createTripItem({ data: { tripId: trip.id, kind: item.kind, title: item.title } }), "Added").then((ok) => ok && setItem({ ...item, title: "" })); }}>
        <select value={item.kind} onChange={(e) => setItem({ ...item, kind: e.target.value })} className="h-11 rounded-xl border border-line bg-paper px-3 text-sm">
          <option value="packing">Packing</option>
          <option value="itinerary">Itinerary</option>
          <option value="document">Document to bring</option>
        </select>
        <TextInput value={item.title} onChange={(e) => setItem({ ...item, title: e.target.value })} placeholder="Item" className="max-w-xs" />
        <Button type="submit" intent="quiet">Add</Button>
      </form>
    </div>
  );
}
