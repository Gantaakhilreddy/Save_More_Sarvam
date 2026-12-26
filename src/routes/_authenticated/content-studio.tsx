import { createFileRoute } from "@tanstack/react-router";
import {
  AudioLines,
  Download,
  Film,
  Languages,
  Loader2,
  Mic2,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { useI18n } from "@/components/life/i18n-provider";
import { Badge, Button, Card, Field, PageHead, Select, TextArea, TextInput } from "@/components/life/ui";
import { getBearerToken } from "@/lib/auth/client";
import {
  deleteStudioProject,
  generateStudioScript,
  listContentStudio,
  saveVoiceProfile,
} from "@/lib/lifeos/api";
import { SUPPORTED_LANGUAGES } from "@/lib/lifeos/i18n";
import { formatWhen } from "@/lib/lifeos/logic";
import { useLife } from "@/lib/lifeos/store";
import type { ContentJobRecord, StudioProjectRecord } from "@/lib/lifeos/studio-agents.server";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/content-studio")({ component: ContentStudioPage });

type Tab = "voiceover" | "script" | "dubbing" | "voices";

const PERSONA_BY_LANG: Record<string, string> = {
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

function ContentStudioPage() {
  const ws = useLife((s) => s.ws);
  const { t, lang } = useI18n();
  const [tab, setTab] = useState<Tab>("voiceover");
  const [jobs, setJobs] = useState<ContentJobRecord[]>([]);
  const [projects, setProjects] = useState<StudioProjectRecord[]>([]);

  // Voiceover narration state
  const [voTitle, setVoTitle] = useState("Daily Briefing Audio");
  const [voText, setVoText] = useState("");
  const [voLang, setVoLang] = useState("en-IN");
  const [voBusy, setVoBusy] = useState(false);
  const [audioUrl, setAudioUrl] = useState("");

  // Script & translation state
  const [scTitle, setScTitle] = useState("");
  const [scSource, setScSource] = useState("");
  const [scLang, setScLang] = useState("hi-IN");
  const [scOutput, setScOutput] = useState("");
  const [scBusy, setScBusy] = useState(false);

  // Dubbing state
  const [dubTitle, setDubTitle] = useState("");
  const [dubLang, setDubLang] = useState("hi-IN");
  const [dubFile, setDubFile] = useState<File | null>(null);
  const [dubBusy, setDubBusy] = useState(false);

  // Voice persona profile state
  const [vpName, setVpName] = useState("");
  const [vpLang, setVpLang] = useState("en-IN");
  const [vpNotes, setVpNotes] = useState("");
  const [vpBusy, setVpBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await listContentStudio();
      setJobs(data.jobs);
      setProjects(data.projects);
    } catch {
      toast.error("Could not load Content Studio history.");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function generateVoiceover() {
    if (!voText.trim() || voBusy) return;
    setVoBusy(true);
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      const token = getBearerToken();
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch("/api/ai/content-studio", {
        method: "POST",
        headers,
        body: JSON.stringify({
          title: voTitle.trim() || "Audio summary",
          text: voText.trim(),
          kind: "briefing_audio",
          languageCode: voLang,
          speaker: PERSONA_BY_LANG[voLang] || "shubh_en_narration",
        }),
      });
      const data = (await res.json()) as { ok?: boolean; audioBase64?: string; error?: string };
      if (!data.ok || !data.audioBase64) {
        toast.error(data.error || "Could not generate voiceover audio.");
        return;
      }
      setAudioUrl(`data:audio/wav;base64,${data.audioBase64}`);
      toast.success("Voiceover audio generated");
      await load();
    } finally {
      setVoBusy(false);
    }
  }

  async function runScript(translateOnly: boolean) {
    if (!scSource.trim() || scBusy) return;
    setScBusy(true);
    try {
      const res = await generateStudioScript({
        data: {
          title: scTitle.trim() || "Multilingual script",
          sourceText: scSource.trim(),
          targetLanguageCode: scLang,
          translateOnly,
        },
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setScOutput(res.outputText);
      toast.success(translateOnly ? "Translated script saved" : "Narration script generated");
      await load();
    } finally {
      setScBusy(false);
    }
  }

  async function submitDubbing() {
    if (!dubFile || dubBusy) return;
    setDubBusy(true);
    try {
      const form = new FormData();
      form.append("file", dubFile);
      form.append("title", dubTitle.trim() || dubFile.name);
      form.append("target_language_code", dubLang);
      const headers: Record<string, string> = {};
      const token = getBearerToken();
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch("/api/ai/content-studio", { method: "POST", headers, body: form });
      const data = (await res.json()) as { ok?: boolean; jobId?: string; error?: string };
      if (!data.ok) {
        toast.error(data.error || "Dubbing job could not be submitted right now.");
      } else {
        toast.success(`Dubbing job queued (${data.jobId || "pending"})`);
        setDubFile(null);
        setDubTitle("");
      }
      await load();
    } finally {
      setDubBusy(false);
    }
  }

  async function handleSaveVoiceProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!vpName.trim()) return;
    setVpBusy(true);
    try {
      const res = await saveVoiceProfile({
        data: {
          name: vpName.trim(),
          languageCode: vpLang,
          speaker: PERSONA_BY_LANG[vpLang] || "shubh_en_narration",
          notes: vpNotes.trim(),
        },
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Voice persona saved");
      setVpName("");
      setVpNotes("");
      await load();
    } finally {
      setVpBusy(false);
    }
  }

  const tabs: { id: Tab; label: string; icon: typeof AudioLines }[] = [
    { id: "voiceover", label: "Voiceover Audio", icon: Volume2 },
    { id: "script", label: "Script & Translate", icon: Languages },
    { id: "dubbing", label: "Video Dubbing", icon: Film },
    { id: "voices", label: "Voice Personas", icon: Mic2 },
  ];

  return (
    <div className="space-y-6">
      <PageHead
        title={t("nav.contentStudio")}
        lede="Generate multilingual voiceovers, narration scripts, translations, dubbing jobs, and voice persona profiles across 10 Indian languages."
      />

      <div className="inline-flex flex-wrap gap-1 rounded-2xl bg-card p-1.5 shadow-card">
        {tabs.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={cn(
                "inline-flex h-9 items-center gap-2 rounded-xl px-3.5 text-xs font-medium transition-colors",
                tab === item.id ? "bg-ink text-paper" : "text-muted hover:bg-ink/5 hover:text-ink",
              )}
            >
              <Icon className="size-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {tab === "voiceover" ? (
        <div className="grid gap-5 lg:grid-cols-[1.2fr_1fr]">
          <Card className="space-y-3">
            <h2 className="font-display text-xl">Generate Spoken Audio (Bulbul v4 Flash)</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Title">
                <TextInput value={voTitle} onChange={(e) => setVoTitle(e.target.value)} />
              </Field>
              <Field label="Language & Persona">
                <Select value={voLang} onChange={(e) => setVoLang(e.target.value)}>
                  {SUPPORTED_LANGUAGES.map((l) => (
                    <option key={l.bcp47} value={l.bcp47}>{l.label} ({l.englishName})</option>
                  ))}
                </Select>
              </Field>
            </div>
            <Field label="Text to narrate">
              <TextArea
                value={voText}
                onChange={(e) => setVoText(e.target.value)}
                placeholder="Paste your daily briefing, note, document summary, or script…"
                className="min-h-32"
              />
            </Field>
            <div className="flex flex-wrap items-center gap-2">
              <Button intent="primary" disabled={!voText.trim() || voBusy} onClick={() => void generateVoiceover()}>
                {voBusy ? <Loader2 className="size-4 animate-spin" /> : <AudioLines className="size-4" />}
                Generate Voiceover
              </Button>
              {audioUrl ? (
                <a href={audioUrl} download={`${voTitle.replace(/\s+/g, "-") || "voiceover"}.wav`} className="inline-flex h-10 items-center gap-1.5 rounded-full border border-line bg-card px-4 text-xs font-medium hover:bg-paper">
                  <Download className="size-3.5" /> Download WAV
                </a>
              ) : null}
            </div>
            {audioUrl ? (
              <audio controls src={audioUrl} className="mt-2 w-full" />
            ) : null}
          </Card>

          <Card className="space-y-3">
            <h3 className="font-display text-lg">Recent Audio Jobs</h3>
            {jobs.length === 0 ? (
              <p className="text-xs text-muted">Generated audio and dubbing jobs will appear here.</p>
            ) : (
              <ul className="max-h-72 space-y-2 overflow-y-auto">
                {jobs.map((j) => (
                  <li key={j.id} className="rounded-xl border border-line bg-paper/60 p-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-medium text-ink">{j.title}</span>
                      <Badge tone={j.status === "completed" ? "good" : j.status === "error" ? "warn" : "neutral"}>{j.status}</Badge>
                    </div>
                    <p className="mt-1 text-muted">
                      {j.kind} · {j.languageCode}
                      {ws ? ` · ${formatWhen(j.createdAt, ws.profile.timezone, lang, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}` : ""}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      ) : null}

      {tab === "script" ? (
        <div className="grid gap-5 lg:grid-cols-2">
          <Card className="space-y-3">
            <h2 className="font-display text-xl">Multilingual Script & Translator</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Project title">
                <TextInput value={scTitle} onChange={(e) => setScTitle(e.target.value)} placeholder="e.g. Monthly Savings Summary" />
              </Field>
              <Field label="Target language">
                <Select value={scLang} onChange={(e) => setScLang(e.target.value)}>
                  {SUPPORTED_LANGUAGES.map((l) => (
                    <option key={l.bcp47} value={l.bcp47}>{l.label} ({l.englishName})</option>
                  ))}
                </Select>
              </Field>
            </div>
            <Field label="Source topic or text">
              <TextArea value={scSource} onChange={(e) => setScSource(e.target.value)} placeholder="Describe the video/audio script or paste text to translate…" className="min-h-32" />
            </Field>
            <div className="flex flex-wrap gap-2">
              <Button intent="primary" disabled={!scSource.trim() || scBusy} onClick={() => void runScript(false)}>
                {scBusy ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
                Write narration script
              </Button>
              <Button intent="quiet" disabled={!scSource.trim() || scBusy} onClick={() => void runScript(true)}>
                <Languages className="size-4" /> Translate directly
              </Button>
            </div>
          </Card>
          <Card className="space-y-3">
            <h3 className="font-display text-lg">Output</h3>
            <TextArea value={scOutput} onChange={(e) => setScOutput(e.target.value)} placeholder="Generated script appears here…" className="min-h-44" />
            {scOutput ? (
              <Button
                intent="quiet"
                onClick={() => {
                  setVoTitle(scTitle || "Script voiceover");
                  setVoText(scOutput);
                  setVoLang(scLang);
                  setTab("voiceover");
                }}
              >
                <Volume2 className="size-4" /> Send to Voiceover Audio
              </Button>
            ) : null}
          </Card>
        </div>
      ) : null}

      {tab === "dubbing" ? (
        <Card className="max-w-2xl space-y-4">
          <h2 className="font-display text-xl">Video & Audio Dubbing</h2>
          <p className="text-sm text-muted">
            Upload a video or audio clip (up to 20 MB) to submit a multilingual dubbing job via the backend Content Studio gateway.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Job title">
              <TextInput value={dubTitle} onChange={(e) => setDubTitle(e.target.value)} placeholder="Product walkthrough (Hindi)" />
            </Field>
            <Field label="Target language">
              <Select value={dubLang} onChange={(e) => setDubLang(e.target.value)}>
                {SUPPORTED_LANGUAGES.map((l) => (
                  <option key={l.bcp47} value={l.bcp47}>{l.label} ({l.englishName})</option>
                ))}
              </Select>
            </Field>
          </div>
          <label className="flex cursor-pointer items-center justify-center gap-2 rounded-2xl border border-dashed border-line bg-paper/60 p-6 text-sm text-muted hover:border-accent hover:text-ink">
            <Upload className="size-4" />
            <span>{dubFile ? `${dubFile.name} (${(dubFile.size / 1024 / 1024).toFixed(2)} MB)` : "Select audio or video file (MP4, MP3, WAV, WebM)"}</span>
            <input
              type="file"
              accept="audio/*,video/*"
              className="sr-only"
              onChange={(e) => setDubFile(e.target.files?.[0] ?? null)}
            />
          </label>
          <Button intent="primary" disabled={!dubFile || dubBusy} onClick={() => void submitDubbing()}>
            {dubBusy ? <Loader2 className="size-4 animate-spin" /> : <Film className="size-4" />}
            Submit Dubbing Job
          </Button>
          <p className="text-xs text-muted">
            Note: Automated video dubbing requires an enabled Sarvam Studio dubbing endpoint on your API account; if unavailable, the job is logged honestly with status <code>error</code>.
          </p>
        </Card>
      ) : null}

      {tab === "voices" ? (
        <div className="grid gap-5 lg:grid-cols-2">
          <Card className="space-y-3">
            <h2 className="font-display text-xl">Voice Personas & Cloning Profiles</h2>
            <p className="text-xs text-muted">
              Verified built-in Bulbul v4 Flash persona speakers are ready across all 10 Indian languages. Custom acoustic voice cloning requires manual enrollment in Sarvam Content Studio; you can save target persona notes here.
            </p>
            <form className="space-y-3" onSubmit={(e) => void handleSaveVoiceProfile(e)}>
              <Field label="Profile name">
                <TextInput value={vpName} onChange={(e) => setVpName(e.target.value)} placeholder="e.g. Warm Telugu Narrator" required />
              </Field>
              <Field label="Language">
                <Select value={vpLang} onChange={(e) => setVpLang(e.target.value)}>
                  {SUPPORTED_LANGUAGES.map((l) => (
                    <option key={l.bcp47} value={l.bcp47}>{l.label} ({l.englishName})</option>
                  ))}
                </Select>
              </Field>
              <Field label="Style / cloning notes">
                <TextArea value={vpNotes} onChange={(e) => setVpNotes(e.target.value)} placeholder="Tone, pacing, or custom studio voice reference" className="min-h-20" />
              </Field>
              <Button intent="primary" type="submit" disabled={vpBusy}>Save persona profile</Button>
            </form>
          </Card>

          <Card className="space-y-3">
            <h3 className="font-display text-lg">Saved Studio Projects & Profiles</h3>
            {projects.length === 0 ? (
              <p className="text-xs text-muted">No saved scripts or voice profiles yet.</p>
            ) : (
              <ul className="max-h-72 space-y-2 overflow-y-auto">
                {projects.map((p) => (
                  <li key={p.id} className="flex items-start justify-between gap-2 rounded-xl border border-line bg-paper/60 p-2.5 text-xs">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-ink">{p.title}</p>
                      <p className="text-muted">{p.kind} · {p.languageCode} · {p.speaker}</p>
                    </div>
                    <Button
                      size="icon"
                      intent="ghost"
                      aria-label="Delete project"
                      onClick={() => void deleteStudioProject({ data: { id: p.id } }).then(() => load())}
                    >
                      <Trash2 className="size-3.5 text-muted hover:text-danger" />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      ) : null}
    </div>
  );
}
