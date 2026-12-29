import { createFileRoute } from "@tanstack/react-router";
import { ChevronDown, FileText, History, Mail, Mic, Paperclip, Plus, Send, ShieldCheck, Sparkles, Square, Trash2, Volume2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { BillProposalCard } from "@/components/life/bill-proposal-card";
import { EmailDraftCard } from "@/components/life/email-draft-card";
import { useI18n } from "@/components/life/i18n-provider";
import { LanguageSelector } from "@/components/life/language-selector";
import { SectionIntro } from "@/components/life/section-intro";
import { Badge, Button, ThinkingDots } from "@/components/life/ui";
import { getBearerToken } from "@/lib/auth/client";
import { applyProposal, confirmDelete, deleteConversation, listMessages, undoCreated } from "@/lib/lifeos/api";
import { detectLanguage, toSarvamLanguageCode } from "@/lib/lifeos/i18n";
import { formatWhen } from "@/lib/lifeos/logic";
import { useLife } from "@/lib/lifeos/store";
import type { ChatMessage, MessageMeta } from "@/lib/lifeos/types";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/assistant")({ component: Assistant });

function plainReply(text: string) {
  return text
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/__(.*?)__/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*[-*]\s+/gm, "");
}

type SpeechRec = {
  lang: string;
  interimResults: boolean;
  onresult: ((ev: { results: ArrayLike<{ 0: { transcript: string } }> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  start: () => void;
  stop: () => void;
};

type AttachedFile = {
  name: string;
  mimeType: string;
  data: string; // base64 for image/pdf
  previewUrl?: string;
  kind: "image" | "pdf";
};

function Assistant() {
  const ws = useLife((s) => s.ws);
  const refresh = useLife((s) => s.refresh);
  const { lang, bcp47, t } = useI18n();
  const [replyLang, setReplyLang] = useState<string>("auto");
  const [playingId, setPlayingId] = useState<number | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [conversationId, setConversationId] = useState<number | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [statusLabel, setStatusLabel] = useState("");
  const [streamText, setStreamText] = useState("");
  const [streamMeta, setStreamMeta] = useState<MessageMeta>({});
  const [pendingUserText, setPendingUserText] = useState("");
  const [attachment, setAttachment] = useState<AttachedFile | null>(null);
  const [listening, setListening] = useState(false);
  const recRef = useRef<SpeechRec | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const followLatest = useRef(true);
  const [showJump, setShowJump] = useState(false);

  useEffect(() => {
    if (!conversationId) {
      setMessages([]);
      return;
    }
    void listMessages({ data: { conversationId } }).then(setMessages).catch(() => setMessages([]));
  }, [conversationId]);

  useEffect(() => {
    const update = () => {
      const distance = (endRef.current?.getBoundingClientRect().bottom ?? 0) - window.innerHeight;
      followLatest.current = distance < 200;
      setShowJump(!followLatest.current);
    };
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);

  useEffect(() => {
    if ((messages.length || busy) && followLatest.current) {
      endRef.current?.scrollIntoView({ behavior: "auto", block: "end" });
    }
  }, [messages.length, streamText, statusLabel, busy]);

  if (!ws) return null;


  const suggestions = [
    t("assistant.suggestion1"),
    t("assistant.suggestion2"),
    t("assistant.suggestion3"),
    t("assistant.suggestion4"),
  ];

  async function send(value: string) {
    const clean = value.trim();
    if ((!clean && !attachment) || busy) return;
    const sentAttachment = attachment;
    setBusy(true);
    setText("");
    setAttachment(null);
    setPendingUserText(sentAttachment ? `${clean || "Analyze this attachment."}\n\n[Attached: ${sentAttachment.name}]` : clean);
    setStreamText("");
    setStreamMeta({});
    setStatusLabel(sentAttachment ? `Reading ${sentAttachment.name}…` : "Connecting to LifeOS…");

    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      const token = getBearerToken();
      if (token) headers.Authorization = `Bearer ${token}`;

      const res = await fetch("/api/assistant/stream", {
        method: "POST",
        headers,
        body: JSON.stringify({
          text: clean,
          conversationId,
          responseLanguage: replyLang,
          attachment: sentAttachment
            ? { name: sentAttachment.name, mimeType: sentAttachment.mimeType, data: sentAttachment.data }
            : null,
        }),
      });

      if (!res.ok || !res.body) {
        const errText = await res.text().catch(() => "");
        let msg = `Assistant request failed (${res.status}).`;
        try {
          const parsed = JSON.parse(errText) as { error?: string };
          if (parsed.error) msg = parsed.error;
        } catch {
          // ignore
        }
        toast.error(msg);
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let gotDone = false;

      const handleEvent = (raw: string) => {
        const line = raw.trim();
        if (!line.startsWith("data:")) return;
        const payload = line.slice(5).trim();
        if (!payload) return;
        let ev: {
          type: string;
          label?: string;
          text?: string;
          meta?: MessageMeta;
          error?: string;
          conversationId?: number;
          messages?: ChatMessage[];
        };
        try {
          ev = JSON.parse(payload);
        } catch {
          return;
        }
        if (ev.type === "status" && ev.label) {
          setStatusLabel(ev.label);
        } else if (ev.type === "token" && typeof ev.text === "string") {
          setStatusLabel("");
          setStreamText((prev) => prev + ev.text);
        } else if (ev.type === "meta" && ev.meta) {
          setStreamMeta((prev) => ({ ...prev, ...ev.meta }));
        } else if (ev.type === "error" && ev.error) {
          toast.error(ev.error);
        } else if (ev.type === "done" && ev.conversationId && ev.messages) {
          gotDone = true;
          setConversationId(ev.conversationId);
          setMessages(ev.messages);
          setStreamText("");
          setStreamMeta({});
          setPendingUserText("");
          void refresh();
        }
      };

      while (true) {
        const { done, value: chunk } = await reader.read();
        if (done) break;
        buffer += decoder.decode(chunk, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? "";
        for (const line of lines) handleEvent(line);
      }
      if (buffer.trim()) handleEvent(buffer);
      if (!gotDone) await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "The assistant couldn't reply.");
    } finally {
      setBusy(false);
      setStatusLabel("");
      setStreamText("");
      setStreamMeta({});
      setPendingUserText("");
    }
  }

  function toggleListen() {
    if (listening && recRef.current) {
      recRef.current.stop();
      setListening(false);
      return;
    }
    const w = window as unknown as { SpeechRecognition?: new () => SpeechRec; webkitSpeechRecognition?: new () => SpeechRec };
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) {
      toast.error("This browser doesn't support speech recognition.");
      return;
    }
    const rec = new Ctor();
    rec.lang = replyLang !== "auto" ? toSarvamLanguageCode(replyLang) : bcp47 || navigator.language || "en-IN";
    rec.interimResults = true;
    recRef.current = rec;
    setListening(true);
    rec.onresult = (ev) => {
      const transcripts: string[] = [];
      for (let i = 0; i < ev.results.length; i += 1) {
        transcripts.push(ev.results[i][0].transcript);
      }
      setText(transcripts.join(" ").trim());
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    rec.start();
  }

  async function speak(content: string, msgId?: number) {
    if (playingId && msgId && playingId === msgId) {
      audioRef.current?.pause();
      setPlayingId(null);
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
      return;
    }
    const targetCode = toSarvamLanguageCode(replyLang !== "auto" ? replyLang : detectLanguage(content, lang));
    if (msgId) setPlayingId(msgId);
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      const token = getBearerToken();
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch("/api/ai/speak", {
        method: "POST",
        headers,
        body: JSON.stringify({ text: plainReply(content).slice(0, 1200), languageCode: targetCode }),
      });
      if (res.ok) {
        const json = (await res.json()) as { ok?: boolean; audioBase64?: string };
        if (json.ok && json.audioBase64) {
          audioRef.current?.pause();
          const audio = new Audio(`data:audio/wav;base64,${json.audioBase64}`);
          audioRef.current = audio;
          audio.onended = () => setPlayingId(null);
          audio.onerror = () => setPlayingId(null);
          await audio.play();
          return;
        }
      }
    } catch {
      // Fallback to browser SpeechSynthesis below
    }
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      const utt = new SpeechSynthesisUtterance(plainReply(content));
      utt.lang = targetCode;
      utt.onend = () => setPlayingId(null);
      window.speechSynthesis.speak(utt);
    } else {
      setPlayingId(null);
      toast.error(t("assistant.voiceUnavailable"));
    }
  }

  async function attach(file: File) {
    const isImage = /^image\/(png|jpeg|webp|gif)$/i.test(file.type);
    const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
    if (isImage || isPdf) {
      if (file.size > 4 * 1024 * 1024) {
        toast.error("File is too large (max 4 MB).");
        return;
      }
      const dataUrl = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
        reader.readAsDataURL(file);
      });
      const base64 = dataUrl.replace(/^data:[^;]+;base64,/, "");
      setAttachment({
        name: file.name,
        mimeType: isPdf ? "application/pdf" : file.type,
        data: base64,
        previewUrl: isImage ? dataUrl : undefined,
        kind: isPdf ? "pdf" : "image",
      });
      toast.success(`Attached ${file.name} — ask me to extract bills, events, or summarize it.`);
      return;
    }
    if (file.type.startsWith("text") || /\.(txt|md|csv|json)$/i.test(file.name)) {
      const body = (await file.text()).slice(0, 4000);
      setText((t) => `${t}\n\nAttached file ${file.name}:\n${body}`.trim());
      return;
    }
    toast.error("Supported files: PNG, JPEG, WebP, GIF, PDF, TXT, MD, CSV, or JSON.");
  }

  return (
    <div className="grid min-w-0 gap-4 lg:grid-cols-[16rem_minmax(0,1fr)] lg:gap-5">
      {/* Mobile / tablet compact conversation bar */}
      <div className="space-y-2 lg:hidden">
        <div className="flex items-center gap-2">
          <Button
            intent="primary"
            size="sm"
            className="flex-1"
            onClick={() => {
              setConversationId(null);
              setMessages([]);
              setHistoryOpen(false);
            }}
          >
            <Plus className="size-4" />
            {t("assistant.newChat")}
          </Button>
          <Button
            intent="quiet"
            size="sm"
            aria-expanded={historyOpen}
            onClick={() => setHistoryOpen((v) => !v)}
          >
            <History className="size-4" />
            <span>History ({ws.conversations.length})</span>
            <ChevronDown className={cn("size-3.5 transition-transform", historyOpen && "rotate-180")} />
          </Button>
        </div>
        {historyOpen ? (
          <ul className="max-h-60 space-y-1 overflow-y-auto rounded-2xl border border-line bg-card p-2 shadow-card">
            {ws.conversations.length === 0 ? (
              <li className="px-3 py-2 text-xs text-muted">Your conversations appear here.</li>
            ) : null}
            {ws.conversations.map((c) => (
              <li key={c.id} className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setConversationId(c.id);
                    setHistoryOpen(false);
                  }}
                  className={cn(
                    "h-10 min-w-0 flex-1 truncate rounded-xl px-3 text-start text-sm transition-colors",
                    conversationId === c.id ? "bg-accent-soft font-medium text-accent" : "text-muted hover:bg-ink/5 hover:text-ink",
                  )}
                >
                  {c.title}
                </button>
                <button
                  type="button"
                  aria-label="Delete conversation"
                  className="grid size-8 shrink-0 place-items-center rounded-lg text-muted hover:bg-danger/10 hover:text-danger"
                  onClick={() => void deleteConversation({ data: { id: c.id } }).then(() => {
                    if (conversationId === c.id) { setConversationId(null); setMessages([]); }
                    void refresh();
                  })}
                >
                  <Trash2 className="size-3.5" />
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      {/* Desktop persistent conversation rail */}
      <aside className="hidden space-y-3 lg:block">
        <Button intent="primary" className="w-full" onClick={() => { setConversationId(null); setMessages([]); }}>
          <Plus className="size-4" />
          {t("assistant.newChat")}
        </Button>

        <ul className="space-y-1">
          {ws.conversations.length === 0 ? (
            <li className="px-3 py-2 text-xs text-muted">Your conversations appear here.</li>
          ) : null}
          {ws.conversations.map((c) => (
            <li key={c.id} className="group flex items-center gap-1">
              <button
                type="button"
                onClick={() => setConversationId(c.id)}
                className={cn(
                  "h-10 min-w-0 flex-1 truncate rounded-xl px-3 text-start text-sm transition-colors",
                  conversationId === c.id ? "bg-card font-medium text-ink shadow-card" : "text-muted hover:bg-ink/5 hover:text-ink",
                )}
              >
                {c.title}
              </button>
              <button
                type="button"
                aria-label="Delete conversation"
                className="grid size-8 shrink-0 place-items-center rounded-lg text-muted opacity-0 motion-control hover:bg-danger/10 hover:text-danger group-hover:opacity-100 focus:opacity-100"
                onClick={() => void deleteConversation({ data: { id: c.id } }).then(() => {
                  if (conversationId === c.id) { setConversationId(null); setMessages([]); }
                  void refresh();
                })}
              >
                <Trash2 className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      </aside>

      <section className="flex min-w-0 flex-col">
        <SectionIntro
          icon={Sparkles}
          badge="Personal AI Assistant"
          title={t("assistant.title")}
          description="Ask about your own spending, bills, tasks, calendar, or goals in any of 10 Indian languages. You can also speak, upload receipts, check extra fees, or draft emails."
          tone="peri"
          className="mb-4 sm:mb-6"
          action={
            <div className="flex flex-wrap items-center gap-2">
              <LanguageSelector
                variant="compact"
                includeAuto
                autoValue={replyLang}
                onAutoChange={(v) => setReplyLang(v)}
                ariaLabel={t("assistant.replyLanguage")}
              />
              <Badge tone="good"><ShieldCheck className="size-3 shrink-0" /> Personal-only</Badge>
            </div>
          }
        />

        <div className="flex min-h-[50vh] min-w-0 flex-1 flex-col">
        <div className="flex-1 space-y-4 pb-6">
          {messages.length === 0 && !busy ? (
            <div className="animate-page-in rounded-2xl bg-card p-4 shadow-card sm:rounded-3xl sm:p-6">
              <p className="font-display text-xl sm:text-2xl">Ask about your life & schedule</p>
              <p className="mt-1 text-sm text-muted">
                Live streaming personal assistant with multi-step tool actions, deterministic financial math, and strict personal-only answers. Attach a receipt image or PDF to inspect and extract details.
              </p>
              <div className="mt-5 grid gap-2.5 sm:grid-cols-2">
                {suggestions.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => void send(s)}
                    className="card-interactive flex items-center gap-2.5 rounded-2xl border border-line bg-paper/70 px-4 py-3 text-start text-sm transition-colors hover:bg-paper"
                  >
                    {s.toLowerCase().includes("email") ? <Mail className="size-4 shrink-0 text-accent" /> : null}
                    <span>{s}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {messages.map((m) => (
            <article
              key={m.id}
              className={cn(
                "animate-page-in rounded-2xl px-4 py-3.5",
                m.role === "user"
                  ? "ms-auto max-w-[85%] bg-ink text-paper shadow-sm"
                  : "me-auto max-w-[95%] bg-card shadow-card sm:max-w-[90%]",
              )}
            >
              <p className="whitespace-pre-wrap text-sm leading-relaxed">{plainReply(m.content)}</p>

              {m.meta.emailDraft ? (
                <EmailDraftCard
                  draft={ws.emailDrafts.find((d) => d.id === m.meta.emailDraft?.id) ?? m.meta.emailDraft}
                  compact
                />
              ) : null}

              {m.meta.billProposal ? <BillProposalCard proposal={m.meta.billProposal} /> : null}

              {m.meta.proposal?.blocks.length ? (
                <div className="mt-3 space-y-2 rounded-2xl border border-line bg-paper/70 p-3 text-sm">
                  {m.meta.proposal.blocks.map((b) => (
                    <div key={`${b.start}-${b.title}`} className="flex items-center justify-between gap-2 border-b border-line/70 pb-1.5 last:border-0 last:pb-0">
                      <span className="font-medium">{b.title}</span>
                      <span className="num text-xs text-muted">{b.start.slice(11, 16)}–{b.end.slice(11, 16)}</span>
                    </div>
                  ))}
                  <Button
                    size="sm"
                    intent="primary"
                    onClick={() => void applyProposal({ data: { blocks: m.meta.proposal?.blocks ?? [] } }).then(async (res) => {
                      if (!res.ok) toast.error(res.error);
                      else {
                        toast.success(res.conflicts.length ? `Added. Overlaps: ${res.conflicts.join(", ")}` : "Schedule added");
                        await refresh();
                      }
                    })}
                  >
                    Apply this plan
                  </Button>
                </div>
              ) : null}

              <div className="mt-2.5 flex flex-wrap items-center gap-3 text-xs">
                <span className="opacity-65">
                  {formatWhen(m.createdAt, ws.profile.timezone, lang, { hour: "numeric", minute: "2-digit" })}
                </span>
                {m.role === "assistant" ? (
                  <button type="button" className="inline-flex items-center gap-1 text-muted transition-colors hover:text-ink" onClick={() => void speak(m.content, m.id)}>
                    <Volume2 className="size-3.5" /> {playingId === m.id ? t("assistant.stopAudio") : t("assistant.readAloud")}
                  </button>
                ) : null}
                {m.meta.created?.length ? (
                  <button
                    type="button"
                    className="font-medium text-accent transition-opacity hover:opacity-80"
                    onClick={() => void undoCreated({ data: { items: m.meta.created ?? [] } }).then(async (res) => {
                      if (!res.ok) toast.error(res.error);
                      else { toast.success("Undone"); await refresh(); }
                    })}
                  >
                    Undo
                  </button>
                ) : null}
                {m.meta.pending ? (
                  <Button
                    size="sm"
                    intent="danger"
                    onClick={() => void confirmDelete({ data: { type: String(m.meta.pending?.args.type ?? ""), id: Number(m.meta.pending?.args.id) } }).then(async (res) => {
                      if (!res.ok) toast.error(res.error);
                      else { toast.success("Deleted"); await refresh(); }
                    })}
                  >
                    Confirm delete
                  </Button>
                ) : null}
              </div>
            </article>
          ))}

          {/* Optimistic user bubble while streaming */}
          {busy && pendingUserText ? (
            <article className="animate-page-in ms-auto max-w-[85%] rounded-2xl bg-ink px-4 py-3.5 text-paper shadow-sm">
              <p className="whitespace-pre-wrap text-sm leading-relaxed">{pendingUserText}</p>
            </article>
          ) : null}

          {/* Live streaming assistant bubble */}
          {busy ? (
            <article className="animate-page-in me-auto max-w-[95%] rounded-2xl bg-card px-4 py-3.5 shadow-card sm:max-w-[90%]">
              {streamText ? (
                <p className="whitespace-pre-wrap text-sm leading-relaxed">
                  {plainReply(streamText)}
                  <span className="stream-caret" aria-hidden="true" />
                </p>
              ) : null}
              {streamMeta.emailDraft ? <EmailDraftCard draft={streamMeta.emailDraft} compact /> : null}
              {streamMeta.billProposal ? <BillProposalCard proposal={streamMeta.billProposal} /> : null}
              {statusLabel ? (
                <div className={cn("inline-flex items-center gap-2.5 text-xs font-medium text-muted", streamText && "mt-2.5")}>
                  <ThinkingDots />
                  <span>{statusLabel}</span>
                </div>
              ) : null}
            </article>
          ) : null}
          <div ref={endRef} />
        </div>

        {showJump && (messages.length > 0 || busy) ? (
          <Button
            intent="quiet"
            className="mb-2 self-center"
            onClick={() => {
              followLatest.current = true;
              setShowJump(false);
              const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
              endRef.current?.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "end" });
            }}
          >
            Jump to latest
          </Button>
        ) : null}
        <form
          className="sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-10 mt-auto rounded-3xl border border-line bg-card p-2 shadow-card transition-[border-color,box-shadow] focus-within:border-accent/60 focus-within:shadow-card-hover md:bottom-4"
          onSubmit={(e) => { e.preventDefault(); void send(text); }}
        >
          {attachment ? (
            <div className="mb-1.5 flex items-center gap-2.5 px-2 pt-1">
              <div className="flex items-center gap-2 rounded-xl border border-line bg-paper px-2.5 py-1.5 text-xs">
                {attachment.kind === "image" && attachment.previewUrl ? (
                  <img src={attachment.previewUrl} alt={attachment.name} className="size-8 rounded-md object-cover" />
                ) : (
                  <FileText className="size-4 text-accent" />
                )}
                <span className="max-w-48 truncate font-medium">{attachment.name}</span>
                <button
                  type="button"
                  aria-label="Remove attachment"
                  onClick={() => setAttachment(null)}
                  className="grid size-5 place-items-center rounded-full text-muted hover:bg-ink/10 hover:text-ink"
                >
                  <X className="size-3" />
                </button>
              </div>
            </div>
          ) : null}

          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void send(text);
              }
            }}
            rows={2}
            placeholder={listening ? t("assistant.voiceInput") : t("assistant.placeholder")}
            className="w-full resize-none bg-transparent px-3 pt-2 text-sm outline-none placeholder:text-muted/70"
          />
          <div className="flex items-center justify-between gap-2 px-1 pb-0.5 pt-1">
            <div className="flex items-center gap-1">
              <label className="grid size-9 cursor-pointer place-items-center rounded-full text-muted transition-colors hover:bg-ink/6 hover:text-ink" title="Attach image, PDF, or text file">
                <Paperclip className="size-4" />
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif,application/pdf,.txt,.md,.csv,.json"
                  className="sr-only"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void attach(f);
                    e.target.value = "";
                  }}
                />
              </label>
              <button
                type="button"
                aria-label={listening ? "Stop listening" : "Speak"}
                onClick={toggleListen}
                className={cn(
                  "relative grid size-9 place-items-center rounded-full transition-colors",
                  listening ? "bg-danger/15 text-danger" : "text-muted hover:bg-ink/6 hover:text-ink",
                )}
              >
                {listening ? <Square className="size-3.5" /> : <Mic className="size-4" />}
              </button>
            </div>
            <Button type="submit" size="sm" intent="primary" disabled={busy || (!text.trim() && !attachment)}>
              <Send className="size-3.5" />
              {t("common.send")}
            </Button>
          </div>
        </form>
        </div>
      </section>
    </div>
  );
}
