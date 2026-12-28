import { readInBatches } from "@/lib/lifeos/read-batches";
import { measureOperation } from "@/lib/lifeos/observability.server";
import { getSql, dbSource, type Sql } from "@/lib/db";
import {
  contributeToSavingsGoal as contributeSavingsGoalDb,
  createRecurringAllocation as createRecurringAllocationDb,
  createSavingsGoal as createSavingsGoalDb,
  deleteRecurringAllocation as deleteRecurringAllocationDb,
  deleteSavingsGoal as deleteSavingsGoalDb,
  loadFinanceState,
  logFinanceAudit,
  reconcileFinanceAccounts,
  runMonthlyFinanceAutomation,
  saveFinanceConfig as saveFinanceConfigDb,
  toggleRecurringAllocation as toggleRecurringAllocationDb,
  updateSavingsGoal as updateSavingsGoalDb,
} from "@/lib/lifeos/finance.server";
import { advanceBillDate } from "@/lib/lifeos/finance";
import { getAiConfig } from "@/lib/lifeos/ai-config.server";
import { hasVoiceAgentsKey, setAiTelemetrySink } from "@/lib/lifeos/sarvam.server";

// Register centralized zero-PII telemetry sink so every Sarvam gateway call persists usage & cost metrics.
setAiTelemetrySink((ev) => {
  void getSql()
    .then((sql) =>
      sql`
        insert into ai_telemetry (
          user_id, feature, model_id, input_tokens, output_tokens, audio_seconds,
          chars_generated, doc_pages, estimated_cost_micros, status, duration_ms
        )
        values (
          ${ev.userId || "system"}, ${ev.feature}, ${ev.modelId},
          ${Math.max(0, Math.round(ev.inputTokens ?? 0))},
          ${Math.max(0, Math.round(ev.outputTokens ?? 0))},
          ${Math.max(0, ev.audioSeconds ?? 0)},
          ${Math.max(0, Math.round(ev.charsGenerated ?? 0))},
          ${Math.max(0, Math.round(ev.docPages ?? 0))},
          ${Math.max(0, Math.round(ev.estimatedCostMicros ?? 0))},
          ${ev.status},
          ${Math.max(0, Math.round(ev.durationMs ?? 0))}
        )
      `,
    )
    .catch(() => undefined);
});
import {
  addRecurrence,
  clip,
  parseJson,
  shiftDay,
  todayKey,
  toMinor,
  zonedToUtc,
} from "@/lib/lifeos/logic";
import {
  buildIcsExport,
  isValidFeedUrl,
  normalizeFeedUrl,
  parseIcs,
} from "@/lib/lifeos/integrations";
import type {
  AiAuditLog,
  Automation,
  AutomationRun,
  Bill,
  Budget,
  CalEvent,
  CalendarConnection,
  CalendarSyncRun,
  Contact,
  Conversation,
  DocItem,
  EmailDraft,
  Err,
  Goal,
  Habit,
  Memory,
  Milestone,
  Notice,
  NotificationPrefs,
  Plan,
  Profile,
  Project,
  Reminder,
  Result,
  Subtask,
  Task,
  Trip,
  TripExpense,
  TripItem,
  Txn,
  Workspace,
} from "@/lib/lifeos/types";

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
function iso(v: unknown): string | null {
  if (v == null || v === "") return null;
  if (v instanceof Date) return v.toISOString();
  return String(v);
}
function day(v: unknown): string | null {
  const s = iso(v);
  return s ? s.slice(0, 10) : null;
}
function json<T>(v: unknown, fallback: T): T {
  if (typeof v === "object" && v !== null) return v as T;
  return parseJson(str(v), fallback);
}

const STATUSES = new Set(["todo", "doing", "done"]);
const PRIORITIES = new Set(["low", "med", "high"]);
const RECUR = new Set(["", "daily", "weekly", "monthly"]);
const CADENCE = new Set(["weekly", "monthly", "yearly"]);

function fail(error: string): Err {
  return { ok: false, error };
}

async function sqlOf(): Promise<Sql> {
  return getSql();
}

const ensuredProfiles = new Set<string>();
let cachedPlans: { rows: Plan[]; expiresAt: number } | null = null;

export async function ensureProfile(userId: string): Promise<Sql> {
  const sql = await sqlOf();
  if (ensuredProfiles.has(userId)) return sql;
  const inserted = await sql<Row>`
    insert into profiles (user_id, preferred_name, is_admin)
    select u.id, left(coalesce(u.name, ''), 80), not exists (select 1 from profiles where is_admin = true)
    from "user" u
    where u.id = ${userId}
    on conflict (user_id) do nothing
    returning user_id
  `;
  if (inserted.length === 0) {
    // Either profile already exists, or user row is missing — handle conflict safely.
    const existing = await sql<Row>`select user_id from profiles where user_id = ${userId} limit 1`;
    if (existing.length > 0) ensuredProfiles.add(userId);
    return sql;
  }
  ensuredProfiles.add(userId);
  return sql;
}

async function loadPlansCached(sql: Sql): Promise<Plan[]> {
  if (cachedPlans && cachedPlans.expiresAt > Date.now()) return cachedPlans.rows;
  const planRows = await sql<Row>`select * from plans order by ai_daily`;
  const rows = planRows.map(mapPlan);
  cachedPlans = { rows, expiresAt: Date.now() + 5 * 60_000 };
  return rows;
}

async function audit(sql: Sql, userId: string, action: string, detail: string) {
  await sql`insert into audit_logs (user_id, action, detail) values (${userId}, ${clip(action, 80)}, ${clip(detail, 500)})`;
}

function mapPlan(r: Row): Plan {
  return {
    id: str(r.id),
    name: str(r.name),
    priceLabel: str(r.price_label),
    blurb: str(r.blurb),
    aiDaily: num(r.ai_daily),
    aiTokenDaily: num(r.ai_token_daily) || 25000,
    memoryLimit: num(r.memory_limit),
    automationLimit: num(r.automation_limit),
    docLimit: num(r.doc_limit),
    taskLimit: num(r.task_limit),
  };
}

async function householdId(sql: Sql, userId: string): Promise<string | null> {
  const rows = await sql<Row>`select household_id from profiles where user_id = ${userId}`;
  const id = rows[0]?.household_id;
  return id == null ? null : String(id);
}

export async function loadWorkspace(userId: string): Promise<Workspace> {
  const sql = await ensureProfile(userId);
  let profileRows = await sql<Row>`
    select p.*, u.email as email, h.name as household_name, h.code as household_code,
           case when p.household_id is null then 0
                else (select count(*)::int from profiles m where m.household_id = p.household_id)
           end as household_members
    from profiles p
    left join "user" u on u.id = p.user_id
    left join households h on h.id = p.household_id
    where p.user_id = ${userId}
  `;
  if (!profileRows[0]) {
    ensuredProfiles.delete(userId);
    await ensureProfile(userId);
    profileRows = await sql<Row>`
      select p.*, u.email as email, h.name as household_name, h.code as household_code,
             case when p.household_id is null then 0
                  else (select count(*)::int from profiles m where m.household_id = p.household_id)
             end as household_members
      from profiles p
      left join "user" u on u.id = p.user_id
      left join households h on h.id = p.household_id
      where p.user_id = ${userId}
    `;
  }
  const p = profileRows[0];
  if (!p) throw new Error("Profile missing");
  const hid = p.household_id == null ? null : String(p.household_id);
  const profile: Profile = {
    userId,
    preferredName: str(p.preferred_name),
    timezone: str(p.timezone) || "UTC",
    currency: str(p.currency) || "USD",
    locale: str(p.locale) || "en",
    theme: str(p.theme) || "system",
    focusAreas: json<string[]>(p.focus_areas, []),
    onboarded: bool(p.onboarded),
    planId: str(p.plan_id) || "free",
    isAdmin: bool(p.is_admin),
    householdId: hid,
    householdName: p.household_name == null ? null : str(p.household_name),
    householdCode: p.household_code == null ? null : str(p.household_code),
    householdMembers: num(p.household_members),
    widgets: json<string[]>(p.widgets, []),
    briefingDay: str(p.briefing_day),
    briefingText: str(p.briefing_text),
    email: str(p.email),
    notificationPrefs: json<NotificationPrefs>(p.notification_prefs, {
      bills: true,
      tasks: true,
      calendar: true,
      goals: true,
      budgets: true,
      proactive: true,
      emailDrafts: true,
    }),
    aiVoiceLang: str(p.ai_voice_lang) || "en-IN",
    aiVoiceSpeaker: str(p.ai_voice_speaker) || "shubh",
  };
  const today = todayKey(profile.timezone);
  const [plans, usage] = await Promise.all([
    loadPlansCached(sql),
    sql<{ n: number; tokens: number }>`
      select count as n, coalesce(total_tokens, 0)::int as tokens from ai_usage where user_id = ${userId} and day = ${today}
    `,
  ]);
  const plan = plans.find((x) => x.id === profile.planId) ?? plans[0];
  if (!plan) throw new Error("Plans missing");

  // Automatically catch up any due/missed salary credits, savings/investment allocations, or month-end transfers (idempotent)
  if (profile.onboarded) {
    try {
      await runMonthlyFinanceAutomation(sql, userId, str(p.timezone) || "UTC");
    } catch (err) {
      console.warn("[finance] auto-cycle skipped:", err instanceof Error ? err.message : "error");
    }
  }

  const [
    taskRows,
    subRows,
    eventRows,
    reminderRows,
    memoryRows,
    docRows,
    txRows,
    budgetRows,
    billRows,
    goalRows,
    msRows,
    habitRows,
    logRows,
    tripRows,
    itemRows,
    autoRows,
    runRows,
    convRows,
    noteRows,
    connRows,
    draftRows,
    contactRows,
    projectRows,
    syncRunRows,
    tripExpenseRows,
    aiAuditRows,
  ] = await measureOperation("workspace.reads", () => readInBatches([
    () => sql<Row>`
    select t.*, pr.preferred_name as owner_name
    from tasks t
    join profiles pr on pr.user_id = t.user_id
    where t.user_id = ${userId}
      or (${hid}::text is not null and t.visibility = 'household' and pr.household_id = ${hid})
    order by t.updated_at desc
    limit 300
  `,
    () => sql<Row>`
    select * from subtasks where user_id = ${userId}
      or task_id in (select id from tasks where user_id = ${userId})
    order by position, id
  `,
    () => sql<Row>`
    select e.*, pr.preferred_name as owner_name
    from events e
    join profiles pr on pr.user_id = e.user_id
    where e.user_id = ${userId}
      or (${hid}::text is not null and e.visibility = 'household' and pr.household_id = ${hid})
    order by e.starts_at
    limit 400
  `,
    () => sql<Row>`
    select r.*, pr.preferred_name as owner_name
    from reminders r
    join profiles pr on pr.user_id = r.user_id
    where r.user_id = ${userId}
      or (${hid}::text is not null and r.visibility = 'household' and pr.household_id = ${hid})
    order by r.remind_at
    limit 200
  `,
    () => sql<Row>`
    select * from memories where user_id = ${userId} order by pinned desc, updated_at desc limit 120
  `,
    () => sql<Row>`
    select id, filename, mime, size_bytes, left(text_content, 800) as snippet, tags, category,
           expires_on, summary, source, created_at, (length(data_url) > 0) as has_preview
    from documents where user_id = ${userId} order by created_at desc limit 80
  `,
    () => sql<Row>`
    select *, occurred_on::text as occurred_on_text from transactions where user_id = ${userId} order by occurred_on desc, id desc limit 240
  `,
    () => sql<Row>`select * from budgets where user_id = ${userId} order by month desc, category`,
    () => sql<Row>`select *, next_due::text as next_due_text from bills where user_id = ${userId} order by next_due`,
    () => sql<Row>`select * from goals where user_id = ${userId} order by created_at desc`,
    () => sql<Row>`select * from milestones where user_id = ${userId} order by id`,
    () => sql<Row>`select * from habits where user_id = ${userId} order by id`,
    () => sql<Row>`select habit_id, logged_on from habit_logs where user_id = ${userId}`,
    () => sql<Row>`select * from trips where user_id = ${userId} order by starts_on nulls last, id desc`,
    () => sql<Row>`select * from trip_items where user_id = ${userId} order by id`,
    () => sql<Row>`select * from automations where user_id = ${userId} order by id`,
    () => sql<Row>`
    select * from automation_runs where user_id = ${userId} order by id desc limit 40
  `,
    () => sql<Row>`
    select * from conversations where user_id = ${userId} order by id desc limit 40
  `,
    () => sql<Row>`
    select * from notifications where user_id = ${userId} order by id desc limit 30
  `,
    () => sql<Row>`
    select * from calendar_connections where user_id = ${userId} order by provider
  `,
    () => sql<Row>`
    select * from email_drafts where user_id = ${userId} order by created_at desc, id desc limit 50
  `,
    () => sql<Row>`
    select * from contacts where user_id = ${userId} order by name asc, id desc limit 200
  `,
    () => sql<Row>`select * from projects where user_id = ${userId} order by updated_at desc limit 100`,
    () => sql<Row>`select * from calendar_sync_runs where user_id = ${userId} order by id desc limit 30`,
    () => sql<Row>`select * from trip_expenses where user_id = ${userId} order by spent_on desc, id desc limit 200`,
    () => sql<Row>`select * from ai_audit_logs where user_id = ${userId} order by id desc limit 50`,
  ], 8));


  const subs = new Map<number, Subtask[]>();
  for (const s of subRows) {
    const item: Subtask = { id: num(s.id), taskId: num(s.task_id), title: str(s.title), done: bool(s.done) };
    const list = subs.get(item.taskId) ?? [];
    list.push(item);
    subs.set(item.taskId, list);
  }
  const tasks: Task[] = taskRows.map((t) => ({
    id: num(t.id),
    title: str(t.title),
    notes: str(t.notes),
    status: str(t.status),
    priority: str(t.priority),
    dueAt: iso(t.due_at),
    startAt: iso(t.start_at),
    scheduledStart: iso(t.scheduled_start),
    scheduledEnd: iso(t.scheduled_end),
    estimatedMinutes: t.estimated_minutes == null ? null : num(t.estimated_minutes),
    actualMinutes: t.actual_minutes == null ? null : num(t.actual_minutes),
    projectId: t.project_id == null ? null : num(t.project_id),
    dependsOnTaskId: t.depends_on_task_id == null ? null : num(t.depends_on_task_id),
    isTemplate: bool(t.is_template),
    category: str(t.category),
    recurrence: str(t.recurrence),
    visibility: str(t.visibility),
    source: str(t.source),
    completedAt: iso(t.completed_at),
    mine: str(t.user_id) === userId,
    ownerName: str(t.owner_name),
    subtasks: subs.get(num(t.id)) ?? [],
  }));


  const events: CalEvent[] = eventRows.map((e) => ({
    id: num(e.id),
    title: str(e.title),
    location: str(e.location),
    notes: str(e.notes),
    startsAt: iso(e.starts_at) ?? "",
    endsAt: iso(e.ends_at) ?? "",
    allDay: bool(e.all_day),
    recurrence: str(e.recurrence),
    reminderMinutes: e.reminder_minutes == null ? null : num(e.reminder_minutes),
    category: str(e.category) || "General",
    color: str(e.color),
    projectId: e.project_id == null ? null : num(e.project_id),
    visibility: str(e.visibility),
    source: str(e.source),
    mine: str(e.user_id) === userId,
    ownerName: str(e.owner_name),
  }));


  const reminders: Reminder[] = reminderRows.map((r) => ({
    id: num(r.id),
    title: str(r.title),
    remindAt: iso(r.remind_at) ?? "",
    done: bool(r.done),
    visibility: str(r.visibility),
    source: str(r.source),
    mine: str(r.user_id) === userId,
    ownerName: str(r.owner_name),
  }));


  const memories: Memory[] = memoryRows.map((m) => ({
    id: num(m.id),
    title: str(m.title),
    body: str(m.body),
    folder: str(m.folder),
    tags: str(m.tags),
    pinned: bool(m.pinned),
    archived: bool(m.archived),
    deletedAt: iso(m.deleted_at),
    isMeeting: bool(m.is_meeting),
    projectId: m.project_id == null ? null : num(m.project_id),
    source: str(m.source),
    updatedAt: iso(m.updated_at) ?? "",
  }));


  const documents: DocItem[] = docRows.map((d) => ({
    id: num(d.id),
    filename: str(d.filename),
    mime: str(d.mime),
    sizeBytes: num(d.size_bytes),
    snippet: str(d.snippet),
    tags: str(d.tags),
    category: str(d.category),
    expiresOn: day(d.expires_on),
    summary: str(d.summary),
    version: num(d.version) || 1,
    ocrStatus: str(d.ocr_status) || "none",
    extractedJson: str(d.extracted_json),
    projectId: d.project_id == null ? null : num(d.project_id),
    source: str(d.source),
    createdAt: iso(d.created_at) ?? "",
    hasPreview: bool(d.has_preview),
  }));


  const transactions: Txn[] = txRows.map((t) => {
    const occurredOn = str(t.occurred_on_text) ? str(t.occurred_on_text).slice(0, 10) : (day(t.occurred_on) ?? "");
    return {
      id: num(t.id),
      kind: str(t.kind),
      amountMinor: num(t.amount_minor),
      currency: str(t.currency),
      category: str(t.category),
      subcategory: str(t.subcategory),
      paymentMethod: str(t.payment_method),
      merchant: str(t.merchant),
      recurrence: str(t.recurrence),
      note: str(t.note),
      occurredOn,
      source: str(t.source),
      account: str(t.account) || "main",
      counterpartyAccount: str(t.counterparty_account),
      direction: str(t.direction),
      cycleId: str(t.cycle_id) || occurredOn.slice(0, 7),
      reference: str(t.reference),
      status: str(t.status) || "completed",
    };
  });

  const budgets: Budget[] = budgetRows.map((b) => ({
    id: num(b.id),
    category: str(b.category),
    amountMinor: num(b.amount_minor),
    currency: str(b.currency),
    month: str(b.month),
    warningPct: num(b.warning_pct) || 70,
    criticalPct: num(b.critical_pct) || 90,
  }));

  const bills: Bill[] = billRows.map((b) => ({
    id: num(b.id),
    name: str(b.name),
    amountMinor: num(b.amount_minor),
    currency: str(b.currency),
    cadence: str(b.cadence),
    nextDue: str(b.next_due_text) ? str(b.next_due_text).slice(0, 10) : (day(b.next_due) ?? ""),
    category: str(b.category),
    active: bool(b.active),
    source: str(b.source),
    status: str(b.status) || "upcoming",
    paymentAccount: str(b.payment_account) || "main",
    lastPaidOn: day(b.last_paid_on),
    reminderDays: num(b.reminder_days) || 3,
    notes: str(b.notes),
  }));

  const financeState = await loadFinanceState(sql, userId, profile.currency || "INR");



  const msMap = new Map<number, Milestone[]>();
  for (const m of msRows) {
    const item: Milestone = {
      id: num(m.id),
      goalId: num(m.goal_id),
      title: str(m.title),
      done: bool(m.done),
      dueOn: day(m.due_on),
    };
    const list = msMap.get(item.goalId) ?? [];
    list.push(item);
    msMap.set(item.goalId, list);
  }
  const goals: Goal[] = goalRows.map((g) => ({
    id: num(g.id),
    title: str(g.title),
    details: str(g.details),
    category: str(g.category) || "Personal",
    weeklyTarget: str(g.weekly_target),
    monthlyTarget: str(g.monthly_target),
    deadline: day(g.deadline),
    status: str(g.status),
    progress: num(g.progress),
    source: str(g.source),
    milestones: msMap.get(num(g.id)) ?? [],
  }));



  const logMap = new Map<number, string[]>();
  for (const l of logRows) {
    const id = num(l.habit_id);
    const list = logMap.get(id) ?? [];
    const d = day(l.logged_on);
    if (d) list.push(d);
    logMap.set(id, list);
  }
  const habits: Habit[] = habitRows.map((h) => ({
    id: num(h.id),
    title: str(h.title),
    cadence: str(h.cadence),
    frequency: str(h.frequency) || "daily",
    scheduledTime: str(h.scheduled_time),
    source: str(h.source),
    logs: logMap.get(num(h.id)) ?? [],
  }));



  const itemMap = new Map<number, TripItem[]>();
  for (const it of itemRows) {
    const item: TripItem = {
      id: num(it.id),
      tripId: num(it.trip_id),
      kind: str(it.kind),
      title: str(it.title),
      detail: str(it.detail),
      done: bool(it.done),
    };
    const list = itemMap.get(item.tripId) ?? [];
    list.push(item);
    itemMap.set(item.tripId, list);
  }
  const tripExpMap = new Map<number, TripExpense[]>();
  for (const te of tripExpenseRows) {
    const exp: TripExpense = {
      id: num(te.id),
      tripId: num(te.trip_id),
      title: str(te.title),
      category: str(te.category) || "General",
      amountMinor: num(te.amount_minor),
      currency: str(te.currency) || "USD",
      spentOn: day(te.spent_on) ?? "",
    };
    const list = tripExpMap.get(exp.tripId) ?? [];
    list.push(exp);
    tripExpMap.set(exp.tripId, list);
  }
  const trips: Trip[] = tripRows.map((t) => ({
    id: num(t.id),
    title: str(t.title),
    destination: str(t.destination),
    startsOn: day(t.starts_on),
    endsOn: day(t.ends_on),
    budgetMinor: num(t.budget_minor),
    currency: str(t.currency),
    notes: str(t.notes),
    companions: str(t.companions),
    transport: str(t.transport),
    accommodation: str(t.accommodation),
    bookingRefs: str(t.booking_refs),
    status: str(t.status),
    source: str(t.source),
    items: itemMap.get(num(t.id)) ?? [],
    expenses: tripExpMap.get(num(t.id)) ?? [],
  }));


  const automations: Automation[] = autoRows.map((a) => ({
    id: num(a.id),
    name: str(a.name),
    triggerType: str(a.trigger_type),
    config: json<Record<string, number>>(a.config, {}),
    enabled: bool(a.enabled),
    lastRunAt: iso(a.last_run_at),
    lastError: str(a.last_error),
    source: str(a.source),
  }));

  const automationRuns: AutomationRun[] = runRows.map((r) => ({
    id: num(r.id),
    automationId: r.automation_id == null ? null : num(r.automation_id),
    status: str(r.status),
    detail: str(r.detail),
    ranAt: iso(r.ran_at) ?? "",
  }));

  const conversations: Conversation[] = convRows.map((c) => ({
    id: num(c.id),
    title: str(c.title),
    createdAt: iso(c.created_at) ?? "",
  }));

  const notifications: Notice[] = noteRows.map((n) => ({
    id: num(n.id),
    title: str(n.title),
    body: str(n.body),
    href: str(n.href),
    read: bool(n.read),
    priority: str(n.priority) || "normal",
    category: str(n.category) || "general",
    createdAt: iso(n.created_at) ?? "",
  }));

  const projects: Project[] = projectRows.map((pr) => ({
    id: num(pr.id),
    name: str(pr.name),
    description: str(pr.description),
    status: str(pr.status) || "active",
    priority: str(pr.priority) || "med",
    deadline: day(pr.deadline),
    progress: num(pr.progress),
    color: str(pr.color) || "#245b87",
    createdAt: iso(pr.created_at) ?? "",
    updatedAt: iso(pr.updated_at) ?? "",
  }));

  const calendarSyncRuns: CalendarSyncRun[] = syncRunRows.map((sr) => ({
    id: num(sr.id),
    provider: str(sr.provider),
    syncMode: str(sr.sync_mode) || "ics_one_way",
    status: str(sr.status),
    importedCount: num(sr.imported_count),
    updatedCount: num(sr.updated_count),
    detail: str(sr.detail),
    ranAt: iso(sr.ran_at) ?? "",
  }));

  const aiAuditLogs: AiAuditLog[] = aiAuditRows.map((al) => ({
    id: num(al.id),
    action: str(al.action),
    riskLevel: str(al.risk_level) || "read",
    outcome: str(al.outcome) || "ok",
    detail: str(al.detail),
    tokens: num(al.tokens),
    createdAt: iso(al.created_at) ?? "",
  }));

  const calendarConnections: CalendarConnection[] = connRows.map((c) => ({
    id: num(c.id),
    provider: str(c.provider) === "outlook" ? "outlook" : "google",
    label: str(c.label),
    feedUrl: str(c.feed_url),
    enabled: bool(c.enabled),
    lastSyncedAt: iso(c.last_synced_at),
    lastError: str(c.last_error),
    eventCount: num(c.event_count),
  }));

  const emailDrafts: EmailDraft[] = draftRows.map(mapEmailDraft);

  const contacts: Contact[] = contactRows.map(mapContact);

  return {
    profile,
    plan,
    plans,
    aiUsed: usage[0]?.n ?? 0,
    aiTokensUsed: usage[0]?.tokens ?? 0,
    aiProvider: "sarvam",
    aiAvailable: Boolean(process.env.SARVAM_API_KEY?.trim()),
    smtpAvailable: Boolean(process.env.SMTP_HOST?.trim() && process.env.SMTP_USER?.trim() && process.env.SMTP_PASS?.trim()),
    googleOAuthAvailable: Boolean(process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim()),
    outlookOAuthAvailable: Boolean(process.env.MICROSOFT_CLIENT_ID?.trim() && process.env.MICROSOFT_CLIENT_SECRET?.trim()),
    projects,
    tasks,
    events,
    calendarSyncRuns,
    reminders,
    memories,
    documents,
    transactions,
    budgets,
    bills,
    financeConfig: financeState.financeConfig,
    financeAccounts: financeState.financeAccounts,
    financeCycles: financeState.financeCycles,
    recurringAllocations: financeState.recurringAllocations,
    savingsGoals: financeState.savingsGoals,
    financeAuditLogs: financeState.financeAuditLogs,
    goals,
    habits,
    trips,
    automations,
    automationRuns,
    conversations,
    notifications,
    calendarConnections,
    emailDrafts,
    contacts,
    aiAuditLogs,
  };
}

async function limits(sql: Sql, userId: string) {
  const rows = await sql<Row>`
    select pl.*, p.currency, p.timezone, p.locale, p.preferred_name, p.focus_areas, p.plan_id, p.household_id
    from profiles p join plans pl on pl.id = p.plan_id where p.user_id = ${userId}
  `;
  return rows[0];
}

async function countTable(sql: Sql, table: "tasks" | "memories" | "documents" | "automations", userId: string) {
  if (table === "tasks") {
    const [r] = await sql<{ n: number }>`select count(*)::int as n from tasks where user_id = ${userId}`;
    return r?.n ?? 0;
  }
  if (table === "memories") {
    const [r] = await sql<{ n: number }>`select count(*)::int as n from memories where user_id = ${userId}`;
    return r?.n ?? 0;
  }
  if (table === "documents") {
    const [r] = await sql<{ n: number }>`select count(*)::int as n from documents where user_id = ${userId}`;
    return r?.n ?? 0;
  }
  const [r] = await sql<{ n: number }>`select count(*)::int as n from automations where user_id = ${userId}`;
  return r?.n ?? 0;
}

export async function saveOnboarding(
  userId: string,
  input: { name: string; timezone: string; currency: string; locale: string; focus: string[]; sample: boolean },
): Promise<Result> {
  const sql = await ensureProfile(userId);
  const name = clip(input.name, 80);
  if (!name) return fail("Tell LifeOS what to call you.");
  const focus = JSON.stringify(input.focus.map((f) => clip(f, 40)).filter(Boolean).slice(0, 8));
  await sql`
    update profiles set
      preferred_name = ${name},
      timezone = ${clip(input.timezone, 80) || "UTC"},
      currency = ${clip(input.currency, 8) || "USD"},
      locale = ${clip(input.locale, 12) || "en"},
      focus_areas = ${focus},
      onboarded = true,
      updated_at = now()
    where user_id = ${userId}
  `;
  if (input.sample) {
    try {
      await seedSample(userId);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not load the sample week.";
      return fail(message);
    }
  }
  await audit(sql, userId, "onboarding", "Completed onboarding");
  return { ok: true };
}

export async function updateProfile(
  userId: string,
  input: { name: string; timezone: string; currency: string; locale: string; theme: string },
): Promise<Result> {
  const sql = await ensureProfile(userId);
  const name = clip(input.name, 80);
  if (!name) return fail("Name is required.");
  const theme = ["system", "light", "dark"].includes(input.theme) ? input.theme : "system";
  await sql`
    update profiles set
      preferred_name = ${name},
      timezone = ${clip(input.timezone, 80) || "UTC"},
      currency = ${clip(input.currency, 8) || "USD"},
      locale = ${clip(input.locale, 12) || "en"},
      theme = ${theme},
      updated_at = now()
    where user_id = ${userId}
  `;
  return { ok: true };
}

export async function updateLocale(userId: string, locale: string): Promise<Result> {
  const sql = await ensureProfile(userId);
  const { normalizeLanguageCode } = await import("@/lib/lifeos/i18n");
  const clean = normalizeLanguageCode(locale, "en");
  await sql`update profiles set locale = ${clean}, updated_at = now() where user_id = ${userId}`;
  return { ok: true };
}

export async function setWidgets(userId: string, widgets: string[]): Promise<Result> {
  const sql = await ensureProfile(userId);
  const allowed = new Set(["briefing", "schedule", "tasks", "reminders", "bills", "goals", "documents"]);
  const clean = widgets.filter((w) => allowed.has(w));
  await sql`update profiles set widgets = ${JSON.stringify(clean)}, updated_at = now() where user_id = ${userId}`;
  return { ok: true };
}

export async function setPlan(userId: string, planId: string): Promise<Result> {
  const sql = await ensureProfile(userId);
  const rows = await sql<Row>`select id from plans where id = ${planId}`;
  if (!rows[0]) return fail("Unknown plan.");
  await sql`update profiles set plan_id = ${planId}, updated_at = now() where user_id = ${userId}`;
  await audit(sql, userId, "plan", `Selected ${planId} without a charge`);
  return { ok: true };
}

export async function saveBriefing(userId: string, day: string, text: string): Promise<Result> {
  const sql = await ensureProfile(userId);
  await sql`
    update profiles set briefing_day = ${clip(day, 10)}, briefing_text = ${clip(text, 2000)}, updated_at = now()
    where user_id = ${userId}
  `;
  return { ok: true };
}

async function visibilityFor(sql: Sql, userId: string, requested: string): Promise<string> {
  if (requested !== "household") return "private";
  const hid = await householdId(sql, userId);
  return hid ? "household" : "private";
}

export async function createTask(
  userId: string,
  input: {
    title: string;
    notes?: string;
    priority?: string;
    dueAt?: string | null;
    category?: string;
    recurrence?: string;
    visibility?: string;
    source?: string;
    status?: string;
  },
): Promise<Result<{ id: number }>> {
  const sql = await ensureProfile(userId);
  const lim = await limits(sql, userId);
  if (!lim) return fail("Profile missing.");
  if ((await countTable(sql, "tasks", userId)) >= num(lim.task_limit)) {
    return fail("This plan’s task limit is reached. Complete or delete some, or change plan.");
  }
  const title = clip(input.title, 180);
  if (!title) return fail("Task title is required.");
  const vis = await visibilityFor(sql, userId, input.visibility ?? "private");
  const status = input.status && STATUSES.has(input.status) ? input.status : "todo";
  const priority = input.priority && PRIORITIES.has(input.priority) ? input.priority : "med";
  const recurrence = input.recurrence && RECUR.has(input.recurrence) ? input.recurrence : "";
  const rows = await sql<{ id: number }>`
    insert into tasks (user_id, title, notes, status, priority, due_at, category, recurrence, visibility, source)
    values (
      ${userId}, ${title}, ${clip(input.notes, 4000)},
      ${status},
      ${priority},
      ${input.dueAt || null}, ${clip(input.category, 40)},
      ${recurrence},
      ${vis}, ${clip(input.source, 20) || "user"}
    ) returning id
  `;
  return { ok: true, id: rows[0].id };
}

export async function updateTask(
  userId: string,
  input: {
    id: number;
    title: string;
    notes: string;
    priority: string;
    dueAt: string | null;
    category: string;
    recurrence: string;
    visibility: string;
    status: string;
  },
): Promise<Result> {
  const sql = await ensureProfile(userId);
  const title = clip(input.title, 180);
  if (!title) return fail("Task title is required.");
  const vis = await visibilityFor(sql, userId, input.visibility);
  const res = await sql`
    update tasks set
      title = ${title},
      notes = ${clip(input.notes, 4000)},
      priority = ${PRIORITIES.has(input.priority) ? input.priority : "med"},
      due_at = ${input.dueAt || null},
      category = ${clip(input.category, 40)},
      recurrence = ${RECUR.has(input.recurrence) ? input.recurrence : ""},
      visibility = ${vis},
      status = ${STATUSES.has(input.status) ? input.status : "todo"},
      updated_at = now()
    where id = ${input.id} and user_id = ${userId}
  `;
  void res;
  return { ok: true };
}

export async function setTaskStatus(userId: string, id: number, status: string): Promise<Result> {
  const sql = await ensureProfile(userId);
  if (!STATUSES.has(status)) return fail("Unknown status.");
  const rows = await sql<Row>`select * from tasks where id = ${id} and user_id = ${userId}`;
  const task = rows[0];
  if (!task) return fail("Task not found.");
  const doneAt = status === "done" ? new Date().toISOString() : null;
  await sql`
    update tasks set status = ${status}, completed_at = ${doneAt}, updated_at = now()
    where id = ${id} and user_id = ${userId}
  `;
  if (str(task.status) !== "done" && status === "done" && RECUR.has(str(task.recurrence)) && task.due_at) {
    const next = addRecurrence(iso(task.due_at) ?? "", str(task.recurrence));
    if (next) {
      await sql`
        insert into tasks (user_id, title, notes, status, priority, due_at, category, recurrence, visibility, source)
        values (
          ${userId}, ${str(task.title)}, ${str(task.notes)}, 'todo', ${str(task.priority)},
          ${next}, ${str(task.category)}, ${str(task.recurrence)}, ${str(task.visibility)}, ${str(task.source)}
        )
      `;
    }
  }
  return { ok: true };
}

export async function scheduleTask(
  userId: string,
  id: number,
  start: string | null,
  end: string | null,
): Promise<Result> {
  const sql = await ensureProfile(userId);
  await sql`
    update tasks set scheduled_start = ${start}, scheduled_end = ${end}, due_at = coalesce(${start}, due_at), updated_at = now()
    where id = ${id} and user_id = ${userId}
  `;
  return { ok: true };
}

export async function deleteTask(userId: string, id: number): Promise<Result> {
  const sql = await ensureProfile(userId);
  await sql`delete from tasks where id = ${id} and user_id = ${userId}`;
  await audit(sql, userId, "delete_task", String(id));
  return { ok: true };
}

export async function createSubtask(userId: string, taskId: number, title: string): Promise<Result> {
  const sql = await ensureProfile(userId);
  const t = clip(title, 180);
  if (!t) return fail("Subtask title is required.");
  const owned = await sql`select id from tasks where id = ${taskId} and user_id = ${userId}`;
  if (!owned[0]) return fail("Task not found.");
  await sql`insert into subtasks (task_id, user_id, title) values (${taskId}, ${userId}, ${t})`;
  return { ok: true };
}

export async function toggleSubtask(userId: string, id: number, done: boolean): Promise<Result> {
  const sql = await ensureProfile(userId);
  await sql`update subtasks set done = ${done} where id = ${id} and user_id = ${userId}`;
  return { ok: true };
}

export async function deleteSubtask(userId: string, id: number): Promise<Result> {
  const sql = await ensureProfile(userId);
  await sql`delete from subtasks where id = ${id} and user_id = ${userId}`;
  return { ok: true };
}

async function conflicts(sql: Sql, userId: string, start: string, end: string, ignoreId?: number) {
  const rows = await sql<Row>`
    select id, title from events
    where user_id = ${userId} and starts_at < ${end} and ends_at > ${start}
      and (${ignoreId ?? null}::int is null or id <> ${ignoreId ?? null})
  `;
  return rows.map((r) => str(r.title));
}

export async function createEvent(
  userId: string,
  input: {
    title: string;
    location?: string;
    notes?: string;
    startsAt: string;
    endsAt: string;
    allDay?: boolean;
    recurrence?: string;
    reminderMinutes?: number | null;
    visibility?: string;
    source?: string;
  },
): Promise<Result<{ id: number; conflicts: string[] }>> {
  const sql = await ensureProfile(userId);
  const title = clip(input.title, 180);
  if (!title) return fail("Event title is required.");
  if (!input.startsAt || !input.endsAt) return fail("Start and end are required.");
  if (new Date(input.endsAt) <= new Date(input.startsAt)) return fail("End must be after start.");
  const vis = await visibilityFor(sql, userId, input.visibility ?? "private");
  const rec = RECUR.has(input.recurrence ?? "") ? (input.recurrence ?? "") : "";
  const rows = await sql<{ id: number }>`
    insert into events (user_id, title, location, notes, starts_at, ends_at, all_day, recurrence, reminder_minutes, visibility, source)
    values (
      ${userId}, ${title}, ${clip(input.location, 180)}, ${clip(input.notes, 4000)},
      ${input.startsAt}, ${input.endsAt}, ${Boolean(input.allDay)}, ${rec},
      ${input.reminderMinutes ?? null}, ${vis}, ${clip(input.source, 20) || "user"}
    ) returning id
  `;
  const id = rows[0].id;
  if (input.reminderMinutes && input.reminderMinutes > 0) {
    const at = new Date(new Date(input.startsAt).getTime() - input.reminderMinutes * 60_000).toISOString();
    await sql`
      insert into reminders (user_id, title, remind_at, visibility, source)
      values (${userId}, ${`Event: ${title}`}, ${at}, ${vis}, ${clip(input.source, 20) || "event"})
    `;
  }
  const hits = await conflicts(sql, userId, input.startsAt, input.endsAt, id);
  return { ok: true, id, conflicts: hits };
}

export async function updateEvent(
  userId: string,
  input: {
    id: number;
    title: string;
    location: string;
    notes: string;
    startsAt: string;
    endsAt: string;
    recurrence: string;
    reminderMinutes: number | null;
    visibility: string;
  },
): Promise<Result<{ conflicts: string[] }>> {
  const sql = await ensureProfile(userId);
  const title = clip(input.title, 180);
  if (!title) return fail("Event title is required.");
  if (new Date(input.endsAt) <= new Date(input.startsAt)) return fail("End must be after start.");
  const vis = await visibilityFor(sql, userId, input.visibility);
  await sql`
    update events set
      title = ${title}, location = ${clip(input.location, 180)}, notes = ${clip(input.notes, 4000)},
      starts_at = ${input.startsAt}, ends_at = ${input.endsAt},
      recurrence = ${RECUR.has(input.recurrence) ? input.recurrence : ""},
      reminder_minutes = ${input.reminderMinutes}, visibility = ${vis}
    where id = ${input.id} and user_id = ${userId}
  `;
  const hits = await conflicts(sql, userId, input.startsAt, input.endsAt, input.id);
  return { ok: true, conflicts: hits };
}

export async function deleteEvent(userId: string, id: number): Promise<Result> {
  const sql = await ensureProfile(userId);
  await sql`delete from events where id = ${id} and user_id = ${userId}`;
  await audit(sql, userId, "delete_event", String(id));
  return { ok: true };
}

export async function applyBlocks(
  userId: string,
  blocks: { title: string; start: string; end: string }[],
): Promise<Result<{ conflicts: string[] }>> {
  const conflictsAll: string[] = [];
  for (const b of blocks.slice(0, 12)) {
    const res = await createEvent(userId, {
      title: b.title,
      startsAt: b.start,
      endsAt: b.end,
      source: "ai",
    });
    if (!res.ok) return res;
    conflictsAll.push(...res.conflicts);
  }
  return { ok: true, conflicts: conflictsAll };
}

export async function createReminder(
  userId: string,
  input: { title: string; remindAt: string; visibility?: string; source?: string },
): Promise<Result<{ id: number }>> {
  const sql = await ensureProfile(userId);
  const title = clip(input.title, 180);
  if (!title || !input.remindAt) return fail("Reminder needs a title and a time.");
  const vis = await visibilityFor(sql, userId, input.visibility ?? "private");
  const rows = await sql<{ id: number }>`
    insert into reminders (user_id, title, remind_at, visibility, source)
    values (${userId}, ${title}, ${input.remindAt}, ${vis}, ${clip(input.source, 20) || "user"})
    returning id
  `;
  return { ok: true, id: rows[0].id };
}

export async function toggleReminder(userId: string, id: number, done: boolean): Promise<Result> {
  const sql = await ensureProfile(userId);
  await sql`update reminders set done = ${done} where id = ${id} and user_id = ${userId}`;
  return { ok: true };
}

export async function deleteReminder(userId: string, id: number): Promise<Result> {
  const sql = await ensureProfile(userId);
  await sql`delete from reminders where id = ${id} and user_id = ${userId}`;
  return { ok: true };
}

export async function createMemory(
  userId: string,
  input: { title: string; body?: string; folder?: string; tags?: string; source?: string },
): Promise<Result<{ id: number }>> {
  const sql = await ensureProfile(userId);
  const lim = await limits(sql, userId);
  if (!lim) return fail("Profile missing.");
  if ((await countTable(sql, "memories", userId)) >= num(lim.memory_limit)) {
    return fail("Memory is full for this plan.");
  }
  const title = clip(input.title, 180);
  if (!title) return fail("Memory needs a title.");
  const rows = await sql<{ id: number }>`
    insert into memories (user_id, title, body, folder, tags, source)
    values (
      ${userId}, ${title}, ${clip(input.body, 20000)},
      ${clip(input.folder, 40) || "Inbox"}, ${clip(input.tags, 180)}, ${clip(input.source, 20) || "user"}
    ) returning id
  `;
  return { ok: true, id: rows[0].id };
}

export async function updateMemory(
  userId: string,
  input: { id: number; title: string; body: string; folder: string; tags: string; pinned: boolean },
): Promise<Result> {
  const sql = await ensureProfile(userId);
  const title = clip(input.title, 180);
  if (!title) return fail("Memory needs a title.");
  await sql`
    update memories set title = ${title}, body = ${clip(input.body, 20000)}, folder = ${clip(input.folder, 40) || "Inbox"},
      tags = ${clip(input.tags, 180)}, pinned = ${input.pinned}, updated_at = now()
    where id = ${input.id} and user_id = ${userId}
  `;
  return { ok: true };
}

export async function deleteMemory(userId: string, id: number): Promise<Result> {
  const sql = await ensureProfile(userId);
  await sql`delete from memories where id = ${id} and user_id = ${userId}`;
  await audit(sql, userId, "delete_memory", String(id));
  return { ok: true };
}

export async function createDocument(
  userId: string,
  input: {
    filename: string;
    mime: string;
    sizeBytes: number;
    textContent: string;
    dataUrl: string;
    tags: string;
    category: string;
    expiresOn: string | null;
  },
): Promise<Result<{ id: number }>> {
  const sql = await ensureProfile(userId);
  const lim = await limits(sql, userId);
  if (!lim) return fail("Profile missing.");
  if ((await countTable(sql, "documents", userId)) >= num(lim.doc_limit)) {
    return fail("Document limit reached for this plan.");
  }
  const filename = clip(input.filename, 180);
  if (!filename) return fail("Filename is required.");
  if (input.dataUrl.length > 350_000) return fail("That file is too large to store here. Try a smaller image or paste the text.");
  const rows = await sql<{ id: number }>`
    insert into documents (user_id, filename, mime, size_bytes, text_content, data_url, tags, category, expires_on)
    values (
      ${userId}, ${filename}, ${clip(input.mime, 80)}, ${Math.max(0, Math.round(input.sizeBytes || 0))},
      ${clip(input.textContent, 80000)}, ${input.dataUrl.startsWith("data:") ? input.dataUrl : ""},
      ${clip(input.tags, 180)}, ${clip(input.category, 40) || "Personal"}, ${input.expiresOn || null}
    ) returning id
  `;
  return { ok: true, id: rows[0].id };
}

export async function getDocument(userId: string, id: number) {
  const sql = await ensureProfile(userId);
  const rows = await sql<Row>`select * from documents where id = ${id} and user_id = ${userId}`;
  const d = rows[0];
  if (!d) return null;
  return {
    id: num(d.id),
    filename: str(d.filename),
    mime: str(d.mime),
    textContent: str(d.text_content),
    dataUrl: str(d.data_url),
    summary: str(d.summary),
    tags: str(d.tags),
    category: str(d.category),
    expiresOn: day(d.expires_on),
  };
}

export async function saveDocumentSummary(userId: string, id: number, summary: string): Promise<Result> {
  const sql = await ensureProfile(userId);
  await sql`update documents set summary = ${clip(summary, 4000)} where id = ${id} and user_id = ${userId}`;
  return { ok: true };
}

export async function deleteDocument(userId: string, id: number): Promise<Result> {
  const sql = await ensureProfile(userId);
  await sql`delete from documents where id = ${id} and user_id = ${userId}`;
  await audit(sql, userId, "delete_document", String(id));
  return { ok: true };
}

export async function createTransaction(
  userId: string,
  input: {
    kind: string;
    amount: string;
    currency?: string;
    category?: string;
    subcategory?: string;
    paymentMethod?: string;
    merchant?: string;
    note?: string;
    occurredOn?: string;
    source?: string;
    account?: string;
    counterpartyAccount?: string;
    direction?: string;
    cycleId?: string;
    reference?: string;
    idempotencyKey?: string | null;
  },
): Promise<Result<{ id: number }>> {
  const sql = await ensureProfile(userId);
  const lim = await limits(sql, userId);
  const currency = clip(input.currency, 8).toUpperCase() || str(lim?.currency) || "INR";
  const minor = toMinor(input.amount, currency);
  if (minor == null || minor <= 0) return fail("Enter a valid positive amount.");
  const kind = input.kind.trim().toLowerCase();
  if (kind !== "income" && kind !== "expense" && kind !== "refund" && kind !== "transfer") {
    return fail("Type must be income, expense, refund, or transfer.");
  }
  const when = clip(input.occurredOn, 10) || todayKey(str(lim?.timezone) || "UTC");
  const cycleId = clip(input.cycleId, 7) || when.slice(0, 7);
  const account = input.account === "savings" || input.account === "investments" ? input.account : "main";
  const counterparty = input.counterpartyAccount === "savings" || input.counterpartyAccount === "investments" || input.counterpartyAccount === "main"
    ? input.counterpartyAccount
    : kind === "transfer" ? (account === "main" ? "savings" : "main") : "";
  const direction = input.direction || (kind === "expense" ? "debit" : "credit");
  const defaultCat = kind === "income" ? "Income" : kind === "transfer" ? "Savings" : "General";
  const category = clip(input.category, 40) || defaultCat;
  const reference = clip(input.reference, 40) || (kind === "income" && category.toLowerCase() === "salary" ? "salary" : "user");
  const note = clip(input.note, 400);

  const rows = input.idempotencyKey
    ? await sql<{ id: number }>`
        insert into transactions (
          user_id, kind, amount_minor, currency, category, subcategory, payment_method, merchant,
          note, occurred_on, source, account, counterparty_account, direction, cycle_id, reference, idempotency_key
        )
        values (
          ${userId}, ${kind}, ${minor}, ${currency}, ${category}, ${clip(input.subcategory, 40)},
          ${clip(input.paymentMethod, 40)}, ${clip(input.merchant, 120)}, ${note}, ${when},
          ${clip(input.source, 20) || "user"}, ${account}, ${counterparty}, ${direction}, ${cycleId}, ${reference},
          ${clip(input.idempotencyKey, 120)}
        )
        on conflict (user_id, idempotency_key) where idempotency_key is not null do nothing
        returning id
      `
    : await sql<{ id: number }>`
        insert into transactions (
          user_id, kind, amount_minor, currency, category, subcategory, payment_method, merchant,
          note, occurred_on, source, account, counterparty_account, direction, cycle_id, reference
        )
        values (
          ${userId}, ${kind}, ${minor}, ${currency}, ${category}, ${clip(input.subcategory, 40)},
          ${clip(input.paymentMethod, 40)}, ${clip(input.merchant, 120)}, ${note}, ${when},
          ${clip(input.source, 20) || "user"}, ${account}, ${counterparty}, ${direction}, ${cycleId}, ${reference}
        ) returning id
      `;

  await reconcileFinanceAccounts(sql, userId, currency);
  if (!rows[0]) return fail("This transaction has already been recorded.");
  return { ok: true, id: rows[0].id };
}

export async function updateTransaction(
  userId: string,
  input: {
    id: number;
    kind?: string;
    amount?: string;
    currency?: string;
    category?: string;
    note?: string;
    occurredOn?: string;
    account?: string;
    counterpartyAccount?: string;
  },
): Promise<Result> {
  const sql = await ensureProfile(userId);
  const existingRows = await sql<Row>`select * from transactions where id = ${input.id} and user_id = ${userId}`;
  const ex = existingRows[0];
  if (!ex) return fail("Transaction not found.");
  const oldCurrency = str(ex.currency) || "INR";
  const currency = clip(input.currency, 8).toUpperCase() || oldCurrency;
  const minor = input.amount !== undefined ? toMinor(input.amount, currency) : num(ex.amount_minor);
  if (minor == null || minor <= 0) return fail("Enter a valid positive amount.");
  const kind = input.kind ? input.kind.trim().toLowerCase() : str(ex.kind);
  if (kind !== "income" && kind !== "expense" && kind !== "refund" && kind !== "transfer") {
    return fail("Type must be income, expense, refund, or transfer.");
  }
  const occurredOn = input.occurredOn ? clip(input.occurredOn, 10) : (day(ex.occurred_on) ?? todayKey("UTC"));
  const cycleId = occurredOn.slice(0, 7);
  const account = input.account ? (input.account === "savings" || input.account === "investments" ? input.account : "main") : (str(ex.account) || "main");
  const counterparty = input.counterpartyAccount !== undefined
    ? (input.counterpartyAccount === "savings" || input.counterpartyAccount === "investments" || input.counterpartyAccount === "main" ? input.counterpartyAccount : "")
    : str(ex.counterparty_account);

  await sql`
    update transactions
    set
      kind = ${kind},
      amount_minor = ${minor},
      currency = ${currency},
      category = ${input.category !== undefined ? (clip(input.category, 40) || "General") : str(ex.category)},
      note = ${input.note !== undefined ? clip(input.note, 400) : str(ex.note)},
      occurred_on = ${occurredOn},
      cycle_id = ${cycleId},
      account = ${account},
      counterparty_account = ${counterparty}
    where id = ${input.id} and user_id = ${userId}
  `;
  await logFinanceAudit(sql, userId, "edit_transaction", "transaction", input.id, input.note ?? str(ex.note), minor, currency);
  await reconcileFinanceAccounts(sql, userId, oldCurrency);
  if (currency !== oldCurrency) await reconcileFinanceAccounts(sql, userId, currency);
  return { ok: true };
}

export async function deleteTransaction(userId: string, id: number): Promise<Result> {
  const sql = await ensureProfile(userId);
  const existing = await sql<{ currency: string; note: string; amount_minor: number }>`
    select currency, note, amount_minor from transactions where id = ${id} and user_id = ${userId}
  `;
  await sql`delete from transactions where id = ${id} and user_id = ${userId}`;
  if (existing[0]?.currency) {
    await logFinanceAudit(sql, userId, "delete_transaction", "transaction", id, str(existing[0].note), num(existing[0].amount_minor), str(existing[0].currency));
    await reconcileFinanceAccounts(sql, userId, str(existing[0].currency));
  }
  return { ok: true };
}

export async function createRecurringAllocation(
  userId: string,
  input: Parameters<typeof createRecurringAllocationDb>[2],
) {
  const sql = await ensureProfile(userId);
  return createRecurringAllocationDb(sql, userId, input);
}

export async function toggleRecurringAllocation(userId: string, id: number, enabled: boolean) {
  const sql = await ensureProfile(userId);
  return toggleRecurringAllocationDb(sql, userId, id, enabled);
}

export async function deleteRecurringAllocation(userId: string, id: number) {
  const sql = await ensureProfile(userId);
  return deleteRecurringAllocationDb(sql, userId, id);
}

export async function saveFinanceConfig(
  userId: string,
  input: Parameters<typeof saveFinanceConfigDb>[2],
): Promise<Result> {
  const sql = await ensureProfile(userId);
  return saveFinanceConfigDb(sql, userId, input);
}

export async function runFinanceCycles(
  userId: string,
  opts?: { forceSalaryCycle?: string; forceMonthEndCycle?: string },
) {
  const sql = await ensureProfile(userId);
  const lim = await limits(sql, userId);
  return runMonthlyFinanceAutomation(sql, userId, str(lim?.timezone) || "UTC", opts);
}

export async function createSavingsGoal(
  userId: string,
  input: Parameters<typeof createSavingsGoalDb>[2],
) {
  const sql = await ensureProfile(userId);
  return createSavingsGoalDb(sql, userId, input);
}

export async function updateSavingsGoal(
  userId: string,
  input: Parameters<typeof updateSavingsGoalDb>[2],
) {
  const sql = await ensureProfile(userId);
  return updateSavingsGoalDb(sql, userId, input);
}

export async function contributeToSavingsGoal(
  userId: string,
  input: Parameters<typeof contributeSavingsGoalDb>[3],
) {
  const sql = await ensureProfile(userId);
  const lim = await limits(sql, userId);
  return contributeSavingsGoalDb(sql, userId, str(lim?.timezone) || "UTC", input);
}

export async function deleteSavingsGoal(userId: string, id: number) {
  const sql = await ensureProfile(userId);
  return deleteSavingsGoalDb(sql, userId, id);
}

export async function upsertBudget(
  userId: string,
  input: { category: string; amount: string; month: string; currency?: string; warningPct?: number; criticalPct?: number },
): Promise<Result> {
  const sql = await ensureProfile(userId);
  const lim = await limits(sql, userId);
  const currency = clip(input.currency, 8) || str(lim?.currency) || "INR";
  const minor = toMinor(input.amount, currency);
  const category = clip(input.category, 40);
  const month = clip(input.month, 7);
  if (!category || !month || minor == null || minor <= 0) return fail("Category, month, and positive amount are required.");
  const warn = Math.max(10, Math.min(99, Math.round(Number(input.warningPct) || 70)));
  const crit = Math.max(warn, Math.min(100, Math.round(Number(input.criticalPct) || 90)));
  await sql`
    insert into budgets (user_id, category, amount_minor, currency, month, warning_pct, critical_pct)
    values (${userId}, ${category}, ${minor}, ${currency}, ${month}, ${warn}, ${crit})
    on conflict (user_id, category, month, currency)
    do update set amount_minor = excluded.amount_minor, warning_pct = excluded.warning_pct, critical_pct = excluded.critical_pct
  `;
  return { ok: true };
}

export async function deleteBudget(userId: string, id: number): Promise<Result> {
  const sql = await ensureProfile(userId);
  await sql`delete from budgets where id = ${id} and user_id = ${userId}`;
  return { ok: true };
}

export async function createBill(
  userId: string,
  input: { name: string; amount: string; currency?: string; cadence?: string; nextDue: string; category?: string; paymentAccount?: string; reminderDays?: number; notes?: string; source?: string },
): Promise<Result<{ id: number }>> {
  const sql = await ensureProfile(userId);
  const lim = await limits(sql, userId);
  const currency = clip(input.currency, 8) || str(lim?.currency) || "INR";
  const minor = toMinor(input.amount, currency);
  const name = clip(input.name, 120);
  if (!name || minor == null || minor <= 0 || !input.nextDue) return fail("Bill needs a name, positive amount, and due date.");
  const cadence = CADENCE.has(input.cadence ?? "") ? (input.cadence as string) : "monthly";
  const payAcc = input.paymentAccount === "savings" ? "savings" : "main";
  const remDays = Math.max(0, Math.min(30, Math.round(Number(input.reminderDays) || 3)));
  const rows = await sql<{ id: number }>`
    insert into bills (user_id, name, amount_minor, currency, cadence, next_due, category, source, status, payment_account, reminder_days, notes)
    values (
      ${userId}, ${name}, ${minor}, ${currency}, ${cadence}, ${input.nextDue},
      ${clip(input.category, 40) || "Bills"}, ${clip(input.source, 20) || "user"}, 'upcoming', ${payAcc}, ${remDays}, ${clip(input.notes, 300)}
    ) returning id
  `;
  return { ok: true, id: rows[0].id };
}

export async function updateBill(
  userId: string,
  input: { id: number; name?: string; amount?: string; nextDue?: string; cadence?: string; category?: string; active?: boolean; status?: string },
): Promise<Result> {
  const sql = await ensureProfile(userId);
  const rows = await sql<Row>`select * from bills where id = ${input.id} and user_id = ${userId}`;
  const b = rows[0];
  if (!b) return fail("Bill not found.");
  const currency = str(b.currency) || "INR";
  const minor = input.amount !== undefined ? toMinor(input.amount, currency) : num(b.amount_minor);
  if (minor == null || minor <= 0) return fail("Enter a positive bill amount.");
  const cadence = input.cadence && CADENCE.has(input.cadence) ? input.cadence : str(b.cadence) || "monthly";
  const status = input.status === "cancelled" || input.status === "paid" || input.status === "upcoming" ? input.status : str(b.status) || "upcoming";
  const active = input.active !== undefined ? input.active : (status !== "cancelled");
  await sql`
    update bills
    set
      name = ${input.name !== undefined ? (clip(input.name, 120) || str(b.name)) : str(b.name)},
      amount_minor = ${minor},
      next_due = ${input.nextDue ? clip(input.nextDue, 10) : (day(b.next_due) ?? todayKey("UTC"))},
      cadence = ${cadence},
      category = ${input.category !== undefined ? (clip(input.category, 40) || "Bills") : str(b.category)},
      active = ${active},
      status = ${status}
    where id = ${input.id} and user_id = ${userId}
  `;
  return { ok: true };
}

export async function markBillPaid(userId: string, id: number): Promise<Result> {
  const sql = await ensureProfile(userId);
  const rows = await sql<Row>`select * from bills where id = ${id} and user_id = ${userId}`;
  const b = rows[0];
  if (!b) return fail("Bill not found.");
  const due = day(b.next_due) ?? todayKey("UTC");
  const cadence = str(b.cadence) || "monthly";
  const next = advanceBillDate(due, cadence);
  const idempotencyKey = `bill_paid:${id}:${due}`;
  const major = str(b.currency) === "JPY" ? String(num(b.amount_minor)) : (num(b.amount_minor) / 100).toFixed(2);
  const txRes = await createTransaction(userId, {
    kind: "expense",
    amount: major,
    currency: str(b.currency),
    category: str(b.category) || "Bills",
    note: `Paid ${str(b.name)}`,
    occurredOn: due,
    account: str(b.payment_account) === "savings" ? "savings" : "main",
    source: "bill",
    reference: "bill_payment",
    idempotencyKey,
  });
  if (!txRes.ok) return txRes;
  await sql`update bills set next_due = ${next}, last_paid_on = ${due}, status = 'upcoming' where id = ${id} and user_id = ${userId}`;
  await logFinanceAudit(sql, userId, "bill_paid", "bill", id, `${str(b.name)} (${due})`, num(b.amount_minor), str(b.currency));
  return { ok: true };
}

export async function deleteBill(userId: string, id: number): Promise<Result> {
  const sql = await ensureProfile(userId);
  await sql`delete from bills where id = ${id} and user_id = ${userId}`;
  return { ok: true };
}

export async function createGoal(
  userId: string,
  input: { title: string; details?: string; deadline?: string | null; source?: string },
): Promise<Result<{ id: number }>> {
  const sql = await ensureProfile(userId);
  const title = clip(input.title, 180);
  if (!title) return fail("Goal needs a title.");
  const rows = await sql<{ id: number }>`
    insert into goals (user_id, title, details, deadline, source)
    values (${userId}, ${title}, ${clip(input.details, 4000)}, ${input.deadline || null}, ${clip(input.source, 20) || "user"})
    returning id
  `;
  return { ok: true, id: rows[0].id };
}

export async function updateGoal(
  userId: string,
  input: { id: number; title: string; details: string; deadline: string | null; status: string; progress: number },
): Promise<Result> {
  const sql = await ensureProfile(userId);
  const title = clip(input.title, 180);
  if (!title) return fail("Goal needs a title.");
  const status = ["active", "paused", "done"].includes(input.status) ? input.status : "active";
  const progress = Math.max(0, Math.min(100, Math.round(input.progress || 0)));
  await sql`
    update goals set title = ${title}, details = ${clip(input.details, 4000)}, deadline = ${input.deadline || null},
      status = ${status}, progress = ${progress}
    where id = ${input.id} and user_id = ${userId}
  `;
  return { ok: true };
}

export async function deleteGoal(userId: string, id: number): Promise<Result> {
  const sql = await ensureProfile(userId);
  await sql`delete from goals where id = ${id} and user_id = ${userId}`;
  return { ok: true };
}

async function refreshGoalProgress(sql: Sql, userId: string, goalId: number) {
  const rows = await sql<Row>`select done from milestones where goal_id = ${goalId} and user_id = ${userId}`;
  if (!rows.length) return;
  const done = rows.filter((r) => bool(r.done)).length;
  const progress = Math.round((done / rows.length) * 100);
  await sql`update goals set progress = ${progress} where id = ${goalId} and user_id = ${userId}`;
}

export async function addMilestones(
  userId: string,
  goalId: number,
  items: { title: string; dueOn?: string | null }[],
): Promise<Result> {
  const sql = await ensureProfile(userId);
  const owned = await sql`select id from goals where id = ${goalId} and user_id = ${userId}`;
  if (!owned[0]) return fail("Goal not found.");
  for (const item of items.slice(0, 12)) {
    const title = clip(item.title, 180);
    if (!title) continue;
    await sql`
      insert into milestones (goal_id, user_id, title, due_on)
      values (${goalId}, ${userId}, ${title}, ${item.dueOn || null})
    `;
  }
  await refreshGoalProgress(sql, userId, goalId);
  return { ok: true };
}

export async function toggleMilestone(userId: string, id: number, done: boolean): Promise<Result> {
  const sql = await ensureProfile(userId);
  const rows = await sql<Row>`select goal_id from milestones where id = ${id} and user_id = ${userId}`;
  if (!rows[0]) return fail("Milestone not found.");
  await sql`update milestones set done = ${done} where id = ${id} and user_id = ${userId}`;
  await refreshGoalProgress(sql, userId, num(rows[0].goal_id));
  return { ok: true };
}

export async function deleteMilestone(userId: string, id: number): Promise<Result> {
  const sql = await ensureProfile(userId);
  const rows = await sql<Row>`select goal_id from milestones where id = ${id} and user_id = ${userId}`;
  await sql`delete from milestones where id = ${id} and user_id = ${userId}`;
  if (rows[0]) await refreshGoalProgress(sql, userId, num(rows[0].goal_id));
  return { ok: true };
}

export async function createHabit(userId: string, title: string, cadence = "daily"): Promise<Result<{ id: number }>> {
  const sql = await ensureProfile(userId);
  const t = clip(title, 120);
  if (!t) return fail("Habit needs a name.");
  const cad = cadence === "weekly" ? "weekly" : "daily";
  const rows = await sql<{ id: number }>`
    insert into habits (user_id, title, cadence) values (${userId}, ${t}, ${cad}) returning id
  `;
  return { ok: true, id: rows[0].id };
}

export async function toggleHabit(userId: string, habitId: number, day: string, on: boolean): Promise<Result> {
  const sql = await ensureProfile(userId);
  const owned = await sql`select id from habits where id = ${habitId} and user_id = ${userId}`;
  if (!owned[0]) return fail("Habit not found.");
  if (on) {
    await sql`
      insert into habit_logs (habit_id, user_id, logged_on) values (${habitId}, ${userId}, ${day})
      on conflict (habit_id, logged_on) do nothing
    `;
  } else {
    await sql`delete from habit_logs where habit_id = ${habitId} and user_id = ${userId} and logged_on = ${day}`;
  }
  return { ok: true };
}

export async function deleteHabit(userId: string, id: number): Promise<Result> {
  const sql = await ensureProfile(userId);
  await sql`delete from habits where id = ${id} and user_id = ${userId}`;
  return { ok: true };
}

export async function createTrip(
  userId: string,
  input: { title: string; destination?: string; startsOn?: string | null; endsOn?: string | null; budget?: string; notes?: string; currency?: string; source?: string },
): Promise<Result<{ id: number }>> {
  const sql = await ensureProfile(userId);
  const lim = await limits(sql, userId);
  const title = clip(input.title, 160);
  if (!title) return fail("Trip needs a name.");
  const currency = clip(input.currency, 8) || str(lim?.currency) || "USD";
  const budget = input.budget ? (toMinor(input.budget, currency) ?? 0) : 0;
  const rows = await sql<{ id: number }>`
    insert into trips (user_id, title, destination, starts_on, ends_on, budget_minor, currency, notes, source)
    values (
      ${userId}, ${title}, ${clip(input.destination, 160)}, ${input.startsOn || null}, ${input.endsOn || null},
      ${budget}, ${currency}, ${clip(input.notes, 4000)}, ${clip(input.source, 20) || "user"}
    ) returning id
  `;
  return { ok: true, id: rows[0].id };
}

export async function updateTrip(
  userId: string,
  input: { id: number; title: string; destination: string; startsOn: string | null; endsOn: string | null; budget: string; notes: string; status: string; currency: string },
): Promise<Result> {
  const sql = await ensureProfile(userId);
  const title = clip(input.title, 160);
  if (!title) return fail("Trip needs a name.");
  const currency = clip(input.currency, 8) || "USD";
  const budget = toMinor(input.budget || "0", currency) ?? 0;
  const status = ["planning", "upcoming", "done"].includes(input.status) ? input.status : "planning";
  await sql`
    update trips set title = ${title}, destination = ${clip(input.destination, 160)}, starts_on = ${input.startsOn || null},
      ends_on = ${input.endsOn || null}, budget_minor = ${budget}, currency = ${currency}, notes = ${clip(input.notes, 4000)}, status = ${status}
    where id = ${input.id} and user_id = ${userId}
  `;
  return { ok: true };
}

export async function deleteTrip(userId: string, id: number): Promise<Result> {
  const sql = await ensureProfile(userId);
  await sql`delete from trips where id = ${id} and user_id = ${userId}`;
  return { ok: true };
}

export async function createTripItem(
  userId: string,
  input: { tripId: number; kind: string; title: string; detail?: string },
): Promise<Result<{ id: number }>> {
  const sql = await ensureProfile(userId);
  const owned = await sql`select id from trips where id = ${input.tripId} and user_id = ${userId}`;
  if (!owned[0]) return fail("Trip not found.");
  const title = clip(input.title, 180);
  if (!title) return fail("Item needs a title.");
  const kind = ["itinerary", "packing", "document"].includes(input.kind) ? input.kind : "packing";
  const rows = await sql<{ id: number }>`
    insert into trip_items (trip_id, user_id, kind, title, detail)
    values (${input.tripId}, ${userId}, ${kind}, ${title}, ${clip(input.detail, 500)})
    returning id
  `;
  return { ok: true, id: rows[0].id };
}

export async function toggleTripItem(userId: string, id: number, done: boolean): Promise<Result> {
  const sql = await ensureProfile(userId);
  await sql`update trip_items set done = ${done} where id = ${id} and user_id = ${userId}`;
  return { ok: true };
}

export async function deleteTripItem(userId: string, id: number): Promise<Result> {
  const sql = await ensureProfile(userId);
  await sql`delete from trip_items where id = ${id} and user_id = ${userId}`;
  return { ok: true };
}

const TRIGGERS = new Set(["bill_due", "weekly_digest", "event_soon", "goal_deadline", "task_due"]);

export async function createAutomation(
  userId: string,
  input: { name: string; triggerType: string; config: Record<string, number>; source?: string },
): Promise<Result<{ id: number }>> {
  const sql = await ensureProfile(userId);
  const lim = await limits(sql, userId);
  if (!lim) return fail("Profile missing.");
  if ((await countTable(sql, "automations", userId)) >= num(lim.automation_limit)) {
    return fail("Automation limit reached for this plan.");
  }
  if (!TRIGGERS.has(input.triggerType)) return fail("Unknown trigger.");
  const name = clip(input.name, 120);
  if (!name) return fail("Automation needs a name.");
  const rows = await sql<{ id: number }>`
    insert into automations (user_id, name, trigger_type, config, source)
    values (${userId}, ${name}, ${input.triggerType}, ${JSON.stringify(input.config ?? {})}, ${clip(input.source, 20) || "user"})
    returning id
  `;
  return { ok: true, id: rows[0].id };
}

export async function toggleAutomation(userId: string, id: number, enabled: boolean): Promise<Result> {
  const sql = await ensureProfile(userId);
  await sql`update automations set enabled = ${enabled} where id = ${id} and user_id = ${userId}`;
  return { ok: true };
}

export async function deleteAutomation(userId: string, id: number): Promise<Result> {
  const sql = await ensureProfile(userId);
  await sql`delete from automations where id = ${id} and user_id = ${userId}`;
  await audit(sql, userId, "revoke_automation", String(id));
  return { ok: true };
}

function weekdayIndex(timeZone: string): number {
  const wd = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short" }).format(new Date());
  return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(wd);
}

export async function runAutomations(userId: string, force: boolean): Promise<Result<{ ran: number }>> {
  const sql = await ensureProfile(userId);
  const prof = await limits(sql, userId);
  const tz = str(prof?.timezone) || "UTC";
  const today = todayKey(tz);
  const rows = await sql<Row>`select * from automations where user_id = ${userId} and enabled = true`;
  let ran = 0;
  for (const a of rows) {
    const last = iso(a.last_run_at);
    if (!force && last && todayKey(tz, new Date(last)) === today) continue;
    try {
      const config = json<Record<string, number>>(a.config, {});
      const detail = await fireAutomation(sql, userId, str(a.trigger_type), config, tz, today);
      await sql`
        insert into automation_runs (automation_id, user_id, status, detail) values (${num(a.id)}, ${userId}, 'ok', ${detail})
      `;
      await sql`update automations set last_run_at = now(), last_error = '' where id = ${num(a.id)} and user_id = ${userId}`;
      ran += 1;
    } catch (err) {
      const message = err instanceof Error ? err.message : "Run failed";
      await sql`
        insert into automation_runs (automation_id, user_id, status, detail) values (${num(a.id)}, ${userId}, 'error', ${message})
      `;
      await sql`update automations set last_run_at = now(), last_error = ${clip(message, 300)} where id = ${num(a.id)}`;
      ran += 1;
    }
  }
  return { ok: true, ran };
}

async function notify(sql: Sql, userId: string, title: string, body: string, href: string) {
  await sql`
    insert into notifications (user_id, title, body, href) values (${userId}, ${clip(title, 140)}, ${clip(body, 500)}, ${href})
  `;
}

async function fireAutomation(sql: Sql, userId: string, trigger: string, config: Record<string, number>, tz: string, today: string) {
  if (trigger === "bill_due") {
    const days = config.days ?? 3;
    const until = shiftDay(today, days);
    const bills = await sql<Row>`
      select name, next_due from bills
      where user_id = ${userId} and active = true and next_due <= ${until} and next_due >= ${today}
    `;
    if (!bills.length) return "No bills inside the window.";
    const names = bills.map((b) => str(b.name)).join(", ");
    await notify(sql, userId, "Bills coming due", names, "/money");
    return `Reminded about ${bills.length} bill(s): ${names}`;
  }
  if (trigger === "task_due") {
    const days = config.days ?? 1;
    const until = new Date(zonedToUtc(shiftDay(today, days), "23:59", tz)).toISOString();
    const now = new Date().toISOString();
    const tasks = await sql<Row>`
      select title from tasks where user_id = ${userId} and status <> 'done' and due_at is not null and due_at <= ${until} and due_at >= ${now}
    `;
    if (!tasks.length) return "No tasks due in the window.";
    const names = tasks.map((t) => str(t.title)).slice(0, 8).join(", ");
    await notify(sql, userId, "Tasks coming due", names, "/tasks");
    return `Reminded about ${tasks.length} task(s).`;
  }
  if (trigger === "event_soon") {
    const hours = config.hours ?? 24;
    const until = new Date(Date.now() + hours * 3600_000).toISOString();
    const now = new Date().toISOString();
    const events = await sql<Row>`
      select title from events where user_id = ${userId} and starts_at >= ${now} and starts_at <= ${until}
    `;
    if (!events.length) return "No appointments in the window.";
    const names = events.map((e) => str(e.title)).join(", ");
    await notify(sql, userId, "Upcoming appointments", names, "/calendar");
    return `Reminded about ${events.length} event(s).`;
  }
  if (trigger === "goal_deadline") {
    const days = config.days ?? 7;
    const until = shiftDay(today, days);
    const goals = await sql<Row>`
      select title from goals where user_id = ${userId} and status = 'active' and deadline is not null and deadline <= ${until} and deadline >= ${today}
    `;
    if (!goals.length) return "No goal deadlines in the window.";
    const names = goals.map((g) => str(g.title)).join(", ");
    await notify(sql, userId, "Goal deadlines approaching", names, "/goals");
    return `Reminded about ${goals.length} goal(s).`;
  }
  if (trigger === "weekly_digest") {
    const want = config.weekday ?? 0;
    if (weekdayIndex(tz) !== want) return "Not the digest day.";
    const [tasks] = await sql<{ n: number }>`select count(*)::int as n from tasks where user_id = ${userId} and status <> 'done'`;
    const [done] = await sql<{ n: number }>`select count(*)::int as n from tasks where user_id = ${userId} and status = 'done'`;
    const body = `Open tasks: ${tasks?.n ?? 0}. Completed so far: ${done?.n ?? 0}. This note is counted from your LifeOS records, not estimated.`;
    await sql`
      insert into memories (user_id, title, body, folder, tags, source)
      values (${userId}, ${`Week of ${today}`}, ${body}, 'Reviews', 'digest', 'automation')
    `;
    await notify(sql, userId, "Weekly task summary", body, "/memory");
    return "Wrote the weekly summary into Memory.";
  }
  if (trigger === "email_followup") {
    const drafts = await sql<Row>`
      select subject, recipient_name, recipient_email from email_drafts where user_id = ${userId} and status = 'draft' order by id desc limit 8
    `;
    if (!drafts.length) return "No pending email drafts.";
    const names = drafts.map((d) => str(d.subject) || str(d.recipient_name) || str(d.recipient_email)).join(", ");
    await notify(sql, userId, "Email drafts ready to send", names, "/assistant");
    return `Flagged ${drafts.length} email draft(s) waiting to send.`;
  }
  return "Nothing to do.";
}

export async function markNotificationsRead(userId: string): Promise<Result> {
  const sql = await ensureProfile(userId);
  await sql`update notifications set read = true where user_id = ${userId} and read = false`;
  return { ok: true };
}

export async function listMessages(userId: string, conversationId: number) {
  const sql = await ensureProfile(userId);
  const owned = await sql`select id from conversations where id = ${conversationId} and user_id = ${userId}`;
  if (!owned[0]) return [];
  const rows = await sql<Row>`
    select * from messages where conversation_id = ${conversationId} and user_id = ${userId} order by id
  `;
  return rows.map((m) => ({
    id: num(m.id),
    role: str(m.role),
    content: str(m.content),
    meta: json<import("@/lib/lifeos/types").MessageMeta>(m.meta, {}),
    createdAt: iso(m.created_at) ?? "",
  }));
}

export async function ensureConversation(userId: string, conversationId: number | null, title: string) {
  const sql = await ensureProfile(userId);
  if (conversationId) {
    const rows = await sql<{ id: number }>`select id from conversations where id = ${conversationId} and user_id = ${userId}`;
    if (rows[0]) return rows[0].id;
  }
  const created = await sql<{ id: number }>`
    insert into conversations (user_id, title) values (${userId}, ${clip(title, 80) || "New conversation"}) returning id
  `;
  return created[0].id;
}

export async function insertMessage(
  userId: string,
  conversationId: number,
  role: string,
  content: string,
  meta: object,
) {
  const sql = await ensureProfile(userId);
  const rows = await sql<{ id: number }>`
    insert into messages (conversation_id, user_id, role, content, meta)
    values (${conversationId}, ${userId}, ${role}, ${content}, ${JSON.stringify(meta)})
    returning id
  `;
  return rows[0].id;
}

export async function deleteConversation(userId: string, id: number): Promise<Result> {
  const sql = await ensureProfile(userId);
  await sql`delete from conversations where id = ${id} and user_id = ${userId}`;
  return { ok: true };
}

export async function consumeAi(
  userId: string,
  budget?: { dailyBudgetMicros: number; monthlyBudgetMicros: number },
): Promise<{ ok: true; used: number; limit: number; tokensUsed: number; tokenLimit: number } | { ok: false; error: string }> {
  const sql = await ensureProfile(userId);
  const lim = await limits(sql, userId);
  if (!lim) return fail("Profile missing.");
  const tz = str(lim.timezone) || "UTC";
  const today = todayKey(tz);
  const monthPrefix = today.slice(0, 7);
  const rows = await sql<{ n: number; tokens: number; cost: number }>`
    select count as n, coalesce(total_tokens, 0)::int as tokens, coalesce(estimated_cost_micros, 0)::bigint as cost
    from ai_usage where user_id = ${userId} and day = ${today}
  `;
  const used = rows[0]?.n ?? 0;
  const tokensUsed = rows[0]?.tokens ?? 0;
  const dailyCostMicros = Number(rows[0]?.cost ?? 0);
  const limit = num(lim.ai_daily);
  const tokenLimit = num(lim.ai_token_daily) || 25000;
  if (used >= limit) return fail(`You've reached today's assistant message limit (${limit}). It resets tomorrow.`);
  if (tokensUsed >= tokenLimit) return fail("You've reached today's assistant usage limit. It resets tomorrow.");
  if (budget) {
    if (dailyCostMicros >= budget.dailyBudgetMicros) {
      return fail("You've reached today's assistant usage budget. It resets tomorrow.");
    }
    const monthlyRows = await sql<{ cost: number }>`
      select coalesce(sum(estimated_cost_micros), 0)::bigint as cost
      from ai_usage where user_id = ${userId} and day::text like ${monthPrefix + "%"}
    `;
    const monthlyCostMicros = Number(monthlyRows[0]?.cost ?? 0);
    if (monthlyCostMicros >= budget.monthlyBudgetMicros) {
      return fail("You've reached this month's assistant usage budget. Please check your plan settings.");
    }
  }
  const next = await sql<{ n: number; tokens: number }>`
    insert into ai_usage (user_id, day, count) values (${userId}, ${today}, 1)
    on conflict (user_id, day) do update set count = ai_usage.count + 1
    returning count as n, coalesce(total_tokens, 0)::int as tokens
  `;
  return { ok: true, used: next[0]?.n ?? used + 1, limit, tokensUsed: next[0]?.tokens ?? tokensUsed, tokenLimit };
}

export async function recordAiTokens(
  userId: string,
  promptTokens: number,
  completionTokens: number,
  estimatedCostMicros = 0,
) {
  const p = Math.max(0, Math.round(promptTokens));
  const c = Math.max(0, Math.round(completionTokens));
  const cost = Math.max(0, Math.round(estimatedCostMicros));
  const total = p + c;
  if (!total && !cost) return;
  const sql = await ensureProfile(userId);
  const lim = await limits(sql, userId);
  const tz = str(lim?.timezone) || "UTC";
  const today = todayKey(tz);
  await sql`
    insert into ai_usage (user_id, day, count, prompt_tokens, completion_tokens, total_tokens, estimated_cost_micros)
    values (${userId}, ${today}, 0, ${p}, ${c}, ${total}, ${cost})
    on conflict (user_id, day) do update set
      prompt_tokens = coalesce(ai_usage.prompt_tokens, 0) + ${p},
      completion_tokens = coalesce(ai_usage.completion_tokens, 0) + ${c},
      total_tokens = coalesce(ai_usage.total_tokens, 0) + ${total},
      estimated_cost_micros = coalesce(ai_usage.estimated_cost_micros, 0) + ${cost}
  `;
}

export async function upsertDocumentEmbeddings(
  userId: string,
  sourceType: "document" | "memory",
  sourceId: number,
  chunks: { text: string; embedding: number[] }[],
  modelId: string,
) {
  const sql = await ensureProfile(userId);
  await sql`delete from document_embeddings where user_id = ${userId} and source_type = ${sourceType} and source_id = ${sourceId}`;
  for (let i = 0; i < chunks.length; i += 1) {
    const ch = chunks[i];
    if (!ch.text || !ch.embedding.length) continue;
    await sql`
      insert into document_embeddings (user_id, source_type, source_id, chunk_index, chunk_text, embedding_json, model_id, updated_at)
      values (${userId}, ${sourceType}, ${sourceId}, ${i}, ${clip(ch.text, 2000)}, ${JSON.stringify(ch.embedding)}, ${clip(modelId, 64)}, now())
      on conflict (user_id, source_type, source_id, chunk_index) do update set
        chunk_text = excluded.chunk_text,
        embedding_json = excluded.embedding_json,
        model_id = excluded.model_id,
        updated_at = now()
    `;
  }
}

export async function listUserEmbeddingChunks(
  userId: string,
  sourceType?: "document" | "memory",
): Promise<{ sourceType: "document" | "memory"; sourceId: number; chunkIndex: number; text: string; embedding: number[] }[]> {
  const sql = await ensureProfile(userId);
  const rows = sourceType
    ? await sql<Row>`
        select source_type, source_id, chunk_index, chunk_text, embedding_json
        from document_embeddings where user_id = ${userId} and source_type = ${sourceType}
        order by updated_at desc limit 200
      `
    : await sql<Row>`
        select source_type, source_id, chunk_index, chunk_text, embedding_json
        from document_embeddings where user_id = ${userId}
        order by updated_at desc limit 200
      `;
  const out: { sourceType: "document" | "memory"; sourceId: number; chunkIndex: number; text: string; embedding: number[] }[] = [];
  for (const r of rows) {
    try {
      const vec = JSON.parse(str(r.embedding_json)) as number[];
      if (Array.isArray(vec) && vec.length) {
        out.push({
          sourceType: str(r.source_type) === "memory" ? "memory" : "document",
          sourceId: num(r.source_id),
          chunkIndex: num(r.chunk_index),
          text: str(r.chunk_text),
          embedding: vec,
        });
      }
    } catch {
      // Skip malformed row.
    }
  }
  return out;
}

export async function assistantContext(userId: string, query: string) {
  const sql = await ensureProfile(userId);
  const lim = await limits(sql, userId);
  const tz = str(lim?.timezone) || "UTC";
  const today = todayKey(tz);
  const tasks = await sql<Row>`
    select id, title, status, priority, due_at from tasks
    where user_id = ${userId} and status <> 'done' order by due_at nulls last limit 20
  `;
  const events = await sql<Row>`
    select id, title, starts_at, ends_at from events
    where user_id = ${userId} and starts_at > now() - interval '1 day' order by starts_at limit 12
  `;
  const bills = await sql<Row>`select id, name, next_due, amount_minor, currency from bills where user_id = ${userId} and active = true order by next_due limit 8`;
  const goals = await sql<Row>`select id, title, deadline, progress from goals where user_id = ${userId} and status = 'active' limit 8`;
  const words = query.toLowerCase().split(/\W+/).filter((w) => w.length > 2).slice(0, 6);
  let memories: Row[] = [];
  let documents: Row[] = [];
  if (words.length) {
    const like = `%${words[0].replace(/[%_\\]/g, "")}%`;
    memories = await sql<Row>`
      select id, title, left(body, 500) as body from memories
      where user_id = ${userId} and (title ilike ${like} or body ilike ${like} or tags ilike ${like})
      limit 5
    `;
    documents = await sql<Row>`
      select id, filename, left(text_content, 500) as body, summary from documents
      where user_id = ${userId} and (filename ilike ${like} or text_content ilike ${like} or summary ilike ${like} or tags ilike ${like})
      limit 4
    `;
  }
  const recentMem = await sql<Row>`select id, title from memories where user_id = ${userId} order by updated_at desc limit 8`;
  return {
    timezone: tz,
    today,
    currency: str(lim?.currency) || "USD",
    locale: str(lim?.locale) || "en",
    name: str(lim?.preferred_name),
    focus: str(lim?.focus_areas),
    tasks: tasks.map((t) => ({ id: num(t.id), title: str(t.title), status: str(t.status), priority: str(t.priority), due: iso(t.due_at) })),
    events: events.map((e) => ({ id: num(e.id), title: str(e.title), start: iso(e.starts_at), end: iso(e.ends_at) })),
    bills: bills.map((b) => ({ id: num(b.id), name: str(b.name), due: day(b.next_due), amountMinor: num(b.amount_minor), currency: str(b.currency) })),
    goals: goals.map((g) => ({ id: num(g.id), title: str(g.title), deadline: day(g.deadline), progress: num(g.progress) })),
    memories,
    documents,
    recentMemoryTitles: recentMem.map((m) => ({ id: num(m.id), title: str(m.title) })),
  };
}

export async function findTaskByTitle(userId: string, title: string) {
  const sql = await ensureProfile(userId);
  const like = `%${clip(title, 80).replace(/[%_\\]/g, "")}%`;
  const rows = await sql<Row>`
    select id, title from tasks where user_id = ${userId} and status <> 'done' and title ilike ${like} limit 3
  `;
  return rows.map((r) => ({ id: num(r.id), title: str(r.title) }));
}

export async function ownedRecord(userId: string, type: string, id: number): Promise<boolean> {
  const sql = await ensureProfile(userId);
  const table =
    type === "task" ? "tasks" :
    type === "event" ? "events" :
    type === "reminder" ? "reminders" :
    type === "memory" ? "memories" :
    type === "document" ? "documents" :
    type === "transaction" ? "transactions" :
    type === "goal" ? "goals" :
    type === "trip" ? "trips" :
    type === "email_draft" ? "email_drafts" :
    type === "contact" ? "contacts" : "";
  if (!table) return false;
  if (table === "contacts") {
    const rows = await sql`select id from contacts where id = ${id} and user_id = ${userId}`;
    return Boolean(rows[0]);
  }
  if (table === "email_drafts") {
    const rows = await sql`select id from email_drafts where id = ${id} and user_id = ${userId}`;
    return Boolean(rows[0]);
  }
  if (table === "tasks") {
    const rows = await sql`select id from tasks where id = ${id} and user_id = ${userId}`;
    return Boolean(rows[0]);
  }
  if (table === "events") {
    const rows = await sql`select id from events where id = ${id} and user_id = ${userId}`;
    return Boolean(rows[0]);
  }
  if (table === "reminders") {
    const rows = await sql`select id from reminders where id = ${id} and user_id = ${userId}`;
    return Boolean(rows[0]);
  }
  if (table === "memories") {
    const rows = await sql`select id from memories where id = ${id} and user_id = ${userId}`;
    return Boolean(rows[0]);
  }
  if (table === "documents") {
    const rows = await sql`select id from documents where id = ${id} and user_id = ${userId}`;
    return Boolean(rows[0]);
  }
  if (table === "transactions") {
    const rows = await sql`select id from transactions where id = ${id} and user_id = ${userId}`;
    return Boolean(rows[0]);
  }
  if (table === "goals") {
    const rows = await sql`select id from goals where id = ${id} and user_id = ${userId}`;
    return Boolean(rows[0]);
  }
  const rows = await sql`select id from trips where id = ${id} and user_id = ${userId}`;
  return Boolean(rows[0]);
}

export async function deleteOwned(userId: string, type: string, id: number): Promise<Result> {
  if (!(await ownedRecord(userId, type, id))) return fail("That record is not yours, or it does not exist.");
  if (type === "task") return deleteTask(userId, id);
  if (type === "event") return deleteEvent(userId, id);
  if (type === "reminder") return deleteReminder(userId, id);
  if (type === "memory") return deleteMemory(userId, id);
  if (type === "document") return deleteDocument(userId, id);
  if (type === "transaction") return deleteTransaction(userId, id);
  if (type === "goal") return deleteGoal(userId, id);
  if (type === "trip") return deleteTrip(userId, id);
  if (type === "email_draft") return deleteEmailDraft(userId, id);
  if (type === "contact") return deleteContact(userId, id);
  return fail("Unknown record.");
}

export async function undoCreated(userId: string, items: { type: string; id: number }[]): Promise<Result> {
  for (const item of items) {
    const res = await deleteOwned(userId, item.type, item.id);
    if (!res.ok) return res;
  }
  return { ok: true };
}

function code() {
  const a = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let s = "";
  for (let i = 0; i < 6; i += 1) s += a[Math.floor(Math.random() * a.length)];
  return s;
}

export async function createHousehold(userId: string, name: string): Promise<Result<{ code: string }>> {
  const sql = await ensureProfile(userId);
  const label = clip(name, 80) || "Home";
  const id = `h_${Math.random().toString(36).slice(2, 10)}`;
  const join = code();
  await sql`insert into households (id, name, code, owner_id) values (${id}, ${label}, ${join}, ${userId})`;
  await sql`update profiles set household_id = ${id} where user_id = ${userId}`;
  return { ok: true, code: join };
}

export async function joinHousehold(userId: string, joinCode: string): Promise<Result> {
  const sql = await ensureProfile(userId);
  const rows = await sql<Row>`select id from households where code = ${clip(joinCode, 8).toUpperCase()}`;
  if (!rows[0]) return fail("No household uses that code.");
  await sql`update profiles set household_id = ${str(rows[0].id)} where user_id = ${userId}`;
  return { ok: true };
}

export async function leaveHousehold(userId: string): Promise<Result> {
  const sql = await ensureProfile(userId);
  await sql`update profiles set household_id = null where user_id = ${userId}`;
  return { ok: true };
}

export async function createSupport(userId: string, subject: string, body: string): Promise<Result> {
  const sql = await ensureProfile(userId);
  const s = clip(subject, 140);
  const b = clip(body, 4000);
  if (!s || !b) return fail("Subject and message are required.");
  const users = await sql<Row>`select email from "user" where id = ${userId}`;
  await sql`
    insert into support_requests (user_id, email, subject, body) values (${userId}, ${str(users[0]?.email)}, ${s}, ${b})
  `;
  return { ok: true };
}

export async function exportData(userId: string) {
  const ws = await loadWorkspace(userId);
  const sql = await sqlOf();
  const docs = await sql<Row>`select id, filename, mime, text_content, summary, tags, category, expires_on from documents where user_id = ${userId}`;
  return {
    exportedAt: new Date().toISOString(),
    workspace: ws,
    documentText: docs.map((d) => ({
      id: num(d.id),
      filename: str(d.filename),
      mime: str(d.mime),
      textContent: str(d.text_content),
      summary: str(d.summary),
      tags: str(d.tags),
      category: str(d.category),
      expiresOn: day(d.expires_on),
    })),
  };
}

export async function deleteAccount(userId: string, phrase: string): Promise<Result> {
  if (phrase !== "DELETE") return fail("Type DELETE to confirm.");
  const sql = await ensureProfile(userId);
  await sql`update profiles set household_id = null where household_id in (select id from households where owner_id = ${userId})`;
  await sql`delete from households where owner_id = ${userId}`;
  const tables = [
    "habit_logs", "milestones", "trip_items", "automation_runs", "messages", "subtasks",
    "tasks", "events", "reminders", "memories", "documents", "transactions", "budgets", "bills",
    "goals", "habits", "trips", "automations", "conversations", "notifications", "support_requests",
    "audit_logs", "ai_usage",
  ] as const;
  for (const table of tables) {
    if (table === "habit_logs") await sql`delete from habit_logs where user_id = ${userId}`;
    else if (table === "milestones") await sql`delete from milestones where user_id = ${userId}`;
    else if (table === "trip_items") await sql`delete from trip_items where user_id = ${userId}`;
    else if (table === "automation_runs") await sql`delete from automation_runs where user_id = ${userId}`;
    else if (table === "messages") await sql`delete from messages where user_id = ${userId}`;
    else if (table === "subtasks") await sql`delete from subtasks where user_id = ${userId}`;
    else if (table === "tasks") await sql`delete from tasks where user_id = ${userId}`;
    else if (table === "events") await sql`delete from events where user_id = ${userId}`;
    else if (table === "reminders") await sql`delete from reminders where user_id = ${userId}`;
    else if (table === "memories") await sql`delete from memories where user_id = ${userId}`;
    else if (table === "documents") await sql`delete from documents where user_id = ${userId}`;
    else if (table === "transactions") await sql`delete from transactions where user_id = ${userId}`;
    else if (table === "budgets") await sql`delete from budgets where user_id = ${userId}`;
    else if (table === "bills") await sql`delete from bills where user_id = ${userId}`;
    else if (table === "goals") await sql`delete from goals where user_id = ${userId}`;
    else if (table === "habits") await sql`delete from habits where user_id = ${userId}`;
    else if (table === "trips") await sql`delete from trips where user_id = ${userId}`;
    else if (table === "automations") await sql`delete from automations where user_id = ${userId}`;
    else if (table === "conversations") await sql`delete from conversations where user_id = ${userId}`;
    else if (table === "notifications") await sql`delete from notifications where user_id = ${userId}`;
    else if (table === "support_requests") await sql`delete from support_requests where user_id = ${userId}`;
    else if (table === "audit_logs") await sql`delete from audit_logs where user_id = ${userId}`;
    else await sql`delete from ai_usage where user_id = ${userId}`;
  }
  await sql`delete from profiles where user_id = ${userId}`;
  await sql`delete from "user" where id = ${userId}`;
  return { ok: true };
}

export async function clearSample(userId: string): Promise<Result> {
  const sql = await ensureProfile(userId);
  await sql`delete from subtasks where user_id = ${userId} and task_id in (select id from tasks where user_id = ${userId} and source = 'sample')`;
  await sql`delete from tasks where user_id = ${userId} and source = 'sample'`;
  await sql`delete from events where user_id = ${userId} and source = 'sample'`;
  await sql`delete from reminders where user_id = ${userId} and source = 'sample'`;
  await sql`delete from memories where user_id = ${userId} and source = 'sample'`;
  await sql`delete from documents where user_id = ${userId} and source = 'sample'`;
  await sql`delete from transactions where user_id = ${userId} and source = 'sample'`;
  await sql`delete from bills where user_id = ${userId} and source = 'sample'`;
  await sql`delete from milestones where user_id = ${userId} and goal_id in (select id from goals where user_id = ${userId} and source = 'sample')`;
  await sql`delete from goals where user_id = ${userId} and source = 'sample'`;
  await sql`delete from habit_logs where user_id = ${userId} and habit_id in (select id from habits where user_id = ${userId} and source = 'sample')`;
  await sql`delete from habits where user_id = ${userId} and source = 'sample'`;
  await sql`delete from trip_items where user_id = ${userId} and trip_id in (select id from trips where user_id = ${userId} and source = 'sample')`;
  await sql`delete from trips where user_id = ${userId} and source = 'sample'`;
  await sql`delete from automations where user_id = ${userId} and source = 'sample'`;
  return { ok: true };
}

export async function seedSample(userId: string): Promise<Result> {
  const sql = await ensureProfile(userId);
  const lim = await limits(sql, userId);
  const tz = str(lim?.timezone) || "UTC";
  const currency = str(lim?.currency) || "USD";
  const today = todayKey(tz);
  const tomorrow = shiftDay(today, 1);
  await clearSample(userId);
  await createTask(userId, { title: "Send the proposal", notes: "Keep it to one page.", priority: "high", dueAt: zonedToUtc(today, "16:00", tz), category: "Work", source: "sample" });
  const walk = await createTask(userId, { title: "Evening walk", priority: "low", dueAt: zonedToUtc(today, "18:30", tz), category: "Health", source: "sample" });
  await createTask(userId, { title: "Review lecture notes", priority: "med", dueAt: zonedToUtc(tomorrow, "09:30", tz), category: "Study", source: "sample" });
  if (walk.ok) await scheduleTask(userId, walk.id, zonedToUtc(today, "18:30", tz), zonedToUtc(today, "19:15", tz));
  await createEvent(userId, {
    title: "Design review",
    location: "Studio",
    startsAt: zonedToUtc(today, "14:00", tz),
    endsAt: zonedToUtc(today, "15:00", tz),
    reminderMinutes: 30,
    source: "sample",
  });
  await createEvent(userId, {
    title: "Dentist",
    location: "Clinic",
    startsAt: zonedToUtc(tomorrow, "11:00", tz),
    endsAt: zonedToUtc(tomorrow, "11:40", tz),
    source: "sample",
  });
  await createReminder(userId, { title: "Call the client", remindAt: zonedToUtc(tomorrow, "10:00", tz), source: "sample" });
  await createMemory(userId, {
    title: "Apartment rental agreement",
    folder: "Home",
    tags: "rent, lease",
    source: "sample",
    body: "Sample note, not a real contract. Landlord: Northwind Estates. Unit 4B. Lease started in March. Rent is due on the 3rd. Deposit was paid. Renewal conversation is six weeks before the end date.",
  });
  await createMemory(userId, {
    title: "How I like my week planned",
    folder: "Preferences",
    tags: "preferences",
    source: "sample",
    body: "Deep work before noon. Exercise after 6. No meetings on Friday afternoon.",
  });
  const docSql = await sqlOf();
  await docSql`
    insert into documents (user_id, filename, mime, size_bytes, text_content, tags, category, source, summary)
    values (
      ${userId}, 'rental-agreement-notes.txt', 'text/plain', 220,
      ${"Sample document. Apartment rental agreement notes for unit 4B at Northwind Estates. This is not a scanned passport or a real legal file."},
      'rent, home', 'Home', 'sample', ''
    )
  `;
  const amount = currency === "JPY" ? "1200" : "18.40";
  const income = currency === "INR" ? "85000" : currency === "JPY" ? "420000" : "3200";
  await createTransaction(userId, { kind: "expense", amount, currency, category: "Food", note: "Lunch", occurredOn: today, source: "sample" });
  await createTransaction(userId, { kind: "income", amount: income, currency, category: "Salary", note: "Recorded income", occurredOn: shiftDay(today, -2), source: "sample" });
  await upsertBudget(userId, { category: "Food", amount: currency === "JPY" ? "40000" : currency === "INR" ? "8000" : "400", month: today.slice(0, 7), currency });
  await createBill(userId, {
    name: "Electricity",
    amount: currency === "JPY" ? "8000" : currency === "INR" ? "2400" : "86",
    currency,
    cadence: "monthly",
    nextDue: shiftDay(today, 3),
    category: "Bills",
    source: "sample",
  });
  const goal = await createGoal(userId, {
    title: "Learn enough programming to ship a small tool",
    details: "Six focused months. Practice beats collecting tutorials.",
    deadline: shiftDay(today, 180),
    source: "sample",
  });
  if (goal.ok) {
    await addMilestones(userId, goal.id, [
      { title: "Finish a beginner course", dueOn: shiftDay(today, 30) },
      { title: "Build one tiny project", dueOn: shiftDay(today, 90) },
    ]);
  }
  const habit = await createHabit(userId, "Walk", "daily");
  if (habit.ok) {
    await toggleHabit(userId, habit.id, shiftDay(today, -2), true);
    await toggleHabit(userId, habit.id, shiftDay(today, -1), true);
    await docSql`update habits set source = 'sample' where id = ${habit.id} and user_id = ${userId}`;
  }
  const trip = await createTrip(userId, {
    title: "Long weekend",
    destination: "A city you actually want to see",
    startsOn: shiftDay(today, 21),
    endsOn: shiftDay(today, 24),
    budget: currency === "INR" ? "25000" : currency === "JPY" ? "80000" : "700",
    currency,
    notes: "Sample trip. Nothing is booked.",
    source: "sample",
  });
  if (trip.ok) {
    await createTripItem(userId, { tripId: trip.id, kind: "packing", title: "Passport or ID" });
    await createTripItem(userId, { tripId: trip.id, kind: "itinerary", title: "Arrive and walk the neighborhood", detail: "Day 1" });
    await docSql`update trip_items set done = false where trip_id = ${trip.id}`;
  }
  await createAutomation(userId, { name: "Bills, three days out", triggerType: "bill_due", config: { days: 3 }, source: "sample" });
  await createAutomation(userId, { name: "Appointments within a day", triggerType: "event_soon", config: { hours: 24 }, source: "sample" });
  await notify(sql, userId, "Sample week is in your workspace", "These records are marked Sample. Clear them from Settings whenever you want.", "/settings");
  return { ok: true };
}

export async function loadAdmin(userId: string) {
  const sql = await ensureProfile(userId);
  const me = await sql<Row>`select is_admin from profiles where user_id = ${userId}`;
  if (!bool(me[0]?.is_admin)) return { ok: false as const, error: "Admin only." };
  const [users] = await sql<{ n: number }>`select count(*)::int as n from "user"`;
  const [fresh] = await sql<{ n: number }>`select count(*)::int as n from "user" where "createdAt" > now() - interval '7 days'`;
  const [active] = await sql<{ n: number }>`select count(*)::int as n from "session" where "expiresAt" > now()`;
  const [onboarded] = await sql<{ n: number }>`select count(*)::int as n from profiles where onboarded = true`;
  const byPlan = await sql<Row>`select plan_id, count(*)::int as n from profiles group by plan_id`;
  const [ai] = await sql<{ n: number }>`select coalesce(sum(count), 0)::int as n from ai_usage where day > current_date - 7`;
  const [errors] = await sql<{ n: number }>`select count(*)::int as n from automation_runs where status = 'error' and ran_at > now() - interval '7 days'`;
  const support = await sql<Row>`select id, email, subject, body, status, created_at from support_requests order by id desc limit 40`;
  const plans = await sql<Row>`select * from plans order by ai_daily`;
  const [telTotals] = await sql<Row>`
    select
      count(*)::int as requests,
      coalesce(sum(input_tokens), 0)::bigint as input_tokens,
      coalesce(sum(output_tokens), 0)::bigint as output_tokens,
      coalesce(sum(audio_seconds), 0)::float as audio_seconds,
      coalesce(sum(chars_generated), 0)::bigint as chars_generated,
      coalesce(sum(doc_pages), 0)::int as doc_pages,
      coalesce(sum(estimated_cost_micros), 0)::bigint as cost_micros,
      coalesce(sum(case when status = 'error' then 1 else 0 end), 0)::int as errors
    from ai_telemetry
    where created_at > now() - interval '30 days'
  `;
  const [telDaily] = await sql<Row>`
    select coalesce(sum(estimated_cost_micros), 0)::bigint as cost_micros, count(*)::int as requests
    from ai_telemetry where created_at >= current_date
  `;
  const byModel = await sql<Row>`
    select model_id, feature, count(*)::int as requests,
           coalesce(sum(input_tokens), 0)::bigint as input_tokens,
           coalesce(sum(output_tokens), 0)::bigint as output_tokens,
           coalesce(sum(estimated_cost_micros), 0)::bigint as cost_micros,
           coalesce(sum(case when status = 'error' then 1 else 0 end), 0)::int as errors
    from ai_telemetry
    where created_at > now() - interval '30 days'
    group by model_id, feature
    order by requests desc
    limit 20
  `;
  const cfg = getAiConfig();
  return {
    ok: true as const,
    database: dbSource,
    aiAvailable: Boolean(process.env.SARVAM_API_KEY?.trim()),
    voiceAgentsAvailable: hasVoiceAgentsKey(),
    users: users?.n ?? 0,
    newUsers: fresh?.n ?? 0,
    activeSessions: active?.n ?? 0,
    onboarded: onboarded?.n ?? 0,
    byPlan: byPlan.map((r) => ({ planId: str(r.plan_id), n: num(r.n) })),
    aiCalls: ai?.n ?? 0,
    automationErrors: errors?.n ?? 0,
    aiDashboard: {
      requests30d: num(telTotals?.requests),
      inputTokens30d: num(telTotals?.input_tokens),
      outputTokens30d: num(telTotals?.output_tokens),
      audioSeconds30d: Number(telTotals?.audio_seconds ?? 0),
      charsGenerated30d: num(telTotals?.chars_generated),
      docPages30d: num(telTotals?.doc_pages),
      estimatedCostInr30d: num(telTotals?.cost_micros) / 1_000_000,
      errors30d: num(telTotals?.errors),
      requestsToday: num(telDaily?.requests),
      estimatedCostInrToday: num(telDaily?.cost_micros) / 1_000_000,
      dailyBudgetInr: cfg.dailyBudgetMicros / 1_000_000,
      monthlyBudgetInr: cfg.monthlyBudgetMicros / 1_000_000,
      models: cfg.models,
      byModel: byModel.map((r) => ({
        modelId: str(r.model_id),
        feature: str(r.feature),
        requests: num(r.requests),
        inputTokens: num(r.input_tokens),
        outputTokens: num(r.output_tokens),
        costInr: num(r.cost_micros) / 1_000_000,
        errors: num(r.errors),
      })),
    },
    support: support.map((s) => ({
      id: num(s.id),
      email: str(s.email),
      subject: str(s.subject),
      body: str(s.body),
      status: str(s.status),
      createdAt: iso(s.created_at) ?? "",
    })),
    plans: plans.map(mapPlan),
  };
}

export async function updatePlanLimits(
  userId: string,
  input: { id: string; aiDaily: number; memoryLimit: number; automationLimit: number; docLimit: number; taskLimit: number },
): Promise<Result> {
  const sql = await ensureProfile(userId);
  const me = await sql<Row>`select is_admin from profiles where user_id = ${userId}`;
  if (!bool(me[0]?.is_admin)) return fail("Admin only.");
  const clamp = (n: number) => Math.max(0, Math.min(100000, Math.round(n)));
  await sql`
    update plans set
      ai_daily = ${clamp(input.aiDaily)},
      memory_limit = ${clamp(input.memoryLimit)},
      automation_limit = ${clamp(input.automationLimit)},
      doc_limit = ${clamp(input.docLimit)},
      task_limit = ${clamp(input.taskLimit)}
    where id = ${input.id}
  `;
  await audit(sql, userId, "plan_limits", input.id);
  return { ok: true };
}

export async function setSupportStatus(userId: string, id: number, status: string): Promise<Result> {
  const sql = await ensureProfile(userId);
  const me = await sql<Row>`select is_admin from profiles where user_id = ${userId}`;
  if (!bool(me[0]?.is_admin)) return fail("Admin only.");
  const next = status === "closed" ? "closed" : "open";
  await sql`update support_requests set status = ${next} where id = ${id}`;
  return { ok: true };
}

export async function listPlansPublic() {
  const sql = await sqlOf();
  const rows = await sql<Row>`select * from plans order by ai_daily`;
  return rows.map(mapPlan);
}

export async function profileForAi(userId: string) {
  const sql = await ensureProfile(userId);
  const lim = await limits(sql, userId);
  return {
    name: str(lim?.preferred_name),
    timezone: str(lim?.timezone) || "UTC",
    currency: str(lim?.currency) || "USD",
    locale: str(lim?.locale) || "en",
    focus: str(lim?.focus_areas),
  };
}

function mapEmailDraft(r: Row): EmailDraft {
  return {
    id: num(r.id),
    recipientName: str(r.recipient_name),
    recipientEmail: str(r.recipient_email),
    subject: str(r.subject),
    body: str(r.body),
    tone: str(r.tone) || "professional",
    provider: str(r.provider) || "gmail",
    status: str(r.status) || "draft",
    sendStatus: (str(r.send_status) || (str(r.status) === "sent" ? "user_confirmed_sent" : "drafted")) as EmailDraft["sendStatus"],
    openedAt: iso(r.opened_at),
    templateName: str(r.template_name),
    source: str(r.source) || "ai",
    sentAt: iso(r.sent_at),
    createdAt: iso(r.created_at) ?? "",
    updatedAt: iso(r.updated_at) ?? "",
  };
}

export async function createEmailDraft(
  userId: string,
  input: {
    recipientName?: string;
    recipientEmail?: string;
    subject: string;
    body: string;
    tone?: string;
    provider?: string;
    source?: string;
  },
): Promise<Result<{ id: number; draft: EmailDraft }>> {
  const sql = await ensureProfile(userId);
  const subject = clip(input.subject, 200);
  const body = clip(input.body, 8000);
  if (!subject && !body) return fail("Email subject or body is required.");
  const provider = input.provider === "outlook" || input.provider === "mailto" ? input.provider : "gmail";
  const rows = await sql<Row>`
    insert into email_drafts (user_id, recipient_name, recipient_email, subject, body, tone, provider, status, source)
    values (
      ${userId},
      ${clip(input.recipientName ?? "", 120)},
      ${clip(input.recipientEmail ?? "", 180)},
      ${subject || "(No subject)"},
      ${body},
      ${clip(input.tone ?? "professional", 40)},
      ${provider},
      'draft',
      ${clip(input.source ?? "ai", 20)}
    )
    returning *
  `;
  const draft = mapEmailDraft(rows[0]);
  await audit(sql, userId, "email_draft_created", `${draft.id}`);
  return { ok: true, id: draft.id, draft };
}

export async function updateEmailDraft(
  userId: string,
  input: {
    id: number;
    recipientName?: string;
    recipientEmail?: string;
    subject: string;
    body: string;
    provider?: string;
  },
): Promise<Result<{ draft: EmailDraft }>> {
  const sql = await ensureProfile(userId);
  const provider = input.provider === "outlook" || input.provider === "mailto" ? input.provider : "gmail";
  const rows = await sql<Row>`
    update email_drafts set
      recipient_name = ${clip(input.recipientName ?? "", 120)},
      recipient_email = ${clip(input.recipientEmail ?? "", 180)},
      subject = ${clip(input.subject, 200)},
      body = ${clip(input.body, 8000)},
      provider = ${provider},
      updated_at = now()
    where id = ${input.id} and user_id = ${userId}
    returning *
  `;
  if (!rows[0]) return fail("Email draft not found.");
  return { ok: true, draft: mapEmailDraft(rows[0]) };
}

export async function markEmailDraftSent(userId: string, id: number): Promise<Result> {
  const sql = await ensureProfile(userId);
  const rows = await sql<Row>`
    update email_drafts set status = 'sent', send_status = 'user_confirmed_sent', sent_at = now(), updated_at = now()
    where id = ${id} and user_id = ${userId}
    returning id
  `;
  if (!rows[0]) return fail("Email draft not found.");
  await audit(sql, userId, "email_draft_sent", `${id}`);
  return { ok: true };
}

export async function deleteEmailDraft(userId: string, id: number): Promise<Result> {
  const sql = await ensureProfile(userId);
  await sql`delete from email_drafts where id = ${id} and user_id = ${userId}`;
  return { ok: true };
}

export async function saveCalendarConnection(
  userId: string,
  input: { provider: "google" | "outlook"; label?: string; feedUrl: string },
): Promise<Result> {
  const sql = await ensureProfile(userId);
  const provider = input.provider === "outlook" ? "outlook" : "google";
  const normalized = normalizeFeedUrl(input.feedUrl);
  if (!isValidFeedUrl(normalized)) {
    return fail("Enter a valid public https:// or webcal:// calendar feed (.ics) URL.");
  }
  const label = clip(input.label ?? "", 80) || (provider === "google" ? "Google Calendar" : "Outlook Calendar");
  await sql`
    insert into calendar_connections (user_id, provider, label, feed_url, enabled, last_error)
    values (${userId}, ${provider}, ${label}, ${normalized}, true, '')
    on conflict (user_id, provider) do update set
      label = excluded.label,
      feed_url = excluded.feed_url,
      enabled = true,
      last_error = ''
  `;
  await audit(sql, userId, "calendar_connected", provider);
  return { ok: true };
}

export async function deleteCalendarConnection(userId: string, provider: "google" | "outlook"): Promise<Result> {
  const sql = await ensureProfile(userId);
  const p = provider === "outlook" ? "outlook" : "google";
  await sql`delete from calendar_connections where user_id = ${userId} and provider = ${p}`;
  return { ok: true };
}

export async function importIcsEvents(
  userId: string,
  provider: "google" | "outlook",
  icsText: string,
): Promise<Result<{ imported: number; updated: number }>> {
  const sql = await ensureProfile(userId);
  const p = provider === "outlook" ? "outlook" : "google";
  const parsed = parseIcs(icsText);
  if (!parsed.length) return fail("No calendar events found in that .ics data.");
  let imported = 0;
  let updated = 0;
  for (const ev of parsed) {
    const extUid = `${p}:${ev.uid}`;
    const existing = await sql<Row>`
      select id from events where user_id = ${userId} and external_uid = ${extUid} limit 1
    `;
    if (existing[0]) {
      await sql`
        update events set
          title = ${ev.title},
          location = ${ev.location},
          notes = ${ev.notes},
          starts_at = ${ev.startsAt},
          ends_at = ${ev.endsAt},
          all_day = ${ev.allDay},
          recurrence = ${ev.recurrence},
          source = ${p}
        where id = ${num(existing[0].id)} and user_id = ${userId}
      `;
      updated += 1;
    } else {
      await sql`
        insert into events (user_id, title, location, notes, starts_at, ends_at, all_day, recurrence, visibility, source, external_uid)
        values (${userId}, ${ev.title}, ${ev.location}, ${ev.notes}, ${ev.startsAt}, ${ev.endsAt}, ${ev.allDay}, ${ev.recurrence}, 'private', ${p}, ${extUid})
      `;
      imported += 1;
    }
  }
  const [total] = await sql<{ n: number }>`select count(*)::int as n from events where user_id = ${userId} and source = ${p}`;
  await sql`
    insert into calendar_connections (user_id, provider, label, feed_url, enabled, last_synced_at, last_error, event_count)
    values (${userId}, ${p}, ${p === "google" ? "Google Calendar" : "Outlook Calendar"}, '', true, now(), '', ${total?.n ?? imported})
    on conflict (user_id, provider) do update set
      last_synced_at = now(),
      last_error = '',
      event_count = ${total?.n ?? imported}
  `;
  return { ok: true, imported, updated };
}

export async function syncCalendarConnection(
  userId: string,
  provider: "google" | "outlook",
): Promise<Result<{ imported: number; updated: number }>> {
  const sql = await ensureProfile(userId);
  const p = provider === "outlook" ? "outlook" : "google";
  const rows = await sql<Row>`
    select * from calendar_connections where user_id = ${userId} and provider = ${p} limit 1
  `;
  const feedUrl = str(rows[0]?.feed_url);
  if (!feedUrl) return fail("Add a calendar .ics feed URL first, or import an .ics file.");
  if (!isValidFeedUrl(feedUrl)) return fail("The saved feed URL is not a valid public HTTPS URL.");
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12_000);
    const res = await fetch(feedUrl, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) {
      const msg = `Feed returned HTTP ${res.status}. Make sure you pasted the secret iCal (.ics) address.`;
      await sql`update calendar_connections set last_error = ${msg} where user_id = ${userId} and provider = ${p}`;
      return fail(msg);
    }
    const text = await res.text();
    return await importIcsEvents(userId, p, text);
  } catch (err) {
    const msg = err instanceof Error && err.name === "AbortError"
      ? "Calendar feed timed out."
      : "Could not reach that calendar feed URL.";
    await sql`update calendar_connections set last_error = ${msg} where user_id = ${userId} and provider = ${p}`;
    return fail(msg);
  }
}

export async function exportIcsCalendar(userId: string): Promise<{ ics: string; count: number }> {
  const sql = await ensureProfile(userId);
  const rows = await sql<Row>`
    select id, title, location, notes, starts_at, ends_at, recurrence
    from events where user_id = ${userId} order by starts_at
  `;
  const list = rows.map((r) => ({
    id: num(r.id),
    title: str(r.title),
    location: str(r.location),
    notes: str(r.notes),
    startsAt: iso(r.starts_at) ?? new Date().toISOString(),
    endsAt: iso(r.ends_at) ?? new Date().toISOString(),
    recurrence: str(r.recurrence),
  }));
  return { ics: buildIcsExport(list), count: list.length };
}

function mapContact(r: Row): Contact {
  return {
    id: num(r.id),
    name: str(r.name),
    firstName: str(r.first_name),
    lastName: str(r.last_name),
    organization: str(r.organization),
    phone: str(r.phone),
    email: str(r.email),
    role: str(r.role),
    relationship: str(r.relationship),
    category: str(r.category) || "General",
    favorite: bool(r.favorite),
    preferredTone: str(r.preferred_tone) || "professional",
    signature: str(r.signature),
    notes: str(r.notes),
    source: str(r.source) || "user",
    createdAt: iso(r.created_at) ?? "",
    updatedAt: iso(r.updated_at) ?? "",
  };
}

export async function listContacts(userId: string): Promise<Contact[]> {
  const sql = await ensureProfile(userId);
  const rows = await sql<Row>`select * from contacts where user_id = ${userId} order by name asc, id desc limit 200`;
  return rows.map(mapContact);
}

export async function searchContacts(userId: string, query: string): Promise<Contact[]> {
  const sql = await ensureProfile(userId);
  const q = query.trim();
  if (!q) return listContacts(userId);
  const like = `%${q.replace(/[%_\\]/g, "")}%`;
  const rows = await sql<Row>`
    select * from contacts
    where user_id = ${userId}
      and (name ilike ${like} or email ilike ${like} or role ilike ${like} or relationship ilike ${like} or notes ilike ${like})
    order by name asc limit 20
  `;
  return rows.map(mapContact);
}

export async function createContact(
  userId: string,
  input: {
    name: string;
    email?: string;
    role?: string;
    relationship?: string;
    preferredTone?: string;
    signature?: string;
    notes?: string;
    source?: string;
  },
): Promise<Result<{ id: number; contact: Contact }>> {
  const sql = await ensureProfile(userId);
  const name = clip(input.name, 120);
  if (!name) return fail("Contact name is required.");
  const rows = await sql<Row>`
    insert into contacts (user_id, name, email, role, relationship, preferred_tone, signature, notes, source)
    values (
      ${userId},
      ${name},
      ${clip(input.email ?? "", 180)},
      ${clip(input.role ?? "", 120)},
      ${clip(input.relationship ?? "", 120)},
      ${clip(input.preferredTone ?? "professional", 40)},
      ${clip(input.signature ?? "", 500)},
      ${clip(input.notes ?? "", 1000)},
      ${clip(input.source ?? "user", 20)}
    )
    returning *
  `;
  const contact = mapContact(rows[0]);
  await audit(sql, userId, "contact_created", `${contact.id}`);
  return { ok: true, id: contact.id, contact };
}

export async function updateContact(
  userId: string,
  input: {
    id: number;
    name: string;
    email?: string;
    role?: string;
    relationship?: string;
    preferredTone?: string;
    signature?: string;
    notes?: string;
  },
): Promise<Result<{ contact: Contact }>> {
  const sql = await ensureProfile(userId);
  const name = clip(input.name, 120);
  if (!name) return fail("Contact name is required.");
  const rows = await sql<Row>`
    update contacts set
      name = ${name},
      email = ${clip(input.email ?? "", 180)},
      role = ${clip(input.role ?? "", 120)},
      relationship = ${clip(input.relationship ?? "", 120)},
      preferred_tone = ${clip(input.preferredTone ?? "professional", 40)},
      signature = ${clip(input.signature ?? "", 500)},
      notes = ${clip(input.notes ?? "", 1000)},
      updated_at = now()
    where id = ${input.id} and user_id = ${userId}
    returning *
  `;
  if (!rows[0]) return fail("Contact not found.");
  return { ok: true, contact: mapContact(rows[0]) };
}

export async function deleteContact(userId: string, id: number): Promise<Result> {
  const sql = await ensureProfile(userId);
  await sql`delete from contacts where id = ${id} and user_id = ${userId}`;
  return { ok: true };
}

export async function lookupTasksForAi(userId: string, query: string, includeDone = false) {
  const sql = await ensureProfile(userId);
  const like = `%${query.trim().replace(/[%_\\]/g, "")}%`;
  const rows = query.trim()
    ? await sql<Row>`
        select id, title, status, priority, due_at, scheduled_start, category from tasks
        where user_id = ${userId} and (${includeDone}::boolean or status <> 'done')
          and (title ilike ${like} or notes ilike ${like} or category ilike ${like})
        order by due_at nulls last limit 25
      `
    : await sql<Row>`
        select id, title, status, priority, due_at, scheduled_start, category from tasks
        where user_id = ${userId} and (${includeDone}::boolean or status <> 'done')
        order by due_at nulls last limit 25
      `;
  return rows.map((r) => ({ id: num(r.id), title: str(r.title), status: str(r.status), priority: str(r.priority), dueAt: iso(r.due_at), scheduledStart: iso(r.scheduled_start), category: str(r.category) }));
}

export async function lookupEventsForAi(userId: string, daysAhead = 14, query = "") {
  const sql = await ensureProfile(userId);
  const clamped = Math.max(1, Math.min(90, Math.round(daysAhead)));
  const start = new Date(Date.now() - 86_400_000).toISOString();
  const end = new Date(Date.now() + clamped * 86_400_000).toISOString();
  const like = `%${query.trim().replace(/[%_\\]/g, "")}%`;
  const rows = query.trim()
    ? await sql<Row>`
        select id, title, location, starts_at, ends_at, source from events
        where user_id = ${userId} and starts_at >= ${start} and starts_at <= ${end}
          and (title ilike ${like} or location ilike ${like} or notes ilike ${like})
        order by starts_at asc limit 30
      `
    : await sql<Row>`
        select id, title, location, starts_at, ends_at, source from events
        where user_id = ${userId} and starts_at >= ${start} and starts_at <= ${end}
        order by starts_at asc limit 30
      `;
  return rows.map((r) => ({ id: num(r.id), title: str(r.title), location: str(r.location), startsAt: iso(r.starts_at), endsAt: iso(r.ends_at), source: str(r.source) }));
}

export async function lookupMemoriesForAi(userId: string, query: string) {
  const sql = await ensureProfile(userId);
  const like = `%${query.trim().replace(/[%_\\]/g, "")}%`;
  const rows = query.trim()
    ? await sql<Row>`
        select id, title, folder, left(body, 600) as body, tags from memories
        where user_id = ${userId} and (title ilike ${like} or body ilike ${like} or tags ilike ${like})
        order by updated_at desc limit 10
      `
    : await sql<Row>`
        select id, title, folder, left(body, 400) as body, tags from memories
        where user_id = ${userId} order by pinned desc, updated_at desc limit 10
      `;
  return rows.map((r) => ({ id: num(r.id), title: str(r.title), folder: str(r.folder), body: str(r.body), tags: str(r.tags) }));
}

export async function lookupDocumentsForAi(userId: string, query: string) {
  const sql = await ensureProfile(userId);
  const like = `%${query.trim().replace(/[%_\\]/g, "")}%`;
  const rows = query.trim()
    ? await sql<Row>`
        select id, filename, category, expires_on, left(summary, 400) as summary, left(text_content, 600) as snippet from documents
        where user_id = ${userId} and (filename ilike ${like} or text_content ilike ${like} or summary ilike ${like} or category ilike ${like})
        order by created_at desc limit 10
      `
    : await sql<Row>`
        select id, filename, category, expires_on, left(summary, 400) as summary from documents
        where user_id = ${userId} order by created_at desc limit 10
      `;
  return rows.map((r) => ({ id: num(r.id), filename: str(r.filename), category: str(r.category), expiresOn: day(r.expires_on), summary: str(r.summary), snippet: str(r.snippet) }));
}

export async function lookupMoneyForAi(userId: string) {
  const sql = await ensureProfile(userId);
  const txns = await sql<Row>`
    select id, kind, amount_minor, currency, category, note, occurred_on from transactions
    where user_id = ${userId} order by occurred_on desc, id desc limit 20
  `;
  const bills = await sql<Row>`
    select id, name, amount_minor, currency, cadence, next_due, active from bills
    where user_id = ${userId} and active = true order by next_due asc limit 15
  `;
  const budgets = await sql<Row>`
    select id, category, amount_minor, currency, month from budgets
    where user_id = ${userId} order by month desc limit 12
  `;
  return {
    transactions: txns.map((r) => ({ id: num(r.id), kind: str(r.kind), amountMinor: num(r.amount_minor), currency: str(r.currency), category: str(r.category), note: str(r.note), occurredOn: day(r.occurred_on) })),
    bills: bills.map((r) => ({ id: num(r.id), name: str(r.name), amountMinor: num(r.amount_minor), currency: str(r.currency), cadence: str(r.cadence), nextDue: day(r.next_due) })),
    budgets: budgets.map((r) => ({ id: num(r.id), category: str(r.category), amountMinor: num(r.amount_minor), currency: str(r.currency), month: str(r.month) })),
  };
}

export async function logAiAudit(
  userId: string,
  action: string,
  riskLevel: "read" | "low" | "consequential",
  outcome: "ok" | "denied" | "error" | "awaiting_confirmation",
  detail: string,
  tokens = 0,
  modelId = "",
  estimatedCostMicros = 0,
) {
  try {
    const sql = await ensureProfile(userId);
    await sql`
      insert into ai_audit_logs (user_id, action, risk_level, outcome, detail, tokens, model_id, estimated_cost_micros)
      values (${userId}, ${clip(action, 80)}, ${riskLevel}, ${outcome}, ${clip(detail, 400)}, ${Math.max(0, Math.round(tokens))}, ${clip(modelId, 64)}, ${Math.max(0, Math.round(estimatedCostMicros))})
    `;
  } catch {
    // Audit write must never crash user operations.
  }
}

export async function createProject(
  userId: string,
  input: { name: string; description?: string; priority?: string; deadline?: string | null; color?: string },
): Promise<Result<{ id: number }>> {
  const sql = await ensureProfile(userId);
  const name = clip(input.name, 120);
  if (!name) return fail("Project name is required.");
  const rows = await sql<{ id: number }>`
    insert into projects (user_id, name, description, status, priority, deadline, progress, color)
    values (
      ${userId},
      ${name},
      ${clip(input.description ?? "", 2000)},
      'active',
      ${PRIORITIES.has(input.priority ?? "") ? input.priority! : "med"},
      ${input.deadline ? input.deadline.slice(0, 10) : null},
      0,
      ${clip(input.color ?? "#245b87", 24)}
    )
    returning id
  `;
  return { ok: true, id: rows[0].id };
}

export async function updateProject(
  userId: string,
  input: { id: number; name: string; description?: string; status?: string; priority?: string; deadline?: string | null; progress?: number; color?: string },
): Promise<Result> {
  const sql = await ensureProfile(userId);
  const name = clip(input.name, 120);
  if (!name) return fail("Project name is required.");
  const status = ["active", "paused", "done", "archived"].includes(input.status ?? "") ? input.status! : "active";
  const progress = Math.max(0, Math.min(100, Math.round(input.progress ?? 0)));
  await sql`
    update projects set
      name = ${name},
      description = ${clip(input.description ?? "", 2000)},
      status = ${status},
      priority = ${PRIORITIES.has(input.priority ?? "") ? input.priority! : "med"},
      deadline = ${input.deadline ? input.deadline.slice(0, 10) : null},
      progress = ${progress},
      color = ${clip(input.color ?? "#245b87", 24)},
      updated_at = now()
    where id = ${input.id} and user_id = ${userId}
  `;
  return { ok: true };
}

export async function deleteProject(userId: string, id: number): Promise<Result> {
  const sql = await ensureProfile(userId);
  await sql`delete from projects where id = ${id} and user_id = ${userId}`;
  return { ok: true };
}

export async function createTripExpense(
  userId: string,
  input: { tripId: number; title: string; category?: string; amount: string; currency: string; spentOn?: string },
): Promise<Result<{ id: number }>> {
  const sql = await ensureProfile(userId);
  const owned = await sql`select id from trips where id = ${input.tripId} and user_id = ${userId}`;
  if (!owned[0]) return fail("Trip not found.");
  const title = clip(input.title, 120);
  if (!title) return fail("Expense title is required.");
  const amountMinor = toMinor(input.amount, input.currency || "USD");
  if (amountMinor === null) return fail("Enter a valid amount.");
  const spentOn = input.spentOn ? input.spentOn.slice(0, 10) : todayKey("UTC");
  const rows = await sql<{ id: number }>`
    insert into trip_expenses (trip_id, user_id, title, category, amount_minor, currency, spent_on)
    values (${input.tripId}, ${userId}, ${title}, ${clip(input.category ?? "General", 60)}, ${amountMinor}, ${input.currency || "USD"}, ${spentOn})
    returning id
  `;
  return { ok: true, id: rows[0].id };
}

export async function deleteTripExpense(userId: string, id: number): Promise<Result> {
  const sql = await ensureProfile(userId);
  await sql`delete from trip_expenses where id = ${id} and user_id = ${userId}`;
  return { ok: true };
}

export async function markEmailDraftOpened(userId: string, id: number): Promise<Result> {
  const sql = await ensureProfile(userId);
  await sql`
    update email_drafts
    set opened_at = now(),
        send_status = case when send_status = 'drafted' then 'opened' else send_status end,
        updated_at = now()
    where id = ${id} and user_id = ${userId}
  `;
  return { ok: true };
}

export async function setMemoryArchive(userId: string, id: number, archived: boolean): Promise<Result> {
  const sql = await ensureProfile(userId);
  await sql`update memories set archived = ${archived}, updated_at = now() where id = ${id} and user_id = ${userId}`;
  return { ok: true };
}

export async function trashMemory(userId: string, id: number): Promise<Result> {
  const sql = await ensureProfile(userId);
  await sql`update memories set deleted_at = now(), updated_at = now() where id = ${id} and user_id = ${userId}`;
  return { ok: true };
}

export async function restoreMemory(userId: string, id: number): Promise<Result> {
  const sql = await ensureProfile(userId);
  await sql`update memories set deleted_at = null, archived = false, updated_at = now() where id = ${id} and user_id = ${userId}`;
  return { ok: true };
}

export async function duplicateTask(userId: string, id: number): Promise<Result<{ id: number }>> {
  const sql = await ensureProfile(userId);
  const rows = await sql<Row>`select * from tasks where id = ${id} and user_id = ${userId}`;
  const t = rows[0];
  if (!t) return fail("Task not found.");
  const created = await sql<{ id: number }>`
    insert into tasks (user_id, title, notes, status, priority, due_at, category, recurrence, visibility, source, project_id, estimated_minutes)
    values (
      ${userId},
      ${clip(`${str(t.title)} (copy)`, 160)},
      ${str(t.notes)},
      'todo',
      ${str(t.priority) || 'med'},
      ${t.due_at ?? null},
      ${str(t.category)},
      ${str(t.recurrence)},
      ${str(t.visibility) || 'private'},
      'user',
      ${t.project_id ?? null},
      ${t.estimated_minutes ?? null}
    )
    returning id
  `;
  return { ok: true, id: created[0].id };
}

export async function bulkCompleteTasks(userId: string, ids: number[]): Promise<Result<{ updated: number }>> {
  const sql = await ensureProfile(userId);
  const clean = ids.filter((id) => Number.isFinite(id) && id > 0).slice(0, 100);
  if (!clean.length) return { ok: true, updated: 0 };
  const now = new Date().toISOString();
  let updated = 0;
  for (const id of clean) {
    const res = await sql<{ id: number }>`
      update tasks set status = 'done', completed_at = ${now}, updated_at = now()
      where id = ${id} and user_id = ${userId} and status <> 'done'
      returning id
    `;
    if (res[0]) updated += 1;
  }
  return { ok: true, updated };
}

export async function saveNotificationPrefs(
  userId: string,
  prefs: NotificationPrefs,
): Promise<Result> {
  const sql = await ensureProfile(userId);
  await sql`
    update profiles set notification_prefs = ${JSON.stringify(prefs)}, updated_at = now()
    where user_id = ${userId}
  `;
  return { ok: true };
}

export async function saveCalendarSyncRun(
  userId: string,
  provider: "google" | "outlook",
  syncMode: "ics_one_way" | "ics_import" | "oauth_two_way",
  status: "ok" | "error",
  importedCount: number,
  updatedCount: number,
  detail: string,
) {
  try {
    const sql = await ensureProfile(userId);
    await sql`
      insert into calendar_sync_runs (user_id, provider, sync_mode, status, imported_count, updated_count, detail)
      values (${userId}, ${provider}, ${syncMode}, ${status}, ${importedCount}, ${updatedCount}, ${clip(detail, 400)})
    `;
  } catch {
    // Non-fatal log
  }
}

export async function saveDocumentOcrText(
  userId: string,
  id: number,
  text: string,
  status: "done" | "error",
): Promise<Result> {
  const sql = await ensureProfile(userId);
  await sql`
    update documents set text_content = ${clip(text, 80000)}, ocr_status = ${status}
    where id = ${id} and user_id = ${userId}
  `;
  return { ok: true };
}

export async function updateTaskExtras(
  userId: string,
  id: number,
  extras: { estimatedMinutes?: number | null; projectId?: number | null; startAt?: string | null },
): Promise<Result> {
  const sql = await ensureProfile(userId);
  await sql`
    update tasks set
      estimated_minutes = ${extras.estimatedMinutes ?? null},
      project_id = ${extras.projectId ?? null},
      start_at = ${extras.startAt ?? null},
      updated_at = now()
    where id = ${id} and user_id = ${userId}
  `;
  return { ok: true };
}

export async function updateTripMeta(
  userId: string,
  id: number,
  meta: { companions?: string; transport?: string; accommodation?: string; bookingRefs?: string },
): Promise<Result> {
  const sql = await ensureProfile(userId);
  await sql`
    update trips set
      companions = ${clip(meta.companions ?? "", 300)},
      transport = ${clip(meta.transport ?? "", 400)},
      accommodation = ${clip(meta.accommodation ?? "", 400)},
      booking_refs = ${clip(meta.bookingRefs ?? "", 400)}
    where id = ${id} and user_id = ${userId}
  `;
  return { ok: true };
}

export async function updateContactExtras(
  userId: string,
  id: number,
  extras: { firstName?: string; lastName?: string; organization?: string; phone?: string; category?: string; favorite?: boolean },
): Promise<Result> {
  const sql = await ensureProfile(userId);
  await sql`
    update contacts set
      first_name = ${clip(extras.firstName ?? "", 80)},
      last_name = ${clip(extras.lastName ?? "", 80)},
      organization = ${clip(extras.organization ?? "", 120)},
      phone = ${clip(extras.phone ?? "", 60)},
      category = ${clip(extras.category ?? "General", 60)},
      favorite = ${Boolean(extras.favorite)},
      updated_at = now()
    where id = ${id} and user_id = ${userId}
  `;
  return { ok: true };
}
