import { createFileRoute } from "@tanstack/react-router";
import {
  Bell,
  CalendarPlus,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  Loader2,
  Mail,
  Play,
  Sparkles,
  Trash2,
  Workflow,
  XCircle,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { useI18n } from "@/components/life/i18n-provider";
import { Badge, Button, Card, Empty, Field, PageHead, TextArea, TextInput } from "@/components/life/ui";
import {
  approveAndRunWorkflow,
  deleteWorkflow,
  listWorkflows,
  planCoworkWorkflow,
} from "@/lib/lifeos/api";
import { useLife } from "@/lib/lifeos/store";
import type { WorkflowRecord, WorkflowStep } from "@/lib/lifeos/studio-agents.server";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/cowork")({ component: CoworkPage });

const STEP_ICONS: Record<WorkflowStep["tool"], typeof ClipboardCheck> = {
  create_task: ClipboardCheck,
  create_reminder: Bell,
  save_memory: FileText,
  create_event: CalendarPlus,
  draft_email: Mail,
};

const TEMPLATES = [
  "Prepare for my monthly budget review and remind me to pay upcoming bills",
  "Plan a 2-day work trip including packing note, calendar block, and follow-up email draft",
  "Organize next week's project milestone tasks, checklist note, and review reminder",
];

function CoworkPage() {
  const refresh = useLife((s) => s.refresh);
  const { t } = useI18n();
  const [workflows, setWorkflows] = useState<WorkflowRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [title, setTitle] = useState("");
  const [goal, setGoal] = useState("");
  const [planning, setPlanning] = useState(false);
  const [runningId, setRunningId] = useState<number | null>(null);
  const [enabledMap, setEnabledMap] = useState<Record<number, Set<string>>>({});

  const load = useCallback(async () => {
    try {
      const list = await listWorkflows();
      setWorkflows(list);
      const nextMap: Record<number, Set<string>> = {};
      for (const wf of list) {
        nextMap[wf.id] = new Set(wf.steps.filter((s) => s.enabled).map((s) => s.id));
      }
      setEnabledMap(nextMap);
    } catch {
      toast.error("Could not load Cowork workflows.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function handlePlan(e: React.FormEvent) {
    e.preventDefault();
    if (!goal.trim() || planning) return;
    setPlanning(true);
    try {
      const res = await planCoworkWorkflow({ data: { title: title.trim() || undefined, goal: goal.trim() } });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Workflow planned — review steps below and approve to execute.");
      setTitle("");
      setGoal("");
      await load();
    } finally {
      setPlanning(false);
    }
  }

  function toggleStep(wfId: number, stepId: string) {
    setEnabledMap((prev) => {
      const next = new Set(prev[wfId] ?? []);
      if (next.has(stepId)) next.delete(stepId);
      else next.add(stepId);
      return { ...prev, [wfId]: next };
    });
  }

  async function handleApprove(wf: WorkflowRecord) {
    setRunningId(wf.id);
    try {
      const enabledIds = [...(enabledMap[wf.id] ?? wf.steps.map((s) => s.id))];
      const res = await approveAndRunWorkflow({ data: { id: wf.id, enabledIds } });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`Executed ${res.succeeded} step(s)${res.failed ? `, ${res.failed} failed` : ""}`);
      await Promise.all([load(), refresh()]);
    } finally {
      setRunningId(null);
    }
  }

  return (
    <div className="space-y-6">
      <PageHead
        title={t("nav.cowork")}
        lede="Autonomous multi-step AI agents that plan and execute real LifeOS tasks, reminders, events, notes, and email drafts — always with your approval."
      />

      <Card className="space-y-4">
        <div className="flex items-center gap-2">
          <Workflow className="size-5 text-accent" />
          <h2 className="font-display text-xl">Plan a New Agent Workflow</h2>
        </div>
        <form className="space-y-3" onSubmit={(e) => void handlePlan(e)}>
          <Field label="Workflow title (optional)">
            <TextInput value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Monthly Finance Close" />
          </Field>
          <Field label="Describe the outcome you want Cowork to execute">
            <TextArea
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              placeholder="Example: Create 3 tasks to prepare my tax folder, save a checklist note, remind me Friday evening, and draft an email to my accountant."
              className="min-h-24"
              required
            />
          </Field>
          <div className="flex flex-wrap gap-1.5">
            {TEMPLATES.map((tpl) => (
              <button
                key={tpl}
                type="button"
                onClick={() => setGoal(tpl)}
                className="rounded-full border border-line bg-paper px-3 py-1 text-xs text-muted transition-colors hover:border-accent hover:text-ink"
              >
                {tpl.slice(0, 48)}…
              </button>
            ))}
          </div>
          <Button intent="primary" type="submit" disabled={!goal.trim() || planning}>
            {planning ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
            {planning ? "Planning steps…" : "Plan Workflow"}
          </Button>
        </form>
      </Card>

      <div className="space-y-4">
        {loading ? (
          <Card><p className="text-sm text-muted">{t("common.loading")}</p></Card>
        ) : workflows.length === 0 ? (
          <Empty
            title="No workflows yet"
            body="Describe any multi-step goal above. Cowork breaks it into executable LifeOS actions that wait for your explicit approval before running."
          />
        ) : (
          workflows.map((wf) => {
            const selected = enabledMap[wf.id] ?? new Set(wf.steps.map((s) => s.id));
            const isCompleted = wf.status === "completed";
            return (
              <Card key={wf.id} className={cn("space-y-3 transition-colors", isCompleted && "border-good/30 bg-good-soft/20")}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-display text-xl">{wf.title}</h3>
                      <Badge tone={isCompleted ? "good" : wf.status === "running" ? "accent" : "warn"}>
                        {isCompleted ? <><CheckCircle2 className="size-3" /> Completed</> : wf.status.replace("_", " ")}
                      </Badge>
                    </div>
                    <p className="mt-1 text-xs text-muted">{wf.goal}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    {!isCompleted ? (
                      <Button
                        size="sm"
                        intent="primary"
                        disabled={runningId === wf.id || selected.size === 0}
                        onClick={() => void handleApprove(wf)}
                      >
                        {runningId === wf.id ? <Loader2 className="size-3.5 animate-spin" /> : <Play className="size-3.5" />}
                        Approve & Execute ({selected.size})
                      </Button>
                    ) : null}
                    <Button
                      size="icon"
                      intent="ghost"
                      aria-label="Delete workflow"
                      onClick={() => void deleteWorkflow({ data: { id: wf.id } }).then(() => load())}
                    >
                      <Trash2 className="size-4 text-muted hover:text-danger" />
                    </Button>
                  </div>
                </div>

                <ul className="space-y-2">
                  {wf.steps.map((step) => {
                    const Icon = STEP_ICONS[step.tool] || ClipboardCheck;
                    const checked = selected.has(step.id);
                    return (
                      <li
                        key={step.id}
                        className={cn(
                          "flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-paper/70 px-3 py-2.5 text-xs transition-colors",
                          step.status === "done" && "border-good/30 bg-good-soft/40",
                        )}
                      >
                        <div className="flex items-center gap-2.5">
                          {!isCompleted ? (
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleStep(wf.id, step.id)}
                              className="accent-accent"
                            />
                          ) : step.status === "done" ? (
                            <CheckCircle2 className="size-4 text-good" />
                          ) : (
                            <XCircle className="size-4 text-muted" />
                          )}
                          <Icon className="size-3.5 text-accent" />
                          <div>
                            <p className="font-medium text-ink">{step.title}</p>
                            <p className="text-[11px] text-muted">{step.tool}{step.result ? ` · ${step.result}` : ""}</p>
                          </div>
                        </div>
                        <Badge tone={step.status === "done" ? "good" : step.status === "error" ? "warn" : "neutral"}>
                          {step.status}
                        </Badge>
                      </li>
                    );
                  })}
                </ul>
              </Card>
            );
          })
        )}
      </div>
    </div>
  );
}
