import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, Check, FolderKanban, Plus } from "lucide-react";
import { useState } from "react";
import { ConfirmButton } from "@/components/life/confirm-action";
import { SectionIntro } from "@/components/life/section-intro";
import { Badge, Button, Card, Empty, Field, Modal, Priority, Select, TextArea, TextInput } from "@/components/life/ui";
import { useI18n } from "@/components/life/i18n-provider";
import { createProject, deleteProject, updateProject } from "@/lib/lifeos/api";
import { commit, useLife } from "@/lib/lifeos/store";
import type { Project } from "@/lib/lifeos/types";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/projects")({ component: ProjectsPage });

const EMPTY = { name: "", description: "", priority: "med", deadline: "", status: "active", color: "#245b87" };

function ProjectsPage() {
  const ws = useLife((s) => s.ws);
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Project | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [filter, setFilter] = useState("all");
  if (!ws) return null;

  const list = ws.projects.filter((p) => filter === "all" || p.status === filter);

  function openNew() {
    setEditing(null);
    setForm(EMPTY);
    setOpen(true);
  }

  function openEdit(p: Project) {
    setEditing(p);
    setForm({
      name: p.name,
      description: p.description,
      priority: p.priority,
      deadline: p.deadline ?? "",
      status: p.status,
      color: p.color || "#245b87",
    });
    setOpen(true);
  }

  async function save() {
    const ok = editing
      ? await commit(() => updateProject({ data: { id: editing.id, ...form, deadline: form.deadline || null, progress: editing.progress } }), "Project updated")
      : await commit(() => createProject({ data: { name: form.name, description: form.description, priority: form.priority, deadline: form.deadline || null, color: form.color } }), "Project created");
    if (ok) { setOpen(false); setEditing(null); setForm(EMPTY); }
  }

  return (
    <div>
      <SectionIntro
        icon={FolderKanban}
        badge="Workspaces"
        title={t("projects.title")}
        description="Group related tasks, notes, events, and documents under one project. Track status from active to done so big goals stay easy to manage."
        tone="violet"
        action={<Button intent="primary" onClick={openNew}><Plus className="size-4" />{t("projects.newProject")}</Button>}
      />

      <div className="mb-5 inline-flex rounded-full bg-card p-1 shadow-card">
        {(["all", "active", "paused", "done"] as const).map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setFilter(s)}
            className={cn(
              "h-9 rounded-full px-4 text-xs font-medium capitalize motion-control",
              filter === s ? "bg-ink text-paper shadow-xs" : "text-muted hover:text-ink",
            )}
          >
            {s}
          </button>
        ))}
      </div>

      {list.length === 0 ? (
        <Empty
          icon={<FolderKanban className="size-5" />}
          title="No projects here"
          body="Create a project to connect related tasks, notes, calendar events, and documents."
          action={<Button intent="primary" onClick={openNew}><Plus className="size-4" />Create your first project</Button>}
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {list.map((p) => {
            const linkedTasks = ws.tasks.filter((t) => t.projectId === p.id);
            const doneTasks = linkedTasks.filter((t) => t.status === "done").length;
            const computedProgress = linkedTasks.length > 0 ? Math.round((doneTasks / linkedTasks.length) * 100) : p.progress;
            const linkedDocs = ws.documents.filter((d) => d.projectId === p.id).length;
            const linkedNotes = ws.memories.filter((m) => m.projectId === p.id && !m.deletedAt).length;
            const isDone = p.status === "done";
            return (
              <Card key={p.id} className={cn("card-interactive", isDone && "is-done-card")}>
                <div className="flex items-start justify-between gap-3">
                  <button type="button" className="min-w-0 flex-1 text-start" onClick={() => openEdit(p)}>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: p.color || "#245b87" }} />
                      <h2 className={cn("font-display text-2xl", isDone && "text-good line-through")}>{p.name}</h2>
                      {isDone ? <Badge tone="good"><Check className="size-3" />Done</Badge> : <Priority value={p.priority} />}
                    </div>
                    {p.description ? <p className="mt-1.5 line-clamp-2 text-sm text-muted">{p.description}</p> : null}
                  </button>
                  <Badge tone={isDone ? "good" : "neutral"} className="capitalize">{p.status}</Badge>
                </div>

                <div className="mt-4">
                  <div className="flex justify-between text-xs text-muted">
                    <span>Progress ({doneTasks}/{linkedTasks.length} tasks)</span>
                    <span className="num font-medium text-ink">{computedProgress}%</span>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-line">
                    <div
                      className={cn("h-full rounded-full transition-[width] duration-500", isDone ? "bg-good" : "bg-accent")}
                      style={{ width: `${computedProgress}%` }}
                    />
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line/70 pt-3 text-xs text-muted">
                  <span className="num">
                    {linkedDocs} doc(s) · {linkedNotes} note(s){p.deadline ? ` · due ${p.deadline}` : ""}
                  </span>
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      intent={isDone ? "ghost" : "quiet"}
                      className={cn(isDone ? "text-good" : "hover:bg-good-soft hover:text-good")}
                      onClick={() => void commit(() => updateProject({ data: { id: p.id, name: p.name, description: p.description, status: isDone ? "active" : "done", priority: p.priority, deadline: p.deadline, progress: isDone ? computedProgress : 100, color: p.color } }))}
                    >
                      {isDone ? "Reopen" : "Mark done"}
                    </Button>
                    <Link to="/tasks" className="inline-flex items-center gap-1 text-accent hover:underline">Tasks <ArrowRight className="size-3" /></Link>
                    <ConfirmButton size="sm" intent="ghost" confirmTitle="Delete project?" onConfirm={() => commit(() => deleteProject({ data: { id: p.id } }), "Project deleted")}>
                      Delete
                    </ConfirmButton>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title={editing ? "Edit project" : "New project"}>
        <div className="space-y-3">
          <Field label="Name" hint="Required"><TextInput value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Product Launch" /></Field>
          <Field label="Description"><TextArea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="min-h-20" /></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Priority">
              <Select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
                <option value="low">Low</option><option value="med">Medium</option><option value="high">High</option>
              </Select>
            </Field>
            <Field label="Status">
              <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                <option value="active">Active</option><option value="paused">Paused</option><option value="done">Done</option>
              </Select>
            </Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Deadline"><TextInput type="date" value={form.deadline} onChange={(e) => setForm({ ...form, deadline: e.target.value })} /></Field>
            <Field label="Color"><TextInput type="color" value={form.color} onChange={(e) => setForm({ ...form, color: e.target.value })} className="h-11 p-1" /></Field>
          </div>
          <Button intent="primary" className="w-full" disabled={!form.name.trim()} onClick={() => void save()}>Save project</Button>
        </div>
      </Modal>
    </div>
  );
}
