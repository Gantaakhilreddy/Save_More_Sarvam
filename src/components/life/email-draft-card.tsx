import { Check, Copy, ExternalLink, Mail, Send, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Badge, Button, DoneCheck, Field, TextArea, TextInput } from "@/components/life/ui";
import { deleteEmailDraft, markEmailDraftOpened, markEmailDraftSent, updateEmailDraft } from "@/lib/lifeos/api";
import { gmailComposeUrl, mailtoComposeUrl, outlookComposeUrl } from "@/lib/lifeos/integrations";
import { useLife } from "@/lib/lifeos/store";
import type { EmailDraft } from "@/lib/lifeos/types";
import { cn } from "@/lib/utils";

export function EmailDraftCard({
  draft,
  onChange,
  compact = false,
}: {
  draft: EmailDraft;
  onChange?: () => void;
  compact?: boolean;
}) {
  const refresh = useLife((s) => s.refresh);
  const [recipientEmail, setRecipientEmail] = useState(draft.recipientEmail);
  const [recipientName, setRecipientName] = useState(draft.recipientName);
  const [subject, setSubject] = useState(draft.subject);
  const [body, setBody] = useState(() =>
    draft.body.replace(/\\r\\n/g, "\n").replace(/\\n/g, "\n").replace(/\\r/g, ""),
  );
  const [sendStatus, setSendStatus] = useState<EmailDraft["sendStatus"]>(draft.sendStatus || (draft.status === "sent" ? "user_confirmed_sent" : "drafted"));
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [flashSent, setFlashSent] = useState(false);

  const dirty =
    recipientEmail !== draft.recipientEmail ||
    recipientName !== draft.recipientName ||
    subject !== draft.subject ||
    body !== draft.body;

  const isSent = sendStatus === "user_confirmed_sent" || sendStatus === "verified_sent";

  async function saveChanges() {
    setSaving(true);
    try {
      const res = await updateEmailDraft({
        data: { id: draft.id, recipientName, recipientEmail, subject, body, provider: draft.provider },
      });
      if (!res.ok) toast.error(res.error);
      else {
        toast.success("Draft updated");
        await refresh();
        onChange?.();
      }
    } finally {
      setSaving(false);
    }
  }

  async function recordOpened() {
    // Honest distinction: opening Gmail/Outlook does NOT mark an email as sent!
    if (sendStatus === "drafted") {
      setSendStatus("opened");
      await markEmailDraftOpened({ data: { id: draft.id } });
      await refresh();
    }
  }

  async function markSent() {
    setSendStatus("user_confirmed_sent");
    setFlashSent(true);
    window.setTimeout(() => setFlashSent(false), 620);
    const res = await markEmailDraftSent({ data: { id: draft.id } });
    if (!res.ok) {
      setSendStatus(draft.sendStatus);
      toast.error(res.error);
    } else {
      toast.success("Confirmed as sent");
      await refresh();
      onChange?.();
    }
  }

  async function remove() {
    const res = await deleteEmailDraft({ data: { id: draft.id } });
    if (!res.ok) toast.error(res.error);
    else {
      toast.success("Draft deleted");
      await refresh();
      onChange?.();
    }
  }

  async function copyDraft() {
    const text = `To: ${recipientEmail || recipientName}\nSubject: ${subject}\n\n${body}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      toast.success("Copied email draft");
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error("Could not copy to clipboard.");
    }
  }

  const gmailUrl = gmailComposeUrl({ recipientEmail, subject, body });
  const outlookUrl = outlookComposeUrl({ recipientEmail, subject, body });
  const mailtoUrl = mailtoComposeUrl({ recipientEmail, subject, body });

  const statusBadge =
    sendStatus === "verified_sent"
      ? { tone: "good" as const, label: "Verified sent" }
      : sendStatus === "user_confirmed_sent"
        ? { tone: "good" as const, label: "Confirmed sent" }
        : sendStatus === "opened"
          ? { tone: "warn" as const, label: "Opened in mail app" }
          : { tone: "accent" as const, label: "Drafted" };

  return (
    <div
      className={cn(
        "animate-page-in mt-3 rounded-2xl border border-line bg-paper/70 p-4 transition-[background-color,box-shadow,border-color] duration-300",
        isSent && "is-done-card border-good/35",
        flashSent && "is-done-flash",
      )}
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <DoneCheck checked={isSent} label="Confirm email sent" onToggle={() => { if (!isSent) void markSent(); }} />
          <span className={cn("text-sm font-medium", isSent && "text-good")}>
            {recipientName || recipientEmail ? `Email to ${recipientName || recipientEmail}` : "Email draft"}
          </span>
          <Badge tone={statusBadge.tone}>
            {isSent ? <Check className="size-3" /> : null}
            {statusBadge.label}
          </Badge>
          {draft.tone ? <Badge tone="neutral">{draft.tone}</Badge> : null}
        </div>
        <button
          type="button"
          onClick={() => void remove()}
          aria-label="Delete draft"
          className="grid size-8 place-items-center rounded-full text-muted transition-colors hover:bg-danger/10 hover:text-danger"
        >
          <Trash2 className="size-3.5" />
        </button>
      </div>

      <div className={compact ? "space-y-2.5" : "space-y-3"}>
        <div className="grid gap-2.5 sm:grid-cols-2">
          <Field label="Recipient name">
            <TextInput value={recipientName} onChange={(e) => setRecipientName(e.target.value)} placeholder="Alex" className="h-9 bg-card" />
          </Field>
          <Field label="Recipient email">
            <TextInput type="email" value={recipientEmail} onChange={(e) => setRecipientEmail(e.target.value)} placeholder="alex@company.com" className="h-9 bg-card" />
          </Field>
        </div>
        <Field label="Subject">
          <TextInput value={subject} onChange={(e) => setSubject(e.target.value)} className="h-9 bg-card font-medium" />
        </Field>
        <Field label="Message">
          <TextArea value={body} onChange={(e) => setBody(e.target.value)} rows={compact ? 4 : 5} className="min-h-24 bg-card text-sm" />
        </Field>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <a
          href={gmailUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => void recordOpened()}
          className="inline-flex h-9 items-center gap-1.5 rounded-full bg-accent px-3.5 text-xs font-medium text-accent-fg shadow-xs transition-all hover:opacity-92"
        >
          <Send className="size-3.5" />
          Open in Gmail
          <ExternalLink className="size-3 opacity-80" />
        </a>
        <a
          href={outlookUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => void recordOpened()}
          className="inline-flex h-9 items-center gap-1.5 rounded-full bg-ink px-3.5 text-xs font-medium text-paper shadow-xs transition-all hover:opacity-90"
        >
          <Mail className="size-3.5" />
          Outlook Mail
          <ExternalLink className="size-3 opacity-80" />
        </a>
        <a
          href={mailtoUrl}
          onClick={() => void recordOpened()}
          className="inline-flex h-9 items-center gap-1.5 rounded-full bg-card px-3 text-xs font-medium text-ink shadow-card transition-all hover:bg-paper"
        >
          Mail app
        </a>
        <Button size="sm" intent="ghost" onClick={() => void copyDraft()}>
          {copied ? <Check className="size-3.5 text-good" /> : <Copy className="size-3.5" />}
          {copied ? "Copied" : "Copy"}
        </Button>
        {dirty ? (
          <Button size="sm" intent="quiet" disabled={saving} onClick={() => void saveChanges()}>
            {saving ? "Saving…" : "Save edits"}
          </Button>
        ) : null}
        {!isSent ? (
          <Button size="sm" intent="ghost" className="ms-auto text-good hover:bg-good-soft" onClick={() => void markSent()}>
            <Check className="size-3.5" />
            I sent this
          </Button>
        ) : null}
      </div>
      {sendStatus === "opened" ? (
        <p className="mt-2 text-[11px] text-muted">Opening your mail client does not confirm delivery — click “I sent this” after you send it.</p>
      ) : null}
    </div>
  );
}
