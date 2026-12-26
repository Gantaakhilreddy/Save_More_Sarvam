/**
 * Server-side persistence & orchestration for:
 * 1. Voice Agents (autonomous conversational agents + verified outbound calls)
 * 2. Content Studio (scripts, multilingual voiceovers, dubbing jobs, voice personas)
 * 3. Cowork (LifeOS-native multi-step AI workflow planner & approval-gated executor)
 */
import { getSql, type Sql } from "@/lib/db";
import { PUBLIC_AI_MESSAGES } from "@/lib/lifeos/ai-config.server";
import {
  createEmailDraft,
  createEvent,
  createMemory,
  createReminder,
  createTask,
  ensureProfile,
  logAiAudit,
} from "@/lib/lifeos/data.server";
import { getLanguageMeta, toSarvamLanguageCode } from "@/lib/lifeos/i18n";
import { clip, todayKey } from "@/lib/lifeos/logic";
import {
  hasSarvamKey,
  hasVoiceAgentsKey,
  resolveBulbulV4Speaker,
  sarvamChat,
  sarvamTranslate,
} from "@/lib/lifeos/sarvam.server";

type Row = Record<string, unknown>;

function str(v: unknown): string {
  return v == null ? "" : String(v);
}
function num(v: unknown): number {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
}
function bool(v: unknown): boolean {
  return v === true || v === "t" || v === "true" || v === 1;
}
function iso(v: unknown): string {
  if (v instanceof Date) return v.toISOString();
  return v ? String(v) : "";
}

let schemaReady = false;
async function ensureStudioSchema(sql: Sql) {
  if (schemaReady) return;
  await sql`
    create table if not exists voice_agents (
      id serial primary key,
      user_id text not null,
      name text not null,
      description text not null default '',
      language_code text not null default 'en-IN',
      speaker text not null default 'shubh_en_narration',
      system_prompt text not null default '',
      external_app_id text not null default '',
      capabilities_json text not null default '["tasks","calendar","money","reminders"]',
      deployed boolean not null default false,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    )
  `;
  await sql`
    create table if not exists voice_agent_logs (
      id serial primary key,
      user_id text not null,
      agent_id integer references voice_agents(id) on delete set null,
      mode text not null default 'in_app',
      language_code text not null default 'en-IN',
      transcript text not null default '',
      reply text not null default '',
      status text not null default 'ok',
      created_at timestamptz not null default now()
    )
  `;
  await sql`
    create table if not exists studio_projects (
      id serial primary key,
      user_id text not null,
      kind text not null default 'script',
      title text not null,
      source_text text not null default '',
      output_text text not null default '',
      language_code text not null default 'en-IN',
      speaker text not null default 'shubh_en_narration',
      status text not null default 'draft',
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    )
  `;
  await sql`
    create table if not exists ai_workflows (
      id serial primary key,
      user_id text not null,
      title text not null,
      goal text not null default '',
      steps_json text not null default '[]',
      status text not null default 'awaiting_approval',
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    )
  `;
  await sql`
    create table if not exists content_audio_jobs (
      id serial primary key,
      user_id text not null,
      kind text not null default 'briefing_audio',
      title text not null,
      source_ref text not null default '',
      language_code text not null default 'en-IN',
      external_job_id text not null default '',
      status text not null default 'pending',
      created_at timestamptz not null default now()
    )
  `;
  schemaReady = true;
}

// ---------- Types ----------

export type VoiceAgentRecord = {
  id: number;
  name: string;
  description: string;
  languageCode: string;
  speaker: string;
  systemPrompt: string;
  externalAppId: string;
  capabilities: string[];
  deployed: boolean;
  createdAt: string;
};

export type VoiceAgentLogRecord = {
  id: number;
  agentId: number | null;
  mode: string;
  languageCode: string;
  transcript: string;
  reply: string;
  status: string;
  createdAt: string;
};

export type ContentJobRecord = {
  id: number;
  kind: string;
  title: string;
  sourceRef: string;
  languageCode: string;
  externalJobId: string;
  status: string;
  createdAt: string;
};

export type StudioProjectRecord = {
  id: number;
  kind: string;
  title: string;
  sourceText: string;
  outputText: string;
  languageCode: string;
  speaker: string;
  status: string;
  createdAt: string;
};

export type WorkflowStep = {
  id: string;
  tool: "create_task" | "create_reminder" | "save_memory" | "create_event" | "draft_email";
  title: string;
  args: Record<string, string>;
  enabled: boolean;
  status: "pending" | "done" | "error" | "skipped";
  result?: string;
};

export type WorkflowRecord = {
  id: number;
  title: string;
  goal: string;
  steps: WorkflowStep[];
  status: "draft" | "awaiting_approval" | "running" | "completed" | "cancelled";
  createdAt: string;
  updatedAt: string;
};

// ---------- 1. VOICE AGENTS ----------

export async function listVoiceAgentsData(userId: string) {
  const sql = await ensureProfile(userId);
  await ensureStudioSchema(sql);
  const [agents, logs] = await Promise.all([
    sql<Row>`select * from voice_agents where user_id = ${userId} order by created_at desc`,
    sql<Row>`select * from voice_agent_logs where user_id = ${userId} order by created_at desc limit 30`,
  ]);
  return {
    voiceCallingConfigured: hasVoiceAgentsKey(),
    aiAvailable: hasSarvamKey(),
    agents: agents.map((r): VoiceAgentRecord => {
      let caps: string[] = [];
      try {
        const parsed = JSON.parse(str(r.capabilities_json));
        if (Array.isArray(parsed)) caps = parsed.map(String);
      } catch {
        caps = ["tasks", "calendar", "money", "reminders"];
      }
      return {
        id: num(r.id),
        name: str(r.name),
        description: str(r.description),
        languageCode: str(r.language_code) || "en-IN",
        speaker: str(r.speaker) || resolveBulbulV4Speaker(undefined, str(r.language_code) || "en-IN"),
        systemPrompt: str(r.system_prompt),
        externalAppId: str(r.external_app_id),
        capabilities: caps,
        deployed: bool(r.deployed),
        createdAt: iso(r.created_at),
      };
    }),
    logs: logs.map((r): VoiceAgentLogRecord => ({
      id: num(r.id),
      agentId: r.agent_id == null ? null : num(r.agent_id),
      mode: str(r.mode),
      languageCode: str(r.language_code),
      transcript: str(r.transcript),
      reply: str(r.reply),
      status: str(r.status),
      createdAt: iso(r.created_at),
    })),
  };
}

export async function createVoiceAgentData(
  userId: string,
  input: {
    name: string;
    description?: string;
    languageCode?: string;
    speaker?: string;
    systemPrompt?: string;
    externalAppId?: string;
    capabilities?: string[];
  },
) {
  const sql = await ensureProfile(userId);
  await ensureStudioSchema(sql);
  const name = clip(input.name, 80);
  if (!name) return { ok: false as const, error: "Agent name is required." };
  const lang = clip(input.languageCode, 12) || "en-IN";
  const speaker = resolveBulbulV4Speaker(input.speaker, lang);
  const caps = (input.capabilities ?? ["tasks", "calendar", "money", "reminders"])
    .filter((c) => ["tasks", "calendar", "money", "reminders", "memory", "email"].includes(c));
  const rows = await sql<{ id: number }>`
    insert into voice_agents (user_id, name, description, language_code, speaker, system_prompt, external_app_id, capabilities_json, deployed)
    values (
      ${userId}, ${name}, ${clip(input.description, 240)}, ${lang}, ${speaker},
      ${clip(input.systemPrompt, 1500)}, ${clip(input.externalAppId, 120)}, ${JSON.stringify(caps)}, false
    )
    returning id
  `;
  return { ok: true as const, id: rows[0]?.id ?? 0 };
}

export async function toggleVoiceAgentDeployData(userId: string, id: number, deployed: boolean) {
  const sql = await ensureProfile(userId);
  await ensureStudioSchema(sql);
  await sql`
    update voice_agents set deployed = ${deployed}, updated_at = now()
    where id = ${id} and user_id = ${userId}
  `;
  return { ok: true as const };
}

export async function deleteVoiceAgentData(userId: string, id: number) {
  const sql = await ensureProfile(userId);
  await ensureStudioSchema(sql);
  await sql`delete from voice_agents where id = ${id} and user_id = ${userId}`;
  return { ok: true as const };
}

export async function logVoiceAgentTurnData(
  userId: string,
  input: { agentId?: number | null; mode: string; languageCode: string; transcript: string; reply: string; status: string },
) {
  const sql = await ensureProfile(userId);
  await ensureStudioSchema(sql);
  await sql`
    insert into voice_agent_logs (user_id, agent_id, mode, language_code, transcript, reply, status)
    values (
      ${userId}, ${input.agentId ?? null}, ${clip(input.mode, 24) || "in_app"},
      ${clip(input.languageCode, 12) || "en-IN"}, ${clip(input.transcript, 1000)},
      ${clip(input.reply, 2000)}, ${clip(input.status, 16) || "ok"}
    )
  `;
  return { ok: true as const };
}

// ---------- 2. CONTENT STUDIO ----------

export async function listContentStudioData(userId: string) {
  const sql = await ensureProfile(userId);
  await ensureStudioSchema(sql);
  const [jobs, projects] = await Promise.all([
    sql<Row>`select * from content_audio_jobs where user_id = ${userId} order by created_at desc limit 30`,
    sql<Row>`select * from studio_projects where user_id = ${userId} order by created_at desc limit 30`,
  ]);
  return {
    aiAvailable: hasSarvamKey(),
    jobs: jobs.map((r): ContentJobRecord => ({
      id: num(r.id),
      kind: str(r.kind),
      title: str(r.title),
      sourceRef: str(r.source_ref),
      languageCode: str(r.language_code),
      externalJobId: str(r.external_job_id),
      status: str(r.status),
      createdAt: iso(r.created_at),
    })),
    projects: projects.map((r): StudioProjectRecord => ({
      id: num(r.id),
      kind: str(r.kind),
      title: str(r.title),
      sourceText: str(r.source_text),
      outputText: str(r.output_text),
      languageCode: str(r.language_code),
      speaker: str(r.speaker),
      status: str(r.status),
      createdAt: iso(r.created_at),
    })),
  };
}

export async function generateStudioScriptData(
  userId: string,
  input: { title: string; sourceText: string; targetLanguageCode: string; translateOnly?: boolean },
) {
  const sql = await ensureProfile(userId);
  await ensureStudioSchema(sql);
  const title = clip(input.title, 120) || "Multilingual Script";
  const source = clip(input.sourceText, 4000);
  const targetLang = clip(input.targetLanguageCode, 12) || "hi-IN";
  if (!source) return { ok: false as const, error: "Enter source text or a topic first." };
  if (!hasSarvamKey()) return { ok: false as const, error: PUBLIC_AI_MESSAGES.unavailable };

  let output = "";
  if (input.translateOnly) {
    const tr = await sarvamTranslate(source, "auto", targetLang, "conversational", userId);
    if (!tr.ok) return { ok: false as const, error: tr.error };
    output = tr.translatedText;
  } else {
    const meta = getLanguageMeta(targetLang);
    const res = await sarvamChat({
      userId,
      model: "sarvam-105b-conversations",
      maxTokens: 900,
      messages: [
        {
          role: "system",
          content: `You are a multilingual content producer. Write a clear, concise, spoken-friendly voiceover narration script in ${meta.englishName} (${meta.label}) ready for text-to-speech. No markdown symbols, no stage directions, no emoji.`,
        },
        { role: "user", content: `Title: ${title}\n\nBrief / Source:\n${source}` },
      ],
    });
    if (!res.ok) return { ok: false as const, error: res.error };
    output = res.content.trim();
  }

  const speaker = resolveBulbulV4Speaker(undefined, targetLang);
  const rows = await sql<{ id: number }>`
    insert into studio_projects (user_id, kind, title, source_text, output_text, language_code, speaker, status)
    values (${userId}, 'script', ${title}, ${source}, ${output}, ${targetLang}, ${speaker}, 'ready')
    returning id
  `;
  return { ok: true as const, id: rows[0]?.id ?? 0, outputText: output, speaker };
}

export async function saveVoiceProfileData(
  userId: string,
  input: { name: string; languageCode: string; speaker: string; notes?: string },
) {
  const sql = await ensureProfile(userId);
  await ensureStudioSchema(sql);
  const name = clip(input.name, 80);
  if (!name) return { ok: false as const, error: "Profile name is required." };
  const lang = clip(input.languageCode, 12) || "en-IN";
  const speaker = resolveBulbulV4Speaker(input.speaker, lang);
  const rows = await sql<{ id: number }>`
    insert into studio_projects (user_id, kind, title, source_text, output_text, language_code, speaker, status)
    values (${userId}, 'voice_profile', ${name}, ${clip(input.notes, 500)}, '', ${lang}, ${speaker}, 'ready')
    returning id
  `;
  return { ok: true as const, id: rows[0]?.id ?? 0 };
}

export async function deleteStudioProjectData(userId: string, id: number) {
  const sql = await ensureProfile(userId);
  await ensureStudioSchema(sql);
  await sql`delete from studio_projects where id = ${id} and user_id = ${userId}`;
  return { ok: true as const };
}

// ---------- 3. COWORK (AUTONOMOUS WORKFLOWS) ----------

function parseSteps(raw: unknown): WorkflowStep[] {
  try {
    const arr = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!Array.isArray(arr)) return [];
    return arr.map((item, idx) => {
      const r = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
      const toolRaw = str(r.tool);
      const tool: WorkflowStep["tool"] =
        toolRaw === "create_reminder" ||
        toolRaw === "save_memory" ||
        toolRaw === "create_event" ||
        toolRaw === "draft_email"
          ? toolRaw
          : "create_task";
      const argsRaw = (r.args && typeof r.args === "object" ? r.args : {}) as Record<string, unknown>;
      const args: Record<string, string> = {};
      for (const [k, v] of Object.entries(argsRaw)) {
        if (v != null) args[k] = String(v);
      }
      const stRaw = str(r.status);
      const status: WorkflowStep["status"] =
        stRaw === "done" || stRaw === "error" || stRaw === "skipped" ? stRaw : "pending";
      return {
        id: str(r.id) || `step-${idx + 1}`,
        tool,
        title: clip(r.title, 140) || `Step ${idx + 1}`,
        args,
        enabled: r.enabled !== false,
        status,
        result: str(r.result) || undefined,
      };
    });
  } catch {
    return [];
  }
}

export async function listWorkflowsData(userId: string): Promise<WorkflowRecord[]> {
  const sql = await ensureProfile(userId);
  await ensureStudioSchema(sql);
  const rows = await sql<Row>`select * from ai_workflows where user_id = ${userId} order by created_at desc limit 30`;
  return rows.map((r) => {
    const st = str(r.status);
    const status: WorkflowRecord["status"] =
      st === "draft" || st === "running" || st === "completed" || st === "cancelled"
        ? st
        : "awaiting_approval";
    return {
      id: num(r.id),
      title: str(r.title),
      goal: str(r.goal),
      steps: parseSteps(r.steps_json),
      status,
      createdAt: iso(r.created_at),
      updatedAt: iso(r.updated_at),
    };
  });
}

export async function planCoworkWorkflowData(userId: string, input: { title?: string; goal: string }) {
  const sql = await ensureProfile(userId);
  await ensureStudioSchema(sql);
  const goal = clip(input.goal, 1200);
  if (!goal) return { ok: false as const, error: "Describe the goal you want Cowork to plan." };
  const title = clip(input.title, 100) || goal.slice(0, 64);

  const profRows = await sql<Row>`select timezone, locale from profiles where user_id = ${userId} limit 1`;
  const tz = str(profRows[0]?.timezone) || "Asia/Kolkata";
  const today = todayKey(tz);

  let steps: WorkflowStep[] = [];
  if (hasSarvamKey()) {
    const res = await sarvamChat({
      userId,
      model: "sarvam-105b-conversations",
      jsonMode: true,
      maxTokens: 1000,
      messages: [
        {
          role: "system",
          content: `You are LifeOS Cowork, a multi-step personal workflow planner. Today is ${today} (${tz}).
Convert the user's goal into 3 to 6 concrete executable JSON steps using ONLY these allowed tools:
- "create_task" with args: { "title": "...", "priority": "high|med|low", "dueAt": "YYYY-MM-DD" }
- "create_reminder" with args: { "title": "...", "remindAt": "YYYY-MM-DDTHH:mm:00Z" }
- "save_memory" with args: { "title": "...", "body": "...", "tags": "..." }
- "create_event" with args: { "title": "...", "startsAt": "YYYY-MM-DDTHH:mm:00Z", "endsAt": "YYYY-MM-DDTHH:mm:00Z", "location": "" }
- "draft_email" with args: { "recipientName": "...", "subject": "...", "body": "..." }

Return ONLY valid JSON:
{ "title": "short workflow title", "steps": [ { "tool": "...", "title": "human step description", "args": { ... } } ] }`,
        },
        { role: "user", content: goal },
      ],
    });
    if (res.ok) {
      const m = res.content.match(/\{[\s\S]*\}/);
      if (m) {
        try {
          const parsed = JSON.parse(m[0]) as { title?: string; steps?: unknown[] };
          steps = parseSteps(parsed.steps ?? []);
        } catch {
          steps = [];
        }
      }
    }
  }

  // Deterministic safe fallback plan if AI is temporarily offline
  if (!steps.length) {
    steps = [
      {
        id: "step-1",
        tool: "create_task",
        title: `Plan & break down: ${title}`,
        args: { title: `Plan: ${title}`, priority: "high", dueAt: today },
        enabled: true,
        status: "pending",
      },
      {
        id: "step-2",
        tool: "save_memory",
        title: `Capture workflow checklist note for "${title}"`,
        args: { title: `${title} — Checklist`, body: goal, tags: "cowork,plan" },
        enabled: true,
        status: "pending",
      },
      {
        id: "step-3",
        tool: "create_reminder",
        title: `Follow up on "${title}"`,
        args: { title: `Review progress: ${title}`, remindAt: `${today}T18:00:00Z` },
        enabled: true,
        status: "pending",
      },
    ];
  }

  const rows = await sql<{ id: number }>`
    insert into ai_workflows (user_id, title, goal, steps_json, status)
    values (${userId}, ${title}, ${goal}, ${JSON.stringify(steps)}, 'awaiting_approval')
    returning id
  `;
  return { ok: true as const, id: rows[0]?.id ?? 0, steps };
}

export async function approveAndRunWorkflowData(
  userId: string,
  input: { id: number; enabledIds?: string[] },
) {
  const sql = await ensureProfile(userId);
  await ensureStudioSchema(sql);
  const rows = await sql<Row>`select * from ai_workflows where id = ${input.id} and user_id = ${userId} limit 1`;
  const row = rows[0];
  if (!row) return { ok: false as const, error: "Workflow not found." };
  if (str(row.status) === "completed") return { ok: false as const, error: "Workflow has already completed." };

  const enabledSet = input.enabledIds ? new Set(input.enabledIds) : null;
  const steps = parseSteps(row.steps_json);
  await sql`update ai_workflows set status = 'running', updated_at = now() where id = ${input.id} and user_id = ${userId}`;

  let succeeded = 0;
  let failed = 0;
  for (const step of steps) {
    if (enabledSet && !enabledSet.has(step.id)) {
      step.enabled = false;
      step.status = "skipped";
      step.result = "Skipped by user";
      continue;
    }
    if (!step.enabled) {
      step.status = "skipped";
      continue;
    }
    try {
      if (step.tool === "create_task") {
        const res = await createTask(userId, {
          title: step.args.title || step.title,
          priority: step.args.priority || "med",
          dueAt: step.args.dueAt || null,
          source: "cowork",
        });
        step.status = res.ok ? "done" : "error";
        step.result = res.ok ? `Created task #${res.id}` : res.error;
      } else if (step.tool === "create_reminder") {
        const res = await createReminder(userId, {
          title: step.args.title || step.title,
          remindAt: step.args.remindAt || new Date(Date.now() + 3600_000).toISOString(),
          source: "cowork",
        });
        step.status = res.ok ? "done" : "error";
        step.result = res.ok ? `Scheduled reminder #${res.id}` : res.error;
      } else if (step.tool === "save_memory") {
        const res = await createMemory(userId, {
          title: step.args.title || step.title,
          body: step.args.body || str(row.goal),
          tags: step.args.tags || "cowork",
          source: "cowork",
        });
        step.status = res.ok ? "done" : "error";
        step.result = res.ok ? `Saved memory #${res.id}` : res.error;
      } else if (step.tool === "create_event") {
        const fallbackStart = new Date(Date.now() + 86400_000).toISOString();
        const fallbackEnd = new Date(Date.now() + 90000_000).toISOString();
        const res = await createEvent(userId, {
          title: step.args.title || step.title,
          startsAt: step.args.startsAt || fallbackStart,
          endsAt: step.args.endsAt || fallbackEnd,
          location: step.args.location || "",
          source: "cowork",
        });
        step.status = res.ok ? "done" : "error";
        step.result = res.ok ? `Added event #${res.id}` : res.error;
      } else if (step.tool === "draft_email") {
        const res = await createEmailDraft(userId, {
          recipientName: step.args.recipientName || "",
          recipientEmail: step.args.recipientEmail || "",
          subject: step.args.subject || step.title,
          body: step.args.body || str(row.goal),
          provider: "gmail",
          source: "cowork",
        });
        step.status = res.ok ? "done" : "error";
        step.result = res.ok ? `Prepared email draft #${res.id}` : res.error;
      }
      if (step.status === "done") succeeded += 1;
      else failed += 1;
    } catch (err) {
      step.status = "error";
      step.result = err instanceof Error ? err.message : "Step failed";
      failed += 1;
    }
  }

  const finalStatus: WorkflowRecord["status"] = succeeded > 0 || failed === 0 ? "completed" : "awaiting_approval";
  await sql`
    update ai_workflows set steps_json = ${JSON.stringify(steps)}, status = ${finalStatus}, updated_at = now()
    where id = ${input.id} and user_id = ${userId}
  `;
  await logAiAudit(
    userId,
    "cowork_execute",
    "low",
    failed === 0 ? "ok" : "error",
    `workflow=${input.id} ok=${succeeded} failed=${failed}`,
  );
  return { ok: true as const, succeeded, failed, steps, status: finalStatus };
}

export async function deleteWorkflowData(userId: string, id: number) {
  const sql = await ensureProfile(userId);
  await ensureStudioSchema(sql);
  await sql`delete from ai_workflows where id = ${id} and user_id = ${userId}`;
  return { ok: true as const };
}
