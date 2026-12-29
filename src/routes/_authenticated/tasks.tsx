import { createFileRoute } from "@tanstack/react-router";
import { ArrowUpDown, Check, Filter, Plus, Search, Trash2, X } from "lucide-react";
import { useMemo, useState } from "react";
import { SectionIntro } from "@/components/life/section-intro";
import { Badge, Button, DoneCheck, Empty, Field, Modal, Priority, Sample, Select, TextArea, TextInput } from "@/components/life/ui";
import { useI18n } from "@/components/life/i18n-provider";
import { ConfirmAction } from "@/components/life/confirm-action";
import { Collapse } from "@/components/life/collapse";
import { createSubtask, createTask, deleteSubtask, deleteTask, setTaskStatus, toggleSubtask, updateTask } from "@/lib/lifeos/api";
import { dayKeyOf, formatWhen, shiftDay, todayKey } from "@/lib/lifeos/logic";
import { commit, useLife } from "@/lib/lifeos/store";
import type { Task } from "@/lib/lifeos/types";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/tasks")({ component: TasksPage });

const EMPTY = { title: "", notes: "", priority: "med", dueAt: "", category: "", recurrence: "", visibility: "private", status: "todo" };
const PRIORITY_RANK: Record<string, number> = { high: 0, med: 1, low: 2 };

type StatusFilter = "all" | "open" | "doing" | "done";
type PriorityFilter = "all" | "high" | "med" | "low";
type DateFilter = "all" | "overdue" | "today" | "week" | "nodate";
type SortMode = "default" | "priority" | "due" | "updated" | "title";

function TasksPage() {
  const ws = useLife((s) => s.ws);
  const { t } = useI18n();
  const [view, setView] = useState<"list" | "board" | "calendar">("list");
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [editing, setEditing] = useState<Task | null>(null);
  const [sub, setSub] = useState("");
  const [optimisticDone, setOptimisticDone] = useState<Record<number, boolean>>({});
  const [optimisticSub, setOptimisticSub] = useState<Record<number, boolean>>({});

  // Keep a row in its current group while its update is pending.
  const [pendingMove, setPendingMove] = useState<Record<number, boolean>>({});

  // Filters & sorting
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [priorityFilter, setPriorityFilter] = useState<PriorityFilter>("all");
  const [dateFilter, setDateFilter] = useState<DateFilter>("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [sortMode, setSortMode] = useState<SortMode>("default");
  const [showFilters, setShowFilters] = useState(true);

  const mine = useMemo(() => (ws ? ws.tasks.filter((t) => t.mine) : []), [ws]);
  const tz = ws?.profile.timezone ?? "UTC";
  const today = todayKey(tz);
  const weekEnd = shiftDay(today, 7);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const t of mine) if (t.category.trim()) set.add(t.category.trim());
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [mine]);

  const effectiveDone = (t: Task) => (t.id in optimisticDone ? optimisticDone[t.id] : t.status === "done");
  const sortAsDone = (t: Task) => (t.id in pendingMove ? pendingMove[t.id] : effectiveDone(t));

  const counts = useMemo(() => {
    let openCount = 0;
    let doingCount = 0;
    let doneCount = 0;
    for (const t of mine) {
      const done = effectiveDone(t);
      if (done) doneCount += 1;
      else {
        openCount += 1;
        if (t.status === "doing") doingCount += 1;
      }
    }
    return { all: mine.length, open: openCount, doing: doingCount, done: doneCount };
  }, [mine, optimisticDone]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return mine.filter((t) => {
      const done = effectiveDone(t);
      if (statusFilter === "open" && done) return false;
      if (statusFilter === "doing" && (done || t.status !== "doing")) return false;
      if (statusFilter === "done" && !done) return false;

      if (priorityFilter !== "all" && t.priority !== priorityFilter) return false;
      if (categoryFilter !== "all" && t.category.trim() !== categoryFilter) return false;

      if (dateFilter !== "all") {
        const dueDay = t.dueAt ? dayKeyOf(t.dueAt, tz) : null;
        if (dateFilter === "nodate" && dueDay !== null) return false;
        if (dateFilter === "overdue" && (!dueDay || dueDay >= today || done)) return false;
        if (dateFilter === "today" && dueDay !== today) return false;
        if (dateFilter === "week" && (!dueDay || dueDay < today || dueDay > weekEnd)) return false;
      }

      if (q && !`${t.title} ${t.notes} ${t.category}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [mine, search, statusFilter, priorityFilter, dateFilter, categoryFilter, optimisticDone, tz, today, weekEnd]);

  const sorted = useMemo(() => {
    const list = [...filtered];
    list.sort((a, b) => {
      // Always keep done tasks smoothly grouped at the bottom.
      const aDone = sortAsDone(a);
      const bDone = sortAsDone(b);
      if (aDone !== bDone) return aDone ? 1 : -1;

      if (sortMode === "priority") {
        const pa = PRIORITY_RANK[a.priority] ?? 1;
        const pb = PRIORITY_RANK[b.priority] ?? 1;
        if (pa !== pb) return pa - pb;
      } else if (sortMode === "due") {
        if (a.dueAt && b.dueAt) return a.dueAt.localeCompare(b.dueAt);
        if (a.dueAt) return -1;
        if (b.dueAt) return 1;
      } else if (sortMode === "title") {
        return a.title.localeCompare(b.title);
      } else if (sortMode === "updated") {
        return b.id - a.id;
      } else {
        // Default: priority then soonest due date.
        const pa = PRIORITY_RANK[a.priority] ?? 1;
        const pb = PRIORITY_RANK[b.priority] ?? 1;
        if (pa !== pb) return pa - pb;
        if (a.dueAt && b.dueAt) return a.dueAt.localeCompare(b.dueAt);
        if (a.dueAt) return -1;
        if (b.dueAt) return 1;
      }
      return b.id - a.id;
    });
    return list;
  }, [filtered, sortMode, optimisticDone, pendingMove]);

  if (!ws) return null;

  const activeTasks = sorted.filter((t) => !sortAsDone(t));
  const doneTasks = sorted.filter((t) => sortAsDone(t));
  const hasActiveFilters =
    Boolean(search.trim()) ||
    statusFilter !== "all" ||
    priorityFilter !== "all" ||
    dateFilter !== "all" ||
    categoryFilter !== "all" ||
    sortMode !== "default";

  function clearFilters() {
    setSearch("");
    setStatusFilter("all");
    setPriorityFilter("all");
    setDateFilter("all");
    setCategoryFilter("all");
    setSortMode("default");
  }

  async function toggleTask(t: Task) {
    const wasDone = effectiveDone(t);
    const nextDone = !wasDone;
    setOptimisticDone((m) => ({ ...m, [t.id]: nextDone }));
    // Keep the row in place until the change has been saved.
    setPendingMove((m) => ({ ...m, [t.id]: wasDone }));
    await commit(() => setTaskStatus({ data: { id: t.id, status: nextDone ? "done" : "todo" } }));
    setPendingMove((m) => { const copy = { ...m }; delete copy[t.id]; return copy; });
    setOptimisticDone((m) => { const copy = { ...m }; delete copy[t.id]; return copy; });
  }

  async function handleSubToggle(id: number, next: boolean) {
    setOptimisticSub((m) => ({ ...m, [id]: next }));
    await commit(() => toggleSubtask({ data: { id, done: next } }));
    setOptimisticSub((m) => {
      const copy = { ...m };
      delete copy[id];
      return copy;
    });
  }

  async function save() {
    const dueAt = form.dueAt ? new Date(form.dueAt).toISOString() : null;
    const ok = editing
      ? await commit(() => updateTask({ data: { ...form, id: editing.id, dueAt } }), "Task updated")
      : await commit(() => createTask({ data: { ...form, dueAt } }), "Task added");
    if (ok) { setOpen(false); setEditing(null); setForm(EMPTY); }
  }

  function startEdit(task: Task) {
    setEditing(task);
    setForm({
      title: task.title,
      notes: task.notes,
      priority: task.priority,
      dueAt: task.dueAt ? toLocal(task.dueAt) : "",
      category: task.category,
      recurrence: task.recurrence,
      visibility: task.visibility,
      status: task.status,
    });
    setOpen(true);
  }

  function renderTaskCard(t: Task) {
    const done = effectiveDone(t);
    const dueDay = t.dueAt ? dayKeyOf(t.dueAt, tz) : null;
    const isOverdue = Boolean(dueDay && dueDay < today && !done);
    return (
      <li
        key={t.id}
        data-task-id={t.id}
        className={cn(
          "relative rounded-2xl bg-card p-4 shadow-card transition-[background-color,box-shadow,opacity] duration-300 ease-out",
          done && "is-done-card opacity-90",
        )}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <DoneCheck checked={done} onToggle={() => void toggleTask(t)} label={done ? "Reopen task" : "Mark task done"} />
            <button type="button" className="min-w-0 flex-1 text-start" onClick={() => startEdit(t)}>
              <div className="flex flex-wrap items-center gap-2">
                <span className={cn("font-medium transition-colors duration-250", done && "text-good line-through decoration-good/60")}>
                  {t.title}
                </span>
                {done ? <Badge tone="good"><Check className="size-3" />Done</Badge> : <Priority value={t.priority} />}
                {t.category ? <Badge tone="neutral">{t.category}</Badge> : null}
                <Sample source={t.source} />
              </div>
            </button>
          </div>
          <div className="flex items-center gap-2">
            <span className={cn("num text-xs", isOverdue ? "font-medium text-danger" : "text-muted")}>
              {t.dueAt ? `${isOverdue ? "Overdue · " : ""}${formatWhen(t.dueAt, tz, ws!.profile.locale, { month: "short", day: "numeric" })}` : "No date"}
            </span>
            <Button
              size="sm"
              intent={done ? "ghost" : "quiet"}
              className={cn(
                "motion-control duration-200",
                done ? "text-good hover:bg-good-soft" : "hover:bg-good-soft hover:text-good",
              )}
              onClick={() => void toggleTask(t)}
            >
              {done ? "Reopen" : "Done"}
            </Button>
            <ConfirmAction
              title="Delete task?"
              description={`“${t.title}” and its subtasks will be removed.`}
              onConfirm={() => commit(() => deleteTask({ data: { id: t.id } }), "Task deleted")}
              trigger={<button
              type="button"
              aria-label="Delete task"
              className="grid size-9 place-items-center rounded-full text-muted transition-colors hover:bg-danger/10 hover:text-danger"
            >
              <Trash2 className="size-3.5" />
            </button>}
            />
          </div>
        </div>

        {t.subtasks.length ? (
          <ul className="mt-3 space-y-1.5 border-t border-line/60 pt-3 ps-9">
            {t.subtasks.map((s) => {
              const sDone = s.id in optimisticSub ? optimisticSub[s.id] : s.done;
              return (
                <li key={s.id} className="flex items-center gap-2.5 text-sm">
                  <DoneCheck size="sm" checked={sDone} onToggle={() => void handleSubToggle(s.id, !sDone)} label={s.title} />
                  <span className={cn("flex-1 transition-colors duration-200", sDone && "text-good line-through decoration-good/60")}>
                    {s.title}
                  </span>
                  <button type="button" className="text-xs text-muted hover:text-danger" onClick={() => void commit(() => deleteSubtask({ data: { id: s.id } }))}>
                    Remove
                  </button>
                </li>
              );
            })}
          </ul>
        ) : null}
      </li>
    );
  }

  return (
    <div>
      <SectionIntro
        icon={Check}
        badge="To-Do & Habits"
        title={t("tasks.title")}
        description="Organize your to-dos in list, board, or calendar view with priorities, due dates, and subtasks. Completed tasks flash green and smoothly move to the bottom."
        tone="lime"
        action={
          <>
            <Button intent="quiet" aria-expanded={showFilters} aria-controls="task-filters" onClick={() => setShowFilters((v) => !v)}>
              <Filter className="size-4" />
              {t("common.filter")}
            </Button>
            <Button intent="lime" onClick={() => { setEditing(null); setForm(EMPTY); setOpen(true); }}>
              <Plus className="size-4" />
              {t("tasks.newTask")}
            </Button>
          </>
        }
      />

      {/* View Switcher + Search Row */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-full bg-card p-1 shadow-card">
          {(["list", "board", "calendar"] as const).map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={view === v}
              onClick={() => setView(v)}
              className={cn(
                "h-9 rounded-full px-4 text-xs font-medium capitalize motion-control duration-200 sm:text-sm",
                view === v ? "bg-ink text-paper shadow-xs" : "text-muted hover:text-ink",
              )}
            >
              {v}
            </button>
          ))}
        </div>

        <div className="relative w-full min-w-0 flex-1 sm:min-w-52 sm:max-w-xs">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search tasks…"
            className="h-10 w-full rounded-full border border-line bg-card ps-9 pe-8 text-sm outline-none transition-[border-color,box-shadow] placeholder:text-muted/70 focus-visible:border-accent focus-visible:ring-3 focus-visible:ring-accent/15"
          />
          {search ? (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => setSearch("")}
              className="absolute end-2 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-full text-muted hover:bg-ink/10 hover:text-ink"
            >
              <X className="size-3.5" />
            </button>
          ) : null}
        </div>
      </div>

      {/* Filter & Sort Bar */}
      <Collapse open={showFilters} id="task-filters">
        <section className="mb-5 space-y-3 rounded-2xl bg-card p-4 shadow-card">
          <div className="flex flex-wrap items-center gap-2">
            <span className="me-1 text-xs font-medium uppercase tracking-wider text-muted">Status</span>
            {([
              { id: "all", label: "All", count: counts.all },
              { id: "open", label: "Open", count: counts.open },
              { id: "doing", label: "Doing", count: counts.doing },
              { id: "done", label: "Done", count: counts.done },
            ] as const).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setStatusFilter(item.id)}
                className={cn(
                  "inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-medium motion-control duration-200",
                  statusFilter === item.id
                    ? item.id === "done"
                      ? "bg-good text-white shadow-xs"
                      : "bg-ink text-paper shadow-xs"
                    : "bg-paper text-muted hover:text-ink",
                )}
              >
                {item.label}
                <span className="num opacity-75">{item.count}</span>
              </button>
            ))}

            <span className="mx-1 hidden h-4 w-px bg-line sm:inline-block" />

            <span className="me-1 text-xs font-medium uppercase tracking-wider text-muted">Priority</span>
            {([
              { id: "all", label: "All" },
              { id: "high", label: "High" },
              { id: "med", label: "Medium" },
              { id: "low", label: "Low" },
            ] as const).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setPriorityFilter(item.id)}
                className={cn(
                  "h-8 rounded-full px-3 text-xs font-medium motion-control duration-200",
                  priorityFilter === item.id
                    ? item.id === "high"
                      ? "bg-danger text-danger-fg shadow-xs"
                      : item.id === "med"
                        ? "bg-warn text-white shadow-xs"
                        : "bg-ink text-paper shadow-xs"
                    : "bg-paper text-muted hover:text-ink",
                )}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 border-t border-line/60 pt-3">
            <label className="inline-flex items-center gap-2 text-xs text-muted">
              <span>Date</span>
              <select
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value as DateFilter)}
                className="h-9 rounded-xl border border-line bg-paper px-3 text-xs font-medium text-ink outline-none focus-visible:border-accent"
              >
                <option value="all">Any date</option>
                <option value="overdue">Overdue</option>
                <option value="today">Due today</option>
                <option value="week">Next 7 days</option>
                <option value="nodate">No due date</option>
              </select>
            </label>

            {categories.length ? (
              <label className="inline-flex items-center gap-2 text-xs text-muted">
                <span>Category</span>
                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="h-9 rounded-xl border border-line bg-paper px-3 text-xs font-medium text-ink outline-none focus-visible:border-accent"
                >
                  <option value="all">All categories</option>
                  {categories.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
            ) : null}

            <label className="inline-flex items-center gap-2 text-xs text-muted">
              <ArrowUpDown className="size-3.5" />
              <span>Sort</span>
              <select
                value={sortMode}
                onChange={(e) => setSortMode(e.target.value as SortMode)}
                className="h-9 rounded-xl border border-line bg-paper px-3 text-xs font-medium text-ink outline-none focus-visible:border-accent"
              >
                <option value="default">Priority & due date</option>
                <option value="priority">Priority (high → low)</option>
                <option value="due">Due date (soonest)</option>
                <option value="updated">Newest first</option>
                <option value="title">Title (A–Z)</option>
              </select>
            </label>

            <div className="ms-auto flex items-center gap-2">
              <span className="num text-xs text-muted">
                Showing {sorted.length} of {mine.length}
              </span>
              {hasActiveFilters ? (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="inline-flex h-8 items-center gap-1 rounded-full bg-accent-soft px-3 text-xs font-medium text-accent transition-opacity hover:opacity-85"
                >
                  <X className="size-3" />
                  Clear
                </button>
              ) : null}
            </div>
          </div>
        </section>
      </Collapse>

      {mine.length === 0 ? (
        <Empty title="No tasks yet" body="Add the first thing that actually needs doing." action={<Button intent="primary" onClick={() => setOpen(true)}>Add a task</Button>} />
      ) : sorted.length === 0 ? (
        <Empty
          title="No tasks match your filters"
          body="Try adjusting status, priority, date, or search terms."
          action={<Button intent="quiet" onClick={clearFilters}>Clear filters</Button>}
        />
      ) : null}

      {view === "list" && sorted.length > 0 ? (
        <ul className="space-y-2.5">
          {activeTasks.map((t) => renderTaskCard(t))}
          {activeTasks.length > 0 && doneTasks.length > 0 ? (
            <li key="done-divider" aria-hidden="true" className="flex items-center gap-3 pt-3 pb-1">
              <span className="h-px flex-1 bg-line" />
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-good">
                <Check className="size-3.5" />
                Completed ({doneTasks.length})
              </span>
              <span className="h-px flex-1 bg-line" />
            </li>
          ) : null}
          {doneTasks.map((t) => renderTaskCard(t))}
        </ul>
      ) : null}

      {view === "board" && sorted.length > 0 ? (
        <div className="grid gap-3 md:grid-cols-3">
          {["todo", "doing", "done"].map((status) => (
            <div
              key={status}
              className={cn(
                "min-h-56 rounded-2xl bg-card p-3.5 shadow-card transition-colors duration-300",
                status === "done" && "is-done-card",
              )}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                const id = Number(e.dataTransfer.getData("text/task"));
                if (id) {
                  void commit(() => setTaskStatus({ data: { id, status } }));
                }
              }}
            >
              <div className="mb-3 flex items-center justify-between px-1">
                <h2 className={cn("text-xs font-semibold uppercase tracking-wider", status === "done" ? "text-good" : "text-muted")}>
                  {status}
                </h2>
                <Badge tone={status === "done" ? "good" : "neutral"}>
                  {sorted.filter((t) => (effectiveDone(t) ? "done" : t.status) === status).length}
                </Badge>
              </div>
              {sorted.filter((t) => (effectiveDone(t) ? "done" : t.status) === status).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  draggable
                  onDragStart={(e) => e.dataTransfer.setData("text/task", String(t.id))}
                  onClick={() => startEdit(t)}
                  className={cn(
                    "card-interactive mb-2 flex w-full items-center gap-2 rounded-xl bg-paper px-3 py-3 text-start text-sm",
                    status === "done" && "border border-good/25 bg-good-soft/50 text-good",
                  )}
                >
                  {status === "done" ? <Check className="size-4 shrink-0 text-good" /> : null}
                  <span className={cn("flex-1", status === "done" && "line-through decoration-good/60")}>{t.title}</span>
                  {status !== "done" ? <Priority value={t.priority} /> : null}
                </button>
              ))}
            </div>
          ))}
        </div>
      ) : null}

      {view === "calendar" && sorted.length > 0 ? (
        <ul className="stagger space-y-4">
          {groupByDay(sorted.filter((t) => t.dueAt), tz).map(([day, tasks]) => (
            <li key={day} className="rounded-2xl bg-card p-4 shadow-card">
              <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">{day}</h2>
              <div className="space-y-2">
                {tasks
                  .slice()
                  .sort((a, b) => Number(effectiveDone(a)) - Number(effectiveDone(b)))
                  .map((t) => {
                    const done = effectiveDone(t);
                    return (
                      <div key={t.id} className={cn("flex items-center gap-2.5 rounded-xl bg-paper px-3 py-2 text-sm motion-control duration-300", done && "bg-good-soft text-good")}>
                        <DoneCheck size="sm" checked={done} onToggle={() => void toggleTask(t)} label={t.title} />
                        <span className={cn("flex-1", done && "line-through decoration-good/60")}>{t.title}</span>
                        {!done ? <Priority value={t.priority} /> : null}
                      </div>
                    );
                  })}
              </div>
            </li>
          ))}
        </ul>
      ) : null}

      <Modal open={open} onClose={() => setOpen(false)} title={editing ? "Edit task" : "New task"}>
        <div className="space-y-3">
          <Field label="Title" hint="Required"><TextInput required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></Field>
          <Field label="Notes"><TextArea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Priority">
              <Select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
                <option value="low">Low</option><option value="med">Medium</option><option value="high">High</option>
              </Select>
            </Field>
            <Field label="Status">
              <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                <option value="todo">To do</option><option value="doing">Doing</option><option value="done">Done</option>
              </Select>
            </Field>
          </div>
          <Field label="Due"><TextInput type="datetime-local" value={form.dueAt} onChange={(e) => setForm({ ...form, dueAt: e.target.value })} /></Field>
          <Field label="Category"><TextInput value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} /></Field>
          <Field label="Repeats">
            <Select value={form.recurrence} onChange={(e) => setForm({ ...form, recurrence: e.target.value })}>
              <option value="">Never</option><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option>
            </Select>
          </Field>
          {ws.profile.householdId ? (
            <Field label="Visibility">
              <Select value={form.visibility} onChange={(e) => setForm({ ...form, visibility: e.target.value })}>
                <option value="private">Private</option><option value="household">Household</option>
              </Select>
            </Field>
          ) : null}
          {editing ? (
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void commit(() => createSubtask({ data: { taskId: editing.id, title: sub } }), "Subtask added").then((ok) => ok && setSub("")); }}>
              <TextInput value={sub} onChange={(e) => setSub(e.target.value)} placeholder="Add a subtask" />
              <Button type="submit" intent="quiet">Add</Button>
            </form>
          ) : null}
          <Button intent="primary" className="w-full" disabled={!form.title.trim()} onClick={() => void save()}>Save task</Button>
        </div>
      </Modal>
    </div>
  );
}

function toLocal(iso: string) {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function groupByDay(tasks: Task[], tz: string) {
  const map = new Map<string, Task[]>();
  for (const t of tasks) {
    if (!t.dueAt) continue;
    const key = dayKeyOf(t.dueAt, tz);
    map.set(key, [...(map.get(key) ?? []), t]);
  }
  return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
}
