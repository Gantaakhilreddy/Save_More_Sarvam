import { createFileRoute } from "@tanstack/react-router";
import { ConfirmButton } from "@/components/life/confirm-action";
import { Check, Sparkles, Target } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { SectionIntro } from "@/components/life/section-intro";
import { Badge, Button, DoneCheck, Field, Sample, TextArea, TextInput } from "@/components/life/ui";
import { useI18n } from "@/components/life/i18n-provider";
import { createGoal, createHabit, deleteGoal, deleteHabit, deleteMilestone, draftRoadmap, saveRoadmap, toggleHabit, toggleMilestone, updateGoal } from "@/lib/lifeos/api";
import { habitStreak, todayKey } from "@/lib/lifeos/logic";
import { commit, useLife } from "@/lib/lifeos/store";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/goals")({ component: GoalsPage });

function GoalsPage() {
  const ws = useLife((s) => s.ws);
  const { t } = useI18n();
  const [title, setTitle] = useState("");
  const [details, setDetails] = useState("");
  const [deadline, setDeadline] = useState("");
  const [habit, setHabit] = useState("");
  const [draft, setDraft] = useState<{ goalId: number; milestones: { title: string; dueOn: string | null }[] } | null>(null);
  const [draftingId, setDraftingId] = useState<number | null>(null);
  const [optMilestone, setOptMilestone] = useState<Record<number, boolean>>({});
  const [optGoal, setOptGoal] = useState<Record<number, boolean>>({});
  const [optHabit, setOptHabit] = useState<Record<number, boolean>>({});

  if (!ws) return null;
  const today = todayKey(ws.profile.timezone);


  return (
    <div>
      <SectionIntro
        icon={Target}
        badge="Goals & Streaks"
        title={t("goals.title")}
        description="Set personal milestones, draft step-by-step roadmaps with AI, and track daily habits with green completion animations and streak counters."
        tone="lime"
      />
      <form
        className="grid gap-3 rounded-2xl bg-card p-5 shadow-card"
        onSubmit={(e) => {
          e.preventDefault();
          void commit(() => createGoal({ data: { title, details, deadline: deadline || null } }), "Goal added").then((ok) => {
            if (ok) { setTitle(""); setDetails(""); setDeadline(""); }
          });
        }}
      >
        <Field label="Goal"><TextInput value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Run a 5K" /></Field>
        <Field label="Why it matters"><TextArea value={details} onChange={(e) => setDetails(e.target.value)} className="min-h-20" /></Field>
        <Field label="Deadline"><TextInput type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} /></Field>
        <Button type="submit" intent="primary" className="w-fit">Add goal</Button>
      </form>

      <ul className="stagger mt-5 space-y-4">
        {ws.goals.map((g) => {
          const isGoalDone = g.id in optGoal ? optGoal[g.id] : g.status === "done";
          return (
            <li
              key={g.id}
              className={cn(
                "rounded-2xl bg-card p-5 shadow-card transition-[background-color,box-shadow] duration-300",
                isGoalDone && "is-done-card",
              )}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <DoneCheck
                    checked={isGoalDone}
                    label={isGoalDone ? "Reopen goal" : "Mark goal done"}
                    className="mt-1"
                    onToggle={() => {
                      const next = !isGoalDone;
                      setOptGoal((m) => ({ ...m, [g.id]: next }));
                      void commit(() =>
                        updateGoal({
                          data: {
                            id: g.id,
                            title: g.title,
                            details: g.details,
                            deadline: g.deadline,
                            status: next ? "done" : "active",
                            progress: next ? 100 : g.progress,
                          },
                        }),
                      ).finally(() => setOptGoal((m) => { const c = { ...m }; delete c[g.id]; return c; }));
                    }}
                  />
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className={cn("font-display text-2xl transition-colors", isGoalDone && "text-good line-through decoration-good/60")}>
                        {g.title}
                      </h2>
                      {isGoalDone ? <Badge tone="good"><Check className="size-3" />Completed</Badge> : null}
                      <Sample source={g.source} />
                    </div>
                    {g.details ? <p className="mt-0.5 text-sm text-muted">{g.details}</p> : null}
                    <p className="num mt-1 text-xs font-medium text-muted">
                      {isGoalDone ? 100 : g.progress}%{g.deadline ? ` · due ${g.deadline}` : ""}
                    </p>
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    intent="quiet"
                    disabled={draftingId === g.id}
                    onClick={() => {
                      setDraftingId(g.id);
                      void draftRoadmap({ data: { title: g.title, details: g.details, deadline: g.deadline } })
                        .then((res) => {
                          if (!res.ok) toast.error(res.error);
                          else setDraft({ goalId: g.id, milestones: res.milestones });
                        })
                        .finally(() => setDraftingId(null));
                    }}
                  >
                    <Sparkles className="size-3.5 text-accent" />
                    {draftingId === g.id ? "Drafting…" : "Draft roadmap"}
                  </Button>
                  <ConfirmButton size="sm" intent="ghost" className="hover:bg-danger/10 hover:text-danger" confirmTitle="Delete goal?" onConfirm={() => commit(() => deleteGoal({ data: { id: g.id } }), "Goal deleted")}>
                    Delete
                  </ConfirmButton>
                </div>
              </div>

              <div className="mt-4 h-2 overflow-hidden rounded-full bg-line">
                <div
                  className={cn("h-full rounded-full transition-[width,background-color] duration-500 ease-out", isGoalDone || g.progress >= 100 ? "bg-good" : "bg-good/85")}
                  style={{ width: `${isGoalDone ? 100 : g.progress}%` }}
                />
              </div>

              {g.milestones.length ? (
                <ul className="mt-4 space-y-2">
                  {g.milestones.map((m) => {
                    const mDone = m.id in optMilestone ? optMilestone[m.id] : m.done;
                    return (
                      <li key={m.id} className={cn("flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-sm transition-colors", mDone ? "bg-good-soft/65 text-good" : "bg-paper/60")}>
                        <DoneCheck
                          size="sm"
                          checked={mDone}
                          label={m.title}
                          onToggle={() => {
                            const next = !mDone;
                            setOptMilestone((s) => ({ ...s, [m.id]: next }));
                            void commit(() => toggleMilestone({ data: { id: m.id, done: next } }))
                              .finally(() => setOptMilestone((s) => { const c = { ...s }; delete c[m.id]; return c; }));
                          }}
                        />
                        <span className={cn("flex-1", mDone && "line-through decoration-good/60")}>
                          {m.title}{m.dueOn ? <span className="num text-xs opacity-75"> · {m.dueOn}</span> : null}
                        </span>
                        <button type="button" className="text-xs text-muted hover:text-danger" onClick={() => void commit(() => deleteMilestone({ data: { id: m.id } }))}>
                          Remove
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : null}
            </li>
          );
        })}
      </ul>

      {draft ? (
        <div className="animate-page-in mt-5 rounded-2xl border border-accent/25 bg-card p-5 shadow-card">
          <h2 className="font-display text-xl">Draft roadmap</h2>
          <ul className="mt-3 space-y-1.5 text-sm">
            {draft.milestones.map((m) => (
              <li key={m.title} className="flex items-center justify-between rounded-lg bg-paper px-3 py-2">
                <span>{m.title}</span>
                {m.dueOn ? <span className="num text-xs text-muted">{m.dueOn}</span> : null}
              </li>
            ))}
          </ul>
          <Button className="mt-4" intent="primary" onClick={() => void commit(() => saveRoadmap({ data: { goalId: draft.goalId, milestones: draft.milestones } }), "Milestones saved").then((ok) => ok && setDraft(null))}>
            Save milestones
          </Button>
        </div>
      ) : null}

      <form className="mt-10 flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); void commit(() => createHabit({ data: { title: habit, cadence: "daily" } }), "Habit added").then((ok) => ok && setHabit("")); }}>
        <h2 className="w-full font-display text-2xl">Habits</h2>
        <TextInput value={habit} onChange={(e) => setHabit(e.target.value)} placeholder="Daily habit" className="max-w-xs" />
        <Button type="submit" intent="primary">Add</Button>
      </form>

      <ul className="stagger mt-3 space-y-2.5">
        {ws.habits.map((h) => {
          const on = h.id in optHabit ? optHabit[h.id] : h.logs.includes(today);
          return (
            <li
              key={h.id}
              className={cn(
                "flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-card px-4 py-3.5 shadow-card transition-[background-color,box-shadow] duration-300",
                on && "is-done-card",
              )}
            >
              <div className="flex items-center gap-3">
                <DoneCheck
                  checked={on}
                  label={on ? "Uncheck habit" : "Check habit today"}
                  onToggle={() => {
                    const next = !on;
                    setOptHabit((m) => ({ ...m, [h.id]: next }));
                    void commit(() => toggleHabit({ data: { habitId: h.id, day: today, on: next } }))
                      .finally(() => setOptHabit((m) => { const c = { ...m }; delete c[h.id]; return c; }));
                  }}
                />
                <div>
                  <span className={cn("font-medium", on && "text-good")}>{h.title}</span> <Sample source={h.source} />
                  <span className="num ms-2 text-xs text-muted">{habitStreak(h.logs, today)} day streak</span>
                </div>
              </div>
              <span className="flex gap-2">
                <Button
                  size="sm"
                  intent={on ? "ghost" : "quiet"}
                  className={cn(on ? "bg-good-soft text-good" : "hover:bg-good-soft hover:text-good")}
                  onClick={() => {
                    const next = !on;
                    setOptHabit((m) => ({ ...m, [h.id]: next }));
                    void commit(() => toggleHabit({ data: { habitId: h.id, day: today, on: next } }))
                      .finally(() => setOptHabit((m) => { const c = { ...m }; delete c[h.id]; return c; }));
                  }}
                >
                  {on ? <><Check className="size-3.5" />Done today</> : "Check today"}
                </Button>
                <ConfirmButton size="sm" intent="ghost" className="hover:bg-danger/10 hover:text-danger" confirmTitle="Delete habit?" onConfirm={() => commit(() => deleteHabit({ data: { id: h.id } }))}>
                  Delete
                </ConfirmButton>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
