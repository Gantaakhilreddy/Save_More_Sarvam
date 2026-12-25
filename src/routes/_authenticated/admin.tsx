import { createFileRoute, Link, Navigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Button, PageHead, TextInput } from "@/components/life/ui";
import { loadAdmin, setSupportStatus, updatePlanLimits } from "@/lib/lifeos/api";
import { commit, useLife } from "@/lib/lifeos/store";

export const Route = createFileRoute("/_authenticated/admin")({ component: AdminPage });

type Admin = Awaited<ReturnType<typeof loadAdmin>>;

function AdminPage() {
  const ws = useLife((s) => s.ws);
  const [data, setData] = useState<Admin | null>(null);
  useEffect(() => {
    void loadAdmin().then(setData).catch(() => setData({ ok: false, error: "Could not load admin." }));
  }, []);
  if (!ws) return null;
  if (!ws.profile.isAdmin) return <Navigate to="/home" />;
  if (!data) return <p className="text-muted">Loading admin…</p>;
  if (!data.ok) return <p className="text-danger">{data.error}</p>;

  return (
    <div>
      <PageHead title="Admin" lede="Counts only. Other people's notes, money, and documents are not shown here." />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="People" value={String(data.users)} />
        <Stat label="New in 7 days" value={String(data.newUsers)} />
        <Stat label="Active sessions" value={String(data.activeSessions)} />
        <Stat label="Finished onboarding" value={String(data.onboarded)} />
        <Stat label="Assistant calls, 7 days" value={String(data.aiCalls)} />
        <Stat label="Automation errors, 7 days" value={String(data.automationErrors)} />
        <Stat label="Database" value={data.database} />
        <Stat label="Assistant" value={data.aiAvailable ? "Available" : "Unavailable"} />
      </div>
      <h2 className="mb-2 mt-8 font-display text-2xl">Plans in use</h2>
      <ul className="text-sm">{data.byPlan.map((p) => <li key={p.planId}>{p.planId}: {p.n}</li>)}</ul>
      <h2 className="mb-2 mt-8 font-display text-2xl">Plan limits</h2>
      <div className="space-y-3">
        {data.plans.map((plan) => (
          <form key={plan.id} className="grid gap-2 rounded-2xl bg-card p-4 shadow-card md:grid-cols-6" onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            void commit(() => updatePlanLimits({
              data: {
                id: plan.id,
                aiDaily: Number(f.get("ai")),
                memoryLimit: Number(f.get("mem")),
                automationLimit: Number(f.get("auto")),
                docLimit: Number(f.get("doc")),
                taskLimit: Number(f.get("task")),
              },
            }), "Limits updated");
          }}>
            <p className="font-medium md:col-span-6">{plan.name}</p>
            <TextInput name="ai" defaultValue={plan.aiDaily} aria-label="Assistant limit" />
            <TextInput name="mem" defaultValue={plan.memoryLimit} aria-label="Memory limit" />
            <TextInput name="auto" defaultValue={plan.automationLimit} aria-label="Automation limit" />
            <TextInput name="doc" defaultValue={plan.docLimit} aria-label="Document limit" />
            <TextInput name="task" defaultValue={plan.taskLimit} aria-label="Task limit" />
            <Button type="submit" size="sm">Save</Button>
          </form>
        ))}
      </div>
      <h2 className="mb-2 mt-8 font-display text-2xl">Support</h2>
      <ul className="space-y-3">
        {data.support.length === 0 ? <li className="text-sm text-muted">No requests.</li> : null}
        {data.support.map((s) => (
          <li key={s.id} className="rounded-2xl bg-card p-4 text-sm shadow-card">
            <p className="font-medium">{s.subject} · {s.status}</p>
            <p className="text-muted">{s.email}</p>
            <p className="mt-2">{s.body}</p>
            <Button size="sm" className="mt-2" intent="quiet" onClick={() => void setSupportStatus({ data: { id: s.id, status: s.status === "open" ? "closed" : "open" } }).then(() => loadAdmin().then(setData))}>
              {s.status === "open" ? "Close" : "Reopen"}
            </Button>
          </li>
        ))}
      </ul>
      <Link to="/home" className="mt-6 inline-block text-sm text-accent">Back home</Link>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return <div className="rounded-2xl bg-card p-4 shadow-card"><p className="text-xs text-muted">{label}</p><p className="num mt-1 font-display text-2xl">{value}</p></div>;
}
