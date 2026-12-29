import { createFileRoute, Link, Navigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Badge, Button, Card, PageHead, TextInput } from "@/components/life/ui";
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

  const dash = data.aiDashboard;

  return (
    <div className="space-y-6">
      <PageHead title="Admin" lede="Aggregated counts and developer AI telemetry only. Other people's notes, money, and documents are never shown here." />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="People" value={String(data.users)} />
        <Stat label="New in 7 days" value={String(data.newUsers)} />
        <Stat label="Active sessions" value={String(data.activeSessions)} />
        <Stat label="Finished onboarding" value={String(data.onboarded)} />
        <Stat label="Assistant calls, 7 days" value={String(data.aiCalls)} />
        <Stat label="Automation errors, 7 days" value={String(data.automationErrors)} />
        <Stat label="Database" value={data.database} />
        <Stat label="AI Gateway" value={data.aiAvailable ? "Connected" : "Awaiting key"} />
      </div>

      {/* Developer-only AI Usage & Cost Dashboard (§15) */}
      <Card className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-2xl">AI Usage & Cost Dashboard (30d)</h2>
            <p className="text-xs text-muted">Developer/admin-only telemetry — zero sensitive prompt or personal content stored.</p>
          </div>
          <div className="flex gap-2">
            <Badge tone={data.aiAvailable ? "good" : "warn"}>Core API: {data.aiAvailable ? "ready" : "not configured"}</Badge>
            <Badge tone={data.voiceAgentsAvailable ? "good" : "neutral"}>Voice Agents: {data.voiceAgentsAvailable ? "ready" : "optional"}</Badge>
          </div>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="Requests (30d / today)" value={`${dash.requests30d} / ${dash.requestsToday}`} />
          <Stat label="Tokens (in / out)" value={`${dash.inputTokens30d.toLocaleString()} / ${dash.outputTokens30d.toLocaleString()}`} />
          <Stat label="Audio sec / TTS chars" value={`${Math.round(dash.audioSeconds30d)}s / ${dash.charsGenerated30d.toLocaleString()}`} />
          <Stat label="Doc pages / Errors" value={`${dash.docPages30d} / ${dash.errors30d}`} />
          <Stat label="Est. cost today" value={`₹${dash.estimatedCostInrToday.toFixed(4)}`} />
          <Stat label="Est. cost 30d" value={`₹${dash.estimatedCostInr30d.toFixed(4)}`} />
        </div>

        <div className="mt-4">
          <h3 className="text-xs font-medium uppercase tracking-[0.14em] text-muted">Active Model Routing Config</h3>
          <div className="mt-2 grid gap-2 text-xs sm:grid-cols-2 lg:grid-cols-3">
            {Object.entries(dash.models).map(([k, v]) => (
              <div key={k} className="flex items-center justify-between rounded-lg bg-paper px-3 py-1.5">
                <span className="text-muted">{k}</span>
                <code className="font-mono text-[11px] text-ink">{v}</code>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <h3 className="mb-2 text-xs font-medium uppercase tracking-[0.14em] text-muted">Breakdown by Model & Feature</h3>
          {dash.byModel.length === 0 ? (
            <p className="text-xs text-muted">No telemetry recorded yet.</p>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-line text-muted">
                <tr>
                  <th className="py-2 pr-3">Model</th>
                  <th className="py-2 pr-3">Feature</th>
                  <th className="py-2 pr-3">Requests</th>
                  <th className="py-2 pr-3">In/Out Tokens</th>
                  <th className="py-2 pr-3">Est. Cost</th>
                  <th className="py-2">Errors</th>
                </tr>
              </thead>
              <tbody>
                {dash.byModel.map((row) => (
                  <tr key={`${row.modelId}:${row.feature}`} className="border-b border-line/50">
                    <td className="py-2 pr-3 font-mono">{row.modelId}</td>
                    <td className="py-2 pr-3">{row.feature}</td>
                    <td className="num py-2 pr-3">{row.requests}</td>
                    <td className="num py-2 pr-3">{row.inputTokens.toLocaleString()} / {row.outputTokens.toLocaleString()}</td>
                    <td className="num py-2 pr-3">₹{row.costInr.toFixed(4)}</td>
                    <td className="num py-2">{row.errors}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </Card>

      <div>
        <h2 className="mb-2 font-display text-2xl">Plans in use</h2>
        <ul className="text-sm">{data.byPlan.map((p) => <li key={p.planId}>{p.planId}: {p.n}</li>)}</ul>
      </div>

      <div>
        <h2 className="mb-2 font-display text-2xl">Plan limits</h2>
        <div className="space-y-3">
          {data.plans.map((plan) => (
            <form key={plan.id} className="grid grid-cols-2 gap-2 rounded-2xl bg-card p-4 shadow-card sm:grid-cols-3 lg:grid-cols-6" onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              void commit(() => updatePlanLimits({
                data: {
                  id: plan.id,
                  aiDaily: plan.aiDaily,
                  memoryLimit: Number(f.get("mem")),
                  automationLimit: Number(f.get("auto")),
                  docLimit: Number(f.get("doc")),
                  taskLimit: Number(f.get("task")),
                },
              }), "Limits updated");
            }}>
              <p className="col-span-2 font-medium sm:col-span-3 lg:col-span-6">{plan.name}</p>
              <div className="flex h-10 items-center rounded-xl border border-line bg-paper px-3 text-xs font-medium text-muted" aria-label="Assistant limit">
                Assistant: Unlimited
              </div>
              <TextInput name="mem" defaultValue={plan.memoryLimit} aria-label="Memory limit" />
              <TextInput name="auto" defaultValue={plan.automationLimit} aria-label="Automation limit" />
              <TextInput name="doc" defaultValue={plan.docLimit} aria-label="Document limit" />
              <TextInput name="task" defaultValue={plan.taskLimit} aria-label="Task limit" />
              <Button type="submit" size="sm">Save</Button>
            </form>
          ))}
        </div>
      </div>

      <div>
        <h2 className="mb-2 font-display text-2xl">Support</h2>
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
      </div>

      <Link to="/home" className="inline-block text-sm text-accent">Back home</Link>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return <div className="rounded-2xl bg-card p-4 shadow-card"><p className="text-xs text-muted">{label}</p><p className="num mt-1 font-display text-xl">{value}</p></div>;
}
