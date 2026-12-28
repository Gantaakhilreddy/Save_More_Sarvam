import { createFileRoute } from "@tanstack/react-router";
import { Download, FileScan, Sparkles } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmButton } from "@/components/life/confirm-action";
import { SectionIntro } from "@/components/life/section-intro";
import { Badge, Button, Empty, Field, Modal, Sample, TextArea, TextInput } from "@/components/life/ui";
import { useI18n } from "@/components/life/i18n-provider";
import { createDocument, deleteDocument, getDocument, saveDocumentOcrText, summarizeDocument } from "@/lib/lifeos/api";
import { todayKey } from "@/lib/lifeos/logic";
import { commit, useLife } from "@/lib/lifeos/store";

export const Route = createFileRoute("/_authenticated/documents")({ component: DocumentsPage });

function DocumentsPage() {
  const ws = useLife((s) => s.ws);
  const { t } = useI18n();
  const [q, setQ] = useState("");
  const [note, setNote] = useState("");
  const [tags, setTags] = useState("");
  const [category, setCategory] = useState("Personal");
  const [expires, setExpires] = useState("");
  const [preview, setPreview] = useState<{ id: number; filename: string; mime: string; text: string; dataUrl: string; summary: string } | null>(null);
  const [summarizingId, setSummarizingId] = useState<number | null>(null);
  const [ocrBusy, setOcrBusy] = useState(false);

  if (!ws) return null;
  const today = todayKey(ws.profile.timezone);
  const docs = ws.documents.filter((d) => `${d.filename} ${d.snippet} ${d.summary} ${d.tags} ${d.category}`.toLowerCase().includes(q.toLowerCase()));

  async function upload(file: File) {
    if (file.size > 10 * 1024 * 1024) {
      toast.error("File exceeds 10 MB limit.");
      return;
    }
    const text = file.type.startsWith("text") || /\.(txt|md|csv|json)$/i.test(file.name) ? await file.text() : note;
    let dataUrl = "";
    if ((file.type.startsWith("image/") || file.type === "application/pdf") && file.size < 400_000) {
      dataUrl = await readUrl(file);
    }
    const ok = await commit(() => createDocument({
      data: {
        filename: file.name,
        mime: file.type,
        sizeBytes: file.size,
        textContent: text.slice(0, 80000),
        dataUrl,
        tags,
        category,
        expiresOn: expires || null,
      },
    }), "Document saved");
    if (ok) { setNote(""); setTags(""); setExpires(""); }
  }

  async function runDocumentOcr(file: File, docId: number) {
    setOcrBusy(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/ai/vision", { method: "POST", body: form });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; text?: string; error?: string };
      if (!data.ok || !data.text) {
        toast.error(data.error || "Document text extraction is temporarily unavailable right now.");
        return;
      }
      await saveDocumentOcrText({ data: { id: docId, text: data.text, status: "done" } });
      setPreview((p) => (p && p.id === docId ? { ...p, text: data.text! } : p));
      toast.success("Text extracted from document");
      await useLife.getState().refresh();
    } finally {
      setOcrBusy(false);
    }
  }

  function exportDocText(filename: string, text: string) {
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${filename}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div>
      <SectionIntro
        icon={FileScan}
        badge="Private Vault"
        title={t("documents.title")}
        description="Store bills, IDs, receipts, and contracts privately with expiry reminders, image and text previews, searchable tags, and AI summaries."
        tone="mint"
      />
      <div className="mb-5 grid gap-3 rounded-2xl bg-card p-4 shadow-card md:grid-cols-2">
        <Field label="Note / extracted text to store"><TextArea value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Category"><TextInput value={category} onChange={(e) => setCategory(e.target.value)} /></Field>
            <Field label="Tags"><TextInput value={tags} onChange={(e) => setTags(e.target.value)} placeholder="tax, warranty" /></Field>
          </div>
          <Field label="Expires / renewal date"><TextInput type="date" value={expires} onChange={(e) => setExpires(e.target.value)} /></Field>
          <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-full bg-ink px-4 text-sm font-medium text-paper transition-opacity hover:opacity-90">
            Upload document
            <input type="file" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); e.target.value = ""; }} />
          </label>
        </div>
      </div>

      <TextInput value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search documents, categories, tags…" className="mb-4 max-w-sm" />

      {docs.length === 0 ? (
        <Empty title="Vault is empty" body="Upload a text file, image, or PDF, or paste a note above to keep it searchable." />
      ) : (
        <ul className="space-y-2.5">
          {docs.map((d) => {
            const expired = Boolean(d.expiresOn && d.expiresOn < today);
            return (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-card px-4 py-3.5 shadow-card">
                <button
                  type="button"
                  className="text-start"
                  onClick={() => void getDocument({ data: { id: d.id } }).then((doc) => {
                    if (!doc) { toast.error("Not found"); return; }
                    setPreview({ id: doc.id, filename: doc.filename, mime: doc.mime, text: doc.textContent, dataUrl: doc.dataUrl, summary: doc.summary });
                  })}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{d.filename}</span>
                    <Badge tone="neutral">{d.category}</Badge>
                    {expired ? <Badge tone="danger">Expired</Badge> : null}
                    {d.ocrStatus === "done" ? <Badge tone="good">OCR</Badge> : null}
                    <Sample source={d.source} />
                  </div>
                  <span className="mt-1 block text-xs text-muted">
                    {Math.max(1, Math.round(d.sizeBytes / 1024))} KB
                    {d.expiresOn ? ` · expires ${d.expiresOn}` : ""}
                    {d.tags ? ` · ${d.tags}` : ""}
                  </span>
                </button>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    intent="quiet"
                    disabled={summarizingId === d.id}
                    onClick={() => {
                      setSummarizingId(d.id);
                      void summarizeDocument({ data: { id: d.id } }).then(async (res) => {
                        if (!res.ok) toast.error(res.error);
                        else { toast.success("Summary saved"); await useLife.getState().refresh(); }
                      }).finally(() => setSummarizingId(null));
                    }}
                  >
                    <Sparkles className="size-3.5 text-accent" />
                    {summarizingId === d.id ? "Summarizing…" : "Summarize"}
                  </Button>
                  <ConfirmButton size="sm" intent="ghost" confirmTitle="Delete document?" onConfirm={() => commit(() => deleteDocument({ data: { id: d.id } }), "Deleted")}>
                    Delete
                  </ConfirmButton>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <Modal open={Boolean(preview)} onClose={() => setPreview(null)} title={preview?.filename || "Document"}>
        {preview?.dataUrl ? (
          preview.mime === "application/pdf" ? (
            <iframe src={preview.dataUrl} title={preview.filename} className="mb-3 h-72 w-full rounded-xl border border-line" />
          ) : (
            <img src={preview.dataUrl} alt={preview.filename} className="mb-3 max-h-64 w-full rounded-xl object-contain" />
          )
        ) : null}
        {preview?.summary ? <p className="mb-3 rounded-xl bg-accent-soft/50 p-3 text-sm">{preview.summary}</p> : null}
        <p className="max-h-60 overflow-y-auto whitespace-pre-wrap rounded-xl bg-paper p-3 text-sm text-muted">
          {preview?.text || "No extracted text yet."}
        </p>
        {preview ? (
          <div className="mt-4 flex flex-wrap gap-2">
            <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full bg-accent px-3.5 text-xs font-medium text-accent-fg hover:opacity-90">
              <FileScan className="size-3.5" />
              {ocrBusy ? "Extracting text…" : "Extract text"}
              <input
                type="file"
                accept="image/*,application/pdf"
                className="sr-only"
                disabled={ocrBusy}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void runDocumentOcr(f, preview.id);
                  e.target.value = "";
                }}
              />
            </label>
            <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full bg-paper px-3.5 text-xs font-medium text-ink ring-1 ring-line hover:bg-card">
              Classify type
              <input
                type="file"
                accept="image/*,application/pdf"
                className="sr-only"
                disabled={ocrBusy}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  const form = new FormData();
                  form.append("file", f);
                  form.append("action", "classify");
                  setOcrBusy(true);
                  void fetch("/api/ai/document", { method: "POST", body: form })
                    .then((r) => r.json() as Promise<{ ok?: boolean; classification?: string; error?: string }>)
                    .then((d) => {
                      if (!d.ok) toast.error(d.error || "We couldn't process this document. Please try again.");
                      else toast.success("Document classified — review output in preview.");
                    })
                    .catch(() => toast.error("We couldn't process this document. Please try again."))
                    .finally(() => setOcrBusy(false));
                  e.target.value = "";
                }}
              />
            </label>
            <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full bg-paper px-3.5 text-xs font-medium text-ink ring-1 ring-line hover:bg-card">
              Split pages
              <input
                type="file"
                accept="application/pdf"
                className="sr-only"
                disabled={ocrBusy}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  const form = new FormData();
                  form.append("file", f);
                  form.append("action", "split");
                  setOcrBusy(true);
                  void fetch("/api/ai/document", { method: "POST", body: form })
                    .then((r) => r.json() as Promise<{ ok?: boolean; split?: string; error?: string }>)
                    .then((d) => {
                      if (!d.ok) toast.error(d.error || "We couldn't process this document. Please try again.");
                      else toast.success("Document split ranges ready for review.");
                    })
                    .catch(() => toast.error("We couldn't process this document. Please try again."))
                    .finally(() => setOcrBusy(false));
                  e.target.value = "";
                }}
              />
            </label>
            {preview.text ? (
              <Button size="sm" intent="quiet" onClick={() => exportDocText(preview.filename, preview.text)}>
                <Download className="size-3.5" /> Export text
              </Button>
            ) : null}
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

function readUrl(file: File) {
  return new Promise<string>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
    reader.readAsDataURL(file);
  });
}
