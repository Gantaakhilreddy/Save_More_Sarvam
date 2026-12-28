import { createFileRoute } from "@tanstack/react-router";
import { Archive, BookOpen, RotateCcw, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmButton } from "@/components/life/confirm-action";
import { SectionIntro } from "@/components/life/section-intro";
import { Badge, Button, Empty, Field, Modal, Sample, TextArea, TextInput } from "@/components/life/ui";
import { useI18n } from "@/components/life/i18n-provider";
import { createMemory, deleteMemory, restoreMemory, setMemoryArchive, summarizeMemory, trashMemory, updateMemory } from "@/lib/lifeos/api";
import { commit, useLife } from "@/lib/lifeos/store";
import type { Memory } from "@/lib/lifeos/types";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/memory")({ component: MemoryPage });

function MemoryPage() {
  const ws = useLife((s) => s.ws);
  const { t } = useI18n();
  const [q, setQ] = useState("");
  const [folder, setFolder] = useState("All");
  const [scope, setScope] = useState<"active" | "archived" | "trash">("active");
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Memory | null>(null);
  const [form, setForm] = useState({ title: "", body: "", folder: "Inbox", tags: "", pinned: false });
  const [summary, setSummary] = useState("");
  const [summarizing, setSummarizing] = useState(false);
  if (!ws) return null;

  const scoped = ws.memories.filter((m) => {
    if (scope === "trash") return Boolean(m.deletedAt);
    if (scope === "archived") return !m.deletedAt && m.archived;
    return !m.deletedAt && !m.archived;
  });
  const folders = ["All", ...new Set(scoped.map((m) => m.folder))];
  const items = scoped.filter((m) => (folder === "All" || m.folder === folder) && `${m.title} ${m.body} ${m.tags}`.toLowerCase().includes(q.toLowerCase()));

  function edit(m: Memory) {
    setEditing(m);
    setForm({ title: m.title, body: m.body, folder: m.folder, tags: m.tags, pinned: m.pinned });
    setSummary("");
    setOpen(true);
  }

  return (
    <div>
      <SectionIntro
        icon={BookOpen}
        badge="Personal Notes"
        title={t("memory.title")}
        description="Save ideas, meeting notes, and important details in organized folders with tags and pinning. Summarize long notes with AI or recover items from trash anytime."
        tone="pink"
        action={<Button intent="pink" onClick={() => { setEditing(null); setForm({ title: "", body: "", folder: "Inbox", tags: "", pinned: false }); setOpen(true); }}>{t("memory.newNote")}</Button>}
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-full bg-card p-1 shadow-card">
          {(["active", "archived", "trash"] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => { setScope(s); setFolder("All"); }}
              className={cn(
                "h-8 rounded-full px-3.5 text-xs font-medium capitalize motion-control",
                scope === s ? "bg-ink text-paper" : "text-muted hover:text-ink",
              )}
            >
              {s}
            </button>
          ))}
        </div>
        <TextInput value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search notes" className="max-w-xs" />
        {folders.map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFolder(f)}
            className={cn("h-9 rounded-full px-3.5 text-xs font-medium shadow-card motion-control", folder === f ? "bg-accent-soft text-accent" : "bg-card text-muted hover:text-ink")}
          >
            {f}
          </button>
        ))}
      </div>

      {items.length === 0 ? (
        <Empty
          title={scope === "trash" ? "Trash is empty" : scope === "archived" ? "Nothing archived" : "Nothing saved here"}
          body={scope === "active" ? "Write a note, or ask the assistant to remember something for you." : "Notes you move here appear in this view."}
        />
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {items.map((m) => (
            <li key={m.id} className="rounded-2xl bg-card p-4 shadow-card">
              <div className="flex items-start justify-between gap-2">
                <button type="button" onClick={() => edit(m)} className="min-w-0 flex-1 text-start">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs text-muted">{m.folder}</span>
                    {m.pinned ? <Badge tone="accent">Pinned</Badge> : null}
                    {m.isMeeting ? <Badge tone="neutral">Meeting</Badge> : null}
                    <Sample source={m.source} />
                  </div>
                  <h2 className="mt-1 font-display text-xl">{m.title}</h2>
                  <p className="mt-2 line-clamp-3 whitespace-pre-wrap text-sm text-muted">{m.body}</p>
                  {m.tags ? <p className="mt-2 text-xs text-accent">{m.tags}</p> : null}
                </button>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5 border-t border-line/60 pt-2.5">
                {scope === "trash" ? (
                  <>
                    <Button size="sm" intent="quiet" onClick={() => void commit(() => restoreMemory({ data: { id: m.id } }), "Restored")}>
                      <RotateCcw className="size-3.5" /> Restore
                    </Button>
                    <ConfirmButton size="sm" intent="ghost" confirmTitle="Permanently delete?" onConfirm={() => commit(() => deleteMemory({ data: { id: m.id } }), "Deleted permanently")}>
                      Delete forever
                    </ConfirmButton>
                  </>
                ) : (
                  <>
                    <Button size="sm" intent="ghost" onClick={() => void commit(() => setMemoryArchive({ data: { id: m.id, archived: !m.archived } }), m.archived ? "Unarchived" : "Archived")}>
                      <Archive className="size-3.5" /> {m.archived ? "Unarchive" : "Archive"}
                    </Button>
                    <Button size="sm" intent="ghost" className="hover:bg-danger/10 hover:text-danger" onClick={() => void commit(() => trashMemory({ data: { id: m.id } }), "Moved to trash")}>
                      <Trash2 className="size-3.5" /> Trash
                    </Button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title={editing ? "Edit memory" : "New memory"}>
        <div className="space-y-3">
          <Field label="Title" hint="Required"><TextInput required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></Field>
          <Field label="Note" hint="Markdown friendly"><TextArea value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} /></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Folder"><TextInput value={form.folder} onChange={(e) => setForm({ ...form, folder: e.target.value })} /></Field>
            <Field label="Tags"><TextInput value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} placeholder="work, meeting" /></Field>
          </div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.pinned} onChange={(e) => setForm({ ...form, pinned: e.target.checked })} /> Pin to top</label>
          {summary ? <p className="rounded-xl bg-paper p-3 text-sm text-muted">{summary}</p> : null}
          <div className="flex flex-wrap gap-2">
            <Button intent="primary" disabled={!form.title.trim()} onClick={() => void commit(async () => editing ? updateMemory({ data: { ...form, id: editing.id } }) : createMemory({ data: form }), "Saved").then((ok) => ok && setOpen(false))}>Save</Button>
            {editing ? (
              <>
                <Button intent="quiet" disabled={summarizing} onClick={() => {
                  setSummarizing(true);
                  void summarizeMemory({ data: { title: form.title, body: form.body } }).then((res) => {
                    if (!res.ok) toast.error(res.error);
                    else setSummary(res.text);
                  }).finally(() => setSummarizing(false));
                }}>{summarizing ? "Summarizing…" : "Summarize"}</Button>
                <ConfirmButton intent="danger" confirmTitle="Delete memory permanently?" onConfirm={() => commit(() => deleteMemory({ data: { id: editing.id } }), "Deleted").then((ok) => { if (ok) setOpen(false); return ok; })}>Delete</ConfirmButton>
              </>
            ) : null}
          </div>
        </div>
      </Modal>
    </div>
  );
}
