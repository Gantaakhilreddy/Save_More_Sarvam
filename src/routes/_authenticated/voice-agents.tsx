import { createFileRoute } from "@tanstack/react-router";
import {
  Bot,
  CheckCircle2,
  Mic,
  PhoneCall,
  Play,
  Plus,
  Rocket,
  Send,
  Square,
  Trash2,
  Volume2,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useI18n } from "@/components/life/i18n-provider";
import { SectionIntro } from "@/components/life/section-intro";
import { Badge, Button, Card, Empty, Field, Modal, Select, TextArea, TextInput } from "@/components/life/ui";
import { getBearerToken } from "@/lib/auth/client";
import {
  createVoiceAgent,
  deleteVoiceAgent,
  listVoiceAgents,
  logVoiceAgentTurn,
  toggleVoiceAgentDeploy,
} from "@/lib/lifeos/api";
import { SUPPORTED_LANGUAGES } from "@/lib/lifeos/i18n";
import { formatWhen } from "@/lib/lifeos/logic";
import { useLife } from "@/lib/lifeos/store";
import type { VoiceAgentLogRecord, VoiceAgentRecord } from "@/lib/lifeos/studio-agents.server";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/voice-agents")({ component: VoiceAgentsPage });

const PERSONA_SPEAKERS: Record<string, string> = {
  "en-IN": "shubh_en_narration",
  "hi-IN": "sanchita_hi_assistant",
  "te-IN": "kavitha_te_conversation",
  "ta-IN": "nila_ta_customer",
  "kn-IN": "chaitra_kn_conversation",
  "mr-IN": "ishita_mr_conversational",
  "bn-IN": "roopa_bn_conversational",
  "gu-IN": "pooja_gu_conversational",
  "ml-IN": "anagha_ml_companion",
  "pa-IN": "anand_pa_conversation",
};

const CAPABILITIES = ["tasks", "calendar", "money", "reminders", "memory", "email"] as const;

function VoiceAgentsPage() {
  const ws = useLife((s) => s.ws);
  const { t, lang } = useI18n();
  const [agents, setAgents] = useState<VoiceAgentRecord[]>([]);
  const [logs, setLogs] = useState<VoiceAgentLogRecord[]>([]);
  const [voiceCallingConfigured, setVoiceCallingConfigured] = useState(false);
  const [loading, setLoading] = useState(true);
  const [openCreate, setOpenCreate] = useState(false);
  const [activeAgent, setActiveAgent] = useState<VoiceAgentRecord | null>(null);

  // Create form
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [languageCode, setLanguageCode] = useState("en-IN");
  const [systemPrompt, setSystemPrompt] = useState("You are a calm, helpful personal LifeOS voice assistant. Keep replies short and natural for speech.");
  const [externalAppId, setExternalAppId] = useState("");
  const [caps, setCaps] = useState<string[]>(["tasks", "calendar", "money", "reminders"]);
  const [saving, setSaving] = useState(false);

  // Test console
  const [testText, setTestText] = useState("");
  const [testBusy, setTestBusy] = useState(false);
  const [testReply, setTestReply] = useState("");
  const [speakReply, setSpeakReply] = useState(true);
  const [recording, setRecording] = useState(false);
  const mediaRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Outbound call
  const [callAgent, setCallAgent] = useState<VoiceAgentRecord | null>(null);
  const [phone, setPhone] = useState("");
  const [callConfirmed, setCallConfirmed] = useState(false);
  const [calling, setCalling] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await listVoiceAgents();
      setAgents(data.agents);
      setLogs(data.logs);
      setVoiceCallingConfigured(data.voiceCallingConfigured);
      if (data.agents.length && !activeAgent) setActiveAgent(data.agents[0]);
    } catch {
      toast.error("Could not load voice agents.");
    } finally {
      setLoading(false);
    }
  }, [activeAgent]);

  useEffect(() => {
    void load();
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      const res = await createVoiceAgent({
        data: {
          name: name.trim(),
          description: description.trim(),
          languageCode,
          speaker: PERSONA_SPEAKERS[languageCode] || "shubh_en_narration",
          systemPrompt: systemPrompt.trim(),
          externalAppId: externalAppId.trim(),
          capabilities: caps,
        },
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Voice agent created");
      setName("");
      setDescription("");
      setExternalAppId("");
      setOpenCreate(false);
      await load();
    } finally {
      setSaving(false);
    }
  }

  async function playWav(base64: string) {
    try {
      audioRef.current?.pause();
      const a = new Audio(`data:audio/wav;base64,${base64}`);
      audioRef.current = a;
      await a.play();
    } catch {
      // Browser autoplay restriction
    }
  }

  async function sendTextTurn() {
    if (!testText.trim() || !activeAgent || testBusy) return;
    const prompt = testText.trim();
    setTestBusy(true);
    setTestReply("");
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      const token = getBearerToken();
      if (token) headers.Authorization = `Bearer ${token}`;

      const res = await fetch("/api/assistant/stream", {
        method: "POST",
        headers,
        body: JSON.stringify({
          text: prompt,
          conversationId: null,
          responseLanguage: activeAgent.languageCode.split("-")[0],
        }),
      });
      const raw = await res.text();
      let reply = "";
      for (const line of raw.split(/\r?\n/)) {
        if (!line.startsWith("data:")) continue;
        try {
          const ev = JSON.parse(line.slice(5).trim()) as { type?: string; text?: string };
          if (ev.type === "token" && ev.text) reply += ev.text;
        } catch {
          // ignore
        }
      }
      const cleanReply = reply.trim() || "Done.";
      setTestReply(cleanReply);
      setTestText("");
      await logVoiceAgentTurn({
        data: {
          agentId: activeAgent.id,
          mode: "in_app",
          languageCode: activeAgent.languageCode,
          transcript: prompt,
          reply: cleanReply,
          status: "ok",
        },
      });
      if (speakReply) {
        const ttsRes = await fetch("/api/ai/speak", {
          method: "POST",
          headers,
          body: JSON.stringify({
            text: cleanReply.slice(0, 1000),
            languageCode: activeAgent.languageCode,
            speaker: activeAgent.speaker,
          }),
        });
        if (ttsRes.ok) {
          const tj = (await ttsRes.json()) as { ok?: boolean; audioBase64?: string };
          if (tj.ok && tj.audioBase64) await playWav(tj.audioBase64);
        }
      }
      await load();
    } catch {
      toast.error("Voice agent turn failed.");
    } finally {
      setTestBusy(false);
    }
  }

  async function toggleMic() {
    if (!activeAgent) return;
    if (recording && mediaRef.current) {
      mediaRef.current.stop();
      setRecording(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      chunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((tr) => tr.stop());
        const blob = new Blob(chunksRef.current, { type: "audio/webm" });
        const form = new FormData();
        form.append("file", blob, "turn.webm");
        form.append("language_code", activeAgent.languageCode);
        form.append("speaker", activeAgent.speaker);
        form.append("speak_reply", speakReply ? "true" : "false");
        setTestBusy(true);
        try {
          const headers: Record<string, string> = {};
          const token = getBearerToken();
          if (token) headers.Authorization = `Bearer ${token}`;
          const res = await fetch("/api/ai/voice-agent", { method: "POST", headers, body: form });
          const data = (await res.json()) as {
            ok?: boolean;
            transcript?: string;
            reply?: string;
            audioBase64?: string;
            error?: string;
          };
          if (!data.ok) {
            toast.error(data.error || "Voice processing failed.");
            return;
          }
          setTestReply(data.reply || "");
          await logVoiceAgentTurn({
            data: {
              agentId: activeAgent.id,
              mode: "in_app",
              languageCode: activeAgent.languageCode,
              transcript: data.transcript || "",
              reply: data.reply || "",
              status: "ok",
            },
          });
          if (data.audioBase64) await playWav(data.audioBase64);
          await load();
        } finally {
          setTestBusy(false);
        }
      };
      mediaRef.current = rec;
      rec.start();
      setRecording(true);
    } catch {
      toast.error("Microphone access is unavailable in this browser.");
    }
  }

  async function placeOutboundCall() {
    if (!callAgent || !phone.trim() || !callConfirmed) return;
    setCalling(true);
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      const token = getBearerToken();
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch("/api/ai/voice-agent", {
        method: "POST",
        headers,
        body: JSON.stringify({
          mode: "outbound_call",
          appId: callAgent.externalAppId,
          phoneNumber: phone.trim(),
          confirmed: true,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!data.ok) {
        toast.error(data.error || "Outbound call could not be started.");
        await logVoiceAgentTurn({
          data: { agentId: callAgent.id, mode: "outbound_call", languageCode: callAgent.languageCode, transcript: phone, reply: data.error || "failed", status: "error" },
        });
        return;
      }
      toast.success("Outbound voice agent call initiated");
      await logVoiceAgentTurn({
        data: { agentId: callAgent.id, mode: "outbound_call", languageCode: callAgent.languageCode, transcript: phone, reply: "Call initiated", status: "ok" },
      });
      setCallAgent(null);
      setPhone("");
      setCallConfirmed(false);
      await load();
    } finally {
      setCalling(false);
    }
  }

  return (
    <div className="space-y-6">
      <SectionIntro
        icon={Bot}
        badge="Voice Assistants"
        title={t("nav.voiceAgents")}
        description="Create and talk to custom voice helpers in your preferred language. Choose a voice, decide what they can help with, and test conversations right here."
        tone="violet"
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={voiceCallingConfigured ? "good" : "warn"}>
              <PhoneCall className="size-3" />
              {voiceCallingConfigured ? "Phone calling ready" : "In-app voice ready"}
            </Badge>
            <Button intent="primary" onClick={() => setOpenCreate(true)}>
              <Plus className="size-4" />
              New Voice Agent
            </Button>
          </div>
        }
      />

      <div className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <div className="space-y-3">
          {loading ? (
            <Card><p className="text-sm text-muted">{t("common.loading")}</p></Card>
          ) : agents.length === 0 ? (
            <Empty
              title="No voice agents yet"
              body="Create your first conversational voice agent to test live multilingual turns or deploy an outbound calling agent."
              action={<Button intent="primary" onClick={() => setOpenCreate(true)}><Plus className="size-4" /> Create agent</Button>}
            />
          ) : (
            agents.map((ag) => {
              const selected = activeAgent?.id === ag.id;
              return (
                <div
                  key={ag.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => setActiveAgent(ag)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") setActiveAgent(ag);
                  }}
                  className={cn("rounded-2xl transition-all", selected && "ring-2 ring-accent/40")}
                >
                <Card className="cursor-pointer">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
                        <Bot className="size-5" />
                      </span>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-display text-lg">{ag.name}</h3>
                          <Badge tone={ag.deployed ? "good" : "neutral"}>
                            {ag.deployed ? <><CheckCircle2 className="size-3" /> Deployed</> : "Draft"}
                          </Badge>
                          <Badge tone="accent">{ag.languageCode}</Badge>
                        </div>
                        {ag.description ? <p className="mt-1 text-xs text-muted">{ag.description}</p> : null}
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {ag.capabilities.map((cap) => (
                            <span key={cap} className="rounded-full border border-line bg-paper px-2 py-0.5 text-[11px] capitalize text-muted">
                              {cap}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                      <Button
                        size="sm"
                        intent={ag.deployed ? "quiet" : "primary"}
                        onClick={() => void toggleVoiceAgentDeploy({ data: { id: ag.id, deployed: !ag.deployed } }).then(() => {
                          toast.success(ag.deployed ? "Agent moved to Draft" : "Agent deployed");
                          void load();
                        })}
                      >
                        <Rocket className="size-3.5" />
                        {ag.deployed ? "Pause" : "Deploy"}
                      </Button>
                      {ag.externalAppId && voiceCallingConfigured ? (
                        <Button size="sm" intent="quiet" onClick={() => { setCallAgent(ag); setCallConfirmed(false); }}>
                          <PhoneCall className="size-3.5" /> Call
                        </Button>
                      ) : null}
                      <Button
                        size="icon"
                        intent="ghost"
                        aria-label="Delete agent"
                        onClick={() => void deleteVoiceAgent({ data: { id: ag.id } }).then(() => {
                          if (activeAgent?.id === ag.id) setActiveAgent(null);
                          void load();
                        })}
                      >
                        <Trash2 className="size-4 text-muted hover:text-danger" />
                      </Button>
                    </div>
                  </div>
                </Card>
                </div>
              );
            })
          )}
        </div>

        {/* Live Voice / Text Test Console */}
        <Card className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-xl">Live Test Console</h2>
              <p className="text-xs text-muted">
                {activeAgent ? `Testing "${activeAgent.name}" (${activeAgent.languageCode})` : "Select or create an agent to test"}
              </p>
            </div>
            <label className="inline-flex items-center gap-1.5 text-xs text-muted">
              <input type="checkbox" checked={speakReply} onChange={(e) => setSpeakReply(e.target.checked)} className="accent-accent" />
              <Volume2 className="size-3.5" /> Speak
            </label>
          </div>

          <div className="flex gap-2">
            <TextInput
              value={testText}
              onChange={(e) => setTestText(e.target.value)}
              disabled={!activeAgent || testBusy}
              placeholder="Ask in any supported language or tap mic…"
              onKeyDown={(e) => {
                if (e.key === "Enter") void sendTextTurn();
              }}
            />
            <Button
              intent={recording ? "danger" : "quiet"}
              disabled={!activeAgent || testBusy}
              onClick={() => void toggleMic()}
              aria-label={recording ? "Stop recording" : "Record voice turn"}
            >
              {recording ? <Square className="size-4" /> : <Mic className="size-4" />}
            </Button>
            <Button intent="primary" disabled={!activeAgent || !testText.trim() || testBusy} onClick={() => void sendTextTurn()}>
              {testBusy ? <Play className="size-4 animate-pulse" /> : <Send className="size-4" />}
            </Button>
          </div>

          {testReply ? (
            <div className="rounded-2xl border border-line bg-paper p-3.5 text-sm leading-relaxed">
              <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-accent">Agent Reply</p>
              <p className="whitespace-pre-wrap">{testReply}</p>
            </div>
          ) : null}

          <div className="space-y-2 border-t border-line pt-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted">Recent Turns</p>
            {logs.length === 0 ? (
              <p className="text-xs text-muted">No voice agent runs recorded yet.</p>
            ) : (
              <ul className="max-h-56 space-y-2 overflow-y-auto">
                {logs.slice(0, 8).map((l) => (
                  <li key={l.id} className="rounded-xl border border-line bg-paper/60 p-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2 text-muted">
                      <span className="font-medium text-ink">{l.mode === "outbound_call" ? "Outbound call" : "In-app turn"} · {l.languageCode}</span>
                      <span>{ws ? formatWhen(l.createdAt, ws.profile.timezone, lang, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : ""}</span>
                    </div>
                    <p className="mt-1 text-ink">“{l.transcript}”</p>
                    <p className="mt-0.5 line-clamp-2 text-muted">{l.reply}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>
      </div>

      {/* Create Voice Agent Modal */}
      <Modal open={openCreate} onClose={() => setOpenCreate(false)} title="Create Voice Agent">
        <form className="space-y-3" onSubmit={(e) => void handleCreate(e)}>
          <Field label="Agent name">
            <TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Telugu Finance Assistant" required />
          </Field>
          <Field label="Description">
            <TextInput value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Helps review daily bills, tasks, and schedule" />
          </Field>
          <Field label="Primary language">
            <Select value={languageCode} onChange={(e) => setLanguageCode(e.target.value)}>
              {SUPPORTED_LANGUAGES.map((l) => (
                <option key={l.bcp47} value={l.bcp47}>{l.label} ({l.englishName})</option>
              ))}
            </Select>
          </Field>
          <Field label="Instructions / Persona">
            <TextArea value={systemPrompt} onChange={(e) => setSystemPrompt(e.target.value)} className="min-h-24" />
          </Field>
          <Field label="Capabilities">
            <div className="flex flex-wrap gap-1.5">
              {CAPABILITIES.map((c) => {
                const on = caps.includes(c);
                return (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setCaps(on ? caps.filter((x) => x !== c) : [...caps, c])}
                    className={cn("rounded-full px-3 py-1 text-xs capitalize transition-colors", on ? "bg-ink text-paper" : "border border-line bg-card text-muted")}
                  >
                    {c}
                  </button>
                );
              })}
            </div>
          </Field>
          <Field label="External Voice App ID (optional, for outbound calls)">
            <TextInput value={externalAppId} onChange={(e) => setExternalAppId(e.target.value)} placeholder="Optional Samvaad App ID" />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button intent="quiet" type="button" onClick={() => setOpenCreate(false)}>Cancel</Button>
            <Button intent="primary" type="submit" disabled={saving}>{saving ? "Saving…" : "Create agent"}</Button>
          </div>
        </form>
      </Modal>

      {/* Outbound Call Confirmation Modal */}
      <Modal open={Boolean(callAgent)} onClose={() => setCallAgent(null)} title="Confirm Outbound Voice Call">
        <div className="space-y-3 text-sm">
          <p className="text-muted">Place an autonomous voice call using <strong>{callAgent?.name}</strong>.</p>
          <Field label="Phone number (E.164 format)">
            <TextInput value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+919876543210" />
          </Field>
          <label className="flex items-start gap-2 text-xs text-ink">
            <input type="checkbox" checked={callConfirmed} onChange={(e) => setCallConfirmed(e.target.checked)} className="mt-0.5 accent-accent" />
            <span>I explicitly authorize placing this outbound phone call.</span>
          </label>
          <div className="flex justify-end gap-2">
            <Button intent="quiet" onClick={() => setCallAgent(null)}>Cancel</Button>
            <Button intent="primary" disabled={!phone.trim() || !callConfirmed || calling} onClick={() => void placeOutboundCall()}>
              {calling ? "Calling…" : "Start call"}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
