import { createFileRoute } from "@tanstack/react-router";
import { ConfirmAction, ConfirmButton } from "@/components/life/confirm-action";
import { Bell, Calendar, CheckCircle2, Mail, Pencil, Play, Plus, Sparkles, Target, Trash2, Users, Workflow } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { EmailDraftCard } from "@/components/life/email-draft-card";
import { Badge, Button, Card, Empty, Field, Modal, PageHead, Sample, Select, TextArea, TextInput } from "@/components/life/ui";
import { useI18n } from "@/components/life/i18n-provider";
import {
  createAutomation,
  createContact,
  deleteAutomation,
  deleteContact,
  draftEmailWithAi,
  runAutomations,
  toggleAutomation,
  updateContact,
} from "@/lib/lifeos/api";
import { formatWhen } from "@/lib/lifeos/logic";
import { commit, useLife } from "@/lib/lifeos/store";
import type { Contact } from "@/lib/lifeos/types";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/automations")({ component: AutomationsPage });

const TEMPLATES: { name: string; desc: string; triggerType: string; config: Record<string, number>; icon: typeof Bell }[] = [
  { name: "Bills, three days out", desc: "Notify before upcoming bills hit.", triggerType: "bill_due", config: { days: 3 }, icon: Bell },
  { name: "Tasks due within a day", desc: "Surface urgent deadlines automatically.", triggerType: "task_due", config: { days: 1 }, icon: CheckCircle2 },
  { name: "Appointments in 24 hours", desc: "Alerts for LifeOS, Google & Outlook events.", triggerType: "event_soon", config: { hours: 24 }, icon: Calendar },
  { name: "Goal deadlines in a week", desc: "Keep milestones on pace.", triggerType: "goal_deadline", config: { days: 7 }, icon: Target },
  { name: "Pending email drafts", desc: "Remind you about drafted emails not sent yet.", triggerType: "email_followup", config: { days: 1 }, icon: Mail },
  { name: "Sunday task summary", desc: "Write a weekly digest into Memory.", triggerType: "weekly_digest", config: { weekday: 0 }, icon: Workflow },
];

const EMPTY_CONTACT = { name: "", email: "", role: "", relationship: "", preferredTone: "professional", signature: "", notes: "" };

function AutomationsPage() {
  const ws = useLife((s) => s.ws);
  const { t } = useI18n();
  const refresh = useLife((s) => s.refresh);
  const [tab, setTab] = useState<"emails" | "contacts" | "rules">("emails");
  const [composeOpen, setComposeOpen] = useState(false);
  const [instruction, setInstruction] = useState("");
  const [recipientName, setRecipientName] = useState("");
  const [recipientEmail, setRecipientEmail] = useState("");
  const [tone, setTone] = useState("professional");
  const [provider, setProvider] = useState("gmail");
  const [drafting, setDrafting] = useState(false);

  const [contactOpen, setContactOpen] = useState(false);
  const [editingContact, setEditingContact] = useState<Contact | null>(null);
  const [contactForm, setContactForm] = useState(EMPTY_CONTACT);

  if (!ws) return null;

  const pendingDrafts = ws.emailDrafts.filter((d) => d.status === "draft").length;

  async function generateDraft() {
    if (!instruction.trim()) { toast.error("Describe the email you want to write."); return; }
    setDrafting(true);
    try {
      const res = await draftEmailWithAi({
        data: { instruction, recipientName, recipientEmail, tone, provider },
      });
      if (!res.ok) { toast.error(res.error); return; }
      toast.success("Email draft created");
      setInstruction("");
      setRecipientName("");
      setRecipientEmail("");
      setComposeOpen(false);
      await refresh();
    } finally {
      setDrafting(false);
    }
  }

  function openNewContact() {
    setEditingContact(null);
    setContactForm(EMPTY_CONTACT);
    setContactOpen(true);
  }

  function openEditContact(c: Contact) {
    setEditingContact(c);
    setContactForm({
      name: c.name,
      email: c.email,
      role: c.role,
      relationship: c.relationship,
      preferredTone: c.preferredTone,
      signature: c.signature,
      notes: c.notes,
    });
    setContactOpen(true);
  }

  async function saveContact() {
    const ok = editingContact
      ? await commit(() => updateContact({ data: { ...contactForm, id: editingContact.id } }), "Contact updated")
      : await commit(() => createContact({ data: contactForm }), "Contact saved");
    if (ok) {
      setContactOpen(false);
      setEditingContact(null);
      setContactForm(EMPTY_CONTACT);
    }
  }

  return (
    <div>
      <PageHead
        title={t("automations.title")}
        lede={t("automations.lede")}
        action={
          <>
            <Button intent="quiet" onClick={() => void commit(() => runAutomations({ data: { force: true } }), "Checked automations")}>
              <Play className="size-4" />
              Run checks
            </Button>
            {tab === "contacts" ? (
              <Button intent="primary" onClick={openNewContact}>
                <Plus className="size-4" />
                Add contact
              </Button>
            ) : (
              <Button intent="primary" onClick={() => setComposeOpen(true)}>
                <Sparkles className="size-4" />
                Draft email with AI
              </Button>
            )}
          </>
        }
      />

      <div className="mb-6 flex flex-wrap gap-1 rounded-full bg-card p-1 shadow-card w-fit">
        <button
          type="button"
          onClick={() => setTab("emails")}
          className={cn(
            "inline-flex h-9 items-center gap-2 rounded-full px-4 text-sm font-medium motion-control duration-200",
            tab === "emails" ? "bg-ink text-paper shadow-xs" : "text-muted hover:text-ink",
          )}
        >
          <Mail className="size-4" />
          Email Drafts
          {pendingDrafts > 0 ? <span className={cn("num rounded-full px-1.5 py-0.5 text-[10px]", tab === "emails" ? "bg-paper/20" : "bg-accent-soft text-accent")}>{pendingDrafts}</span> : null}
        </button>
        <button
          type="button"
          onClick={() => setTab("contacts")}
          className={cn(
            "inline-flex h-9 items-center gap-2 rounded-full px-4 text-sm font-medium motion-control duration-200",
            tab === "contacts" ? "bg-ink text-paper shadow-xs" : "text-muted hover:text-ink",
          )}
        >
          <Users className="size-4" />
          Contacts
          {ws.contacts.length > 0 ? <span className={cn("num rounded-full px-1.5 py-0.5 text-[10px]", tab === "contacts" ? "bg-paper/20" : "bg-ink/8 text-muted")}>{ws.contacts.length}</span> : null}
        </button>
        <button
          type="button"
          onClick={() => setTab("rules")}
          className={cn(
            "inline-flex h-9 items-center gap-2 rounded-full px-4 text-sm font-medium motion-control duration-200",
            tab === "rules" ? "bg-ink text-paper shadow-xs" : "text-muted hover:text-ink",
          )}
        >
          <Workflow className="size-4" />
          Rules & Runs
        </button>
      </div>

      {tab === "emails" ? (
        <div className="animate-page-in space-y-4">
          {ws.emailDrafts.length === 0 ? (
            <Empty
              icon={<Mail className="size-5" />}
              title="No email drafts yet"
              body="Ask the Assistant to write an email (e.g. 'Email my manager about Friday'), or click Draft email with AI above."
              action={<Button intent="primary" onClick={() => setComposeOpen(true)}><Sparkles className="size-4" />Draft your first email</Button>}
            />
          ) : (
            <div className="stagger space-y-4">
              {ws.emailDrafts.map((draft) => (
                <Card key={draft.id} className="p-4">
                  <EmailDraftCard draft={draft} />
                </Card>
              ))}
            </div>
          )}
        </div>
      ) : null}

      {tab === "contacts" ? (
        <div className="animate-page-in space-y-4">
          {ws.contacts.length === 0 ? (
            <Empty
              icon={<Users className="size-5" />}
              title="No contacts saved yet"
              body="Add frequent recipients like your manager, teammate, or client. Then you can just tell the Assistant 'Email my manager about Friday' and it fills in the address, tone, and signature automatically."
              action={<Button intent="primary" onClick={openNewContact}><Plus className="size-4" />Add your first contact</Button>}
            />
          ) : (
            <div className="stagger grid gap-3 sm:grid-cols-2">
              {ws.contacts.map((c) => (
                <Card key={c.id} className="card-interactive p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-display text-xl">{c.name}</h3>
                        {c.role ? <Badge tone="accent">{c.role}</Badge> : null}
                        <Sample source={c.source} />
                      </div>
                      <p className="mt-0.5 text-sm text-muted">{c.email || "No email address yet"}</p>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {c.relationship ? <Badge>{c.relationship}</Badge> : null}
                        <Badge tone="neutral">Tone: {c.preferredTone}</Badge>
                      </div>
                      {c.signature ? <p className="mt-2 text-xs italic text-muted">“{c.signature}”</p> : null}
                    </div>
                    <div className="flex gap-1">
                      <button
                        type="button"
                        aria-label="Edit contact"
                        onClick={() => openEditContact(c)}
                        className="grid size-8 place-items-center rounded-full text-muted transition-colors hover:bg-ink/6 hover:text-ink"
                      >
                        <Pencil className="size-3.5" />
                      </button>
                      <ConfirmAction title="Delete contact?" description="This contact will be removed from your workspace." onConfirm={() => commit(() => deleteContact({ data: { id: c.id } }), "Contact deleted")} trigger={<button
                        type="button"
                        aria-label="Delete contact"
                        className="grid size-8 place-items-center rounded-full text-muted transition-colors hover:bg-danger/10 hover:text-danger"
                      >
                        <Trash2 className="size-3.5" />
                      </button>} />
                    </div>
                  </div>
                  <div className="mt-3 pt-2 border-t border-line/70">
                    <Button
                      size="sm"
                      intent="quiet"
                      onClick={() => {
                        setRecipientName(c.name);
                        setRecipientEmail(c.email);
                        setTone(c.preferredTone);
                        setComposeOpen(true);
                      }}
                    >
                      <Mail className="size-3.5" />
                      Draft email
                    </Button>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      ) : null}

      {tab === "rules" ? (
        <div className="animate-page-in">
          <div className="stagger mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {TEMPLATES.map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.name}
                  type="button"
                  onClick={() => void commit(() => createAutomation({ data: { name: t.name, triggerType: t.triggerType, config: t.config } }), "Automation added")}
                  className="card-interactive flex items-start gap-3 rounded-2xl bg-card p-4 text-start shadow-card"
                >
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
                    <Icon className="size-4" />
                  </span>
                  <div>
                    <p className="text-sm font-medium text-ink">{t.name}</p>
                    <p className="mt-0.5 text-xs text-muted">{t.desc}</p>
                  </div>
                </button>
              );
            })}
          </div>

          {ws.automations.length === 0 ? (
            <Empty title="No active rules" body="Pick any template above to start automating reminders and checks across your workspace." />
          ) : (
            <ul className="stagger space-y-2.5">
              {ws.automations.map((a) => (
                <li key={a.id} className={cn("rounded-2xl bg-card p-4 shadow-card motion-control duration-300", a.enabled && "border border-good/20")}>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-medium">{a.name}</h2>
                        <Badge tone={a.enabled ? "good" : "neutral"}>{a.enabled ? "Active" : "Paused"}</Badge>
                        <Sample source={a.source} />
                      </div>
                      <p className="mt-1 text-xs text-muted">
                        Trigger: {a.triggerType.replace(/_/g, " ")}
                        {a.lastError ? ` · Error: ${a.lastError}` : ""}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <Button size="sm" intent="quiet" onClick={() => void commit(() => toggleAutomation({ data: { id: a.id, enabled: !a.enabled } }))}>
                        {a.enabled ? "Pause" : "Resume"}
                      </Button>
                      <ConfirmButton size="sm" intent="ghost" className="text-danger hover:bg-danger/10" confirmTitle="Remove automation?" onConfirm={() => commit(() => deleteAutomation({ data: { id: a.id } }), "Automation removed")}>
                        Remove
                      </ConfirmButton>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}

          <h2 className="mb-3 mt-8 font-display text-2xl">Recent runs</h2>
          <ul className="space-y-2 text-sm">
            {ws.automationRuns.length === 0 ? <li className="text-muted">No runs yet.</li> : null}
            {ws.automationRuns.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-card px-4 py-3 shadow-card">
                <span className="flex items-center gap-2">
                  <Badge tone={r.status === "error" ? "danger" : "good"}>{r.status}</Badge>
                  <span>{r.detail}</span>
                </span>
                <span className="num text-xs text-muted">{formatWhen(r.ranAt, ws.profile.timezone, ws.profile.locale, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <Modal
        open={composeOpen}
        onClose={() => setComposeOpen(false)}
        title="Draft an email with AI"
        description="Leave email empty if the person is saved in your Contact Book — LifeOS resolves it automatically."
      >
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Recipient name" hint="Or role">
              <TextInput value={recipientName} onChange={(e) => setRecipientName(e.target.value)} placeholder="Alex or Manager" />
            </Field>
            <Field label="Recipient email" hint="Optional">
              <TextInput type="email" value={recipientEmail} onChange={(e) => setRecipientEmail(e.target.value)} placeholder="alex@company.com" />
            </Field>
          </div>
          <Field label="What should this email say?">
            <TextArea value={instruction} onChange={(e) => setInstruction(e.target.value)} placeholder="Follow up about Friday's design review and ask if 2pm works." />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Tone">
              <Select value={tone} onChange={(e) => setTone(e.target.value)}>
                <option value="professional">Professional</option>
                <option value="friendly">Friendly</option>
                <option value="concise">Concise</option>
                <option value="formal">Formal</option>
              </Select>
            </Field>
            <Field label="Default mail app">
              <Select value={provider} onChange={(e) => setProvider(e.target.value)}>
                <option value="gmail">Gmail</option>
                <option value="outlook">Outlook</option>
              </Select>
            </Field>
          </div>
          <Button intent="primary" className="w-full" disabled={drafting || !instruction.trim()} onClick={() => void generateDraft()}>
            <Sparkles className="size-4" />
            {drafting ? "Drafting email…" : "Generate email draft"}
          </Button>
        </div>
      </Modal>

      <Modal
        open={contactOpen}
        onClose={() => setContactOpen(false)}
        title={editingContact ? "Edit contact" : "Add contact"}
        description="Save roles like 'Manager' or 'Client' so the Assistant automatically knows who to email."
      >
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Name"><TextInput value={contactForm.name} onChange={(e) => setContactForm({ ...contactForm, name: e.target.value })} placeholder="Alex Rivera" /></Field>
            <Field label="Email"><TextInput type="email" value={contactForm.email} onChange={(e) => setContactForm({ ...contactForm, email: e.target.value })} placeholder="alex@company.com" /></Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Role" hint="e.g. Manager"><TextInput value={contactForm.role} onChange={(e) => setContactForm({ ...contactForm, role: e.target.value })} placeholder="Manager" /></Field>
            <Field label="Relationship"><TextInput value={contactForm.relationship} onChange={(e) => setContactForm({ ...contactForm, relationship: e.target.value })} placeholder="Work / Family / Client" /></Field>
          </div>
          <Field label="Preferred tone">
            <Select value={contactForm.preferredTone} onChange={(e) => setContactForm({ ...contactForm, preferredTone: e.target.value })}>
              <option value="professional">Professional</option>
              <option value="friendly">Friendly</option>
              <option value="concise">Concise</option>
              <option value="formal">Formal</option>
            </Select>
          </Field>
          <Field label="Default sign-off / signature" hint="Optional">
            <TextInput value={contactForm.signature} onChange={(e) => setContactForm({ ...contactForm, signature: e.target.value })} placeholder="Best regards, Akhil" />
          </Field>
          <Field label="Notes" hint="Optional">
            <TextArea value={contactForm.notes} onChange={(e) => setContactForm({ ...contactForm, notes: e.target.value })} className="min-h-20" />
          </Field>
          <Button intent="primary" className="w-full" onClick={() => void saveContact()}>
            {editingContact ? "Save changes" : "Save contact"}
          </Button>
        </div>
      </Modal>
    </div>
  );
}
