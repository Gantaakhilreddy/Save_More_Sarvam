import { createFileRoute } from "@tanstack/react-router";
import { ConfirmButton } from "@/components/life/confirm-action";
import { CalendarPlus, ChevronLeft, ChevronRight, Download, ExternalLink, RefreshCw, Unlink, Upload } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { SectionIntro } from "@/components/life/section-intro";
import { Badge, Button, Field, Modal, Sample, Select, TextArea, TextInput } from "@/components/life/ui";
import { useI18n } from "@/components/life/i18n-provider";
import {
  createEvent,
  deleteCalendarConnection,
  deleteEvent,
  exportIcsCalendar,
  importIcsEvents,
  saveCalendarConnection,
  syncCalendarConnection,
  updateEvent,
} from "@/lib/lifeos/api";
import { googleCalendarUrl, outlookCalendarUrl } from "@/lib/lifeos/integrations";
import { dayKeyOf, formatWhen, occurrencesInRange, shiftDay, todayKey } from "@/lib/lifeos/logic";
import { commit, useLife } from "@/lib/lifeos/store";
import type { CalEvent } from "@/lib/lifeos/types";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/calendar")({ component: CalendarPage });

function CalendarPage() {
  const ws = useLife((s) => s.ws);
  const { t } = useI18n();
  const refresh = useLife((s) => s.refresh);
  const [cursor, setCursor] = useState<string | null>(null);
  const [view, setView] = useState<"month" | "week" | "day">("month");
  const [open, setOpen] = useState(false);
  const [syncOpen, setSyncOpen] = useState(false);
  const [syncProvider, setSyncProvider] = useState<"google" | "outlook">("google");
  const [feedUrl, setFeedUrl] = useState("");
  const [syncBusy, setSyncBusy] = useState(false);
  const [editing, setEditing] = useState<CalEvent | null>(null);
  const [form, setForm] = useState({ title: "", location: "", notes: "", startsAt: "", endsAt: "", recurrence: "", reminderMinutes: "", visibility: "private" });
  if (!ws) return null;
  const tz = ws.profile.timezone;
  const today = todayKey(tz);
  const anchor = cursor ?? today;
  const range = useMemo(() => rangeFor(view, anchor), [view, anchor]);
  const items = useMemo(
    () =>
      ws.events.flatMap((event) =>
        occurrencesInRange(
          event.startsAt,
          event.endsAt,
          event.recurrence,
          Date.parse(`${range.start}T00:00:00Z`),
          Date.parse(`${shiftDay(range.end, 1)}T00:00:00Z`),
        ).map((occ) => ({ event, ...occ })),
      ),
    [ws.events, range.start, range.end],
  );
  const itemsByDay = useMemo(() => {
    const map = new Map<string, typeof items>();
    for (const item of items) {
      const localKey = dayKeyOf(item.start, tz);
      const list = map.get(localKey);
      if (list) list.push(item);
      else map.set(localKey, [item]);
      const utcKey = item.start.slice(0, 10);
      if (utcKey !== localKey) {
        const uList = map.get(utcKey);
        if (uList) uList.push(item);
        else map.set(utcKey, [item]);
      }
    }
    return map;
  }, [items, tz]);

  const googleConn = ws.calendarConnections.find((c) => c.provider === "google");
  const outlookConn = ws.calendarConnections.find((c) => c.provider === "outlook");
  const monthLabel = formatWhen(`${anchor.slice(0, 7)}-15T12:00:00Z`, "UTC", ws.profile.locale, { month: "long", year: "numeric" });

  function openNew(day?: string) {
    setEditing(null);
    const d = day ?? anchor;
    setForm({ title: "", location: "", notes: "", startsAt: `${d}T09:00`, endsAt: `${d}T10:00`, recurrence: "", reminderMinutes: "", visibility: "private" });
    setOpen(true);
  }

  function openEdit(ev: CalEvent) {
    if (!ev.mine) { toast.message("This belongs to someone in your household."); return; }
    setEditing(ev);
    setForm({
      title: ev.title,
      location: ev.location,
      notes: ev.notes,
      startsAt: toLocal(ev.startsAt),
      endsAt: toLocal(ev.endsAt),
      recurrence: ev.recurrence,
      reminderMinutes: ev.reminderMinutes ? String(ev.reminderMinutes) : "",
      visibility: ev.visibility,
    });
    setOpen(true);
  }

  function openConnect(provider: "google" | "outlook") {
    const existing = ws?.calendarConnections.find((c) => c.provider === provider);
    setSyncProvider(provider);
    setFeedUrl(existing?.feedUrl ?? "");
    setSyncOpen(true);
  }

  async function save() {
    const payload = {
      title: form.title,
      location: form.location,
      notes: form.notes,
      startsAt: new Date(form.startsAt).toISOString(),
      endsAt: new Date(form.endsAt).toISOString(),
      recurrence: form.recurrence,
      reminderMinutes: form.reminderMinutes ? Number(form.reminderMinutes) : null,
      visibility: form.visibility,
    };
    const res = editing
      ? await updateEvent({ data: { ...payload, id: editing.id } })
      : await createEvent({ data: payload });
    if (!res.ok) { toast.error(res.error); return; }
    if (res.conflicts.length) toast.message(`Overlaps ${res.conflicts.join(", ")}`);
    else toast.success(editing ? "Event updated" : "Event added");
    setOpen(false);
    await refresh();
  }

  async function saveAndSync() {
    setSyncBusy(true);
    try {
      const saved = await saveCalendarConnection({ data: { provider: syncProvider, feedUrl } });
      if (!saved.ok) { toast.error(saved.error); return; }
      const synced = await syncCalendarConnection({ data: { provider: syncProvider } });
      if (!synced.ok) toast.error(synced.error);
      else toast.success(`Synced ${synced.imported} new and ${synced.updated} updated event(s)`);
      await refresh();
    } finally {
      setSyncBusy(false);
    }
  }

  async function runSync(provider: "google" | "outlook") {
    setSyncBusy(true);
    try {
      const res = await syncCalendarConnection({ data: { provider } });
      if (!res.ok) toast.error(res.error);
      else {
        toast.success(`Synced ${res.imported} new and ${res.updated} updated event(s)`);
        await refresh();
      }
    } finally {
      setSyncBusy(false);
    }
  }

  async function handleIcsFile(file: File, provider: "google" | "outlook") {
    const text = await file.text();
    setSyncBusy(true);
    try {
      const res = await importIcsEvents({ data: { provider, icsText: text } });
      if (!res.ok) toast.error(res.error);
      else {
        toast.success(`Imported ${res.imported} new and ${res.updated} updated event(s)`);
        await refresh();
        setSyncOpen(false);
      }
    } finally {
      setSyncBusy(false);
    }
  }

  async function handleExport() {
    const { ics, count } = await exportIcsCalendar();
    const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "lifeos-calendar.ics";
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${count} event(s) as .ics`);
  }

  const days = daysBetween(range.start, range.end);
  const currentGoogleUrl = form.title && form.startsAt && form.endsAt
    ? googleCalendarUrl({ title: form.title, startsAt: new Date(form.startsAt).toISOString(), endsAt: new Date(form.endsAt).toISOString(), location: form.location, notes: form.notes })
    : "";
  const currentOutlookUrl = form.title && form.startsAt && form.endsAt
    ? outlookCalendarUrl({ title: form.title, startsAt: new Date(form.startsAt).toISOString(), endsAt: new Date(form.endsAt).toISOString(), location: form.location, notes: form.notes })
    : "";

  return (
    <div>
      <SectionIntro
        icon={CalendarPlus}
        badge="Schedule & Sync"
        title={t("calendar.title")}
        description="View your month, week, and day schedules with conflict warnings and recurring events. Import Google or Outlook ICS feeds and export your events anytime."
        tone="sky"
        action={
          <>
            <Button intent="quiet" onClick={() => void handleExport()}>
              <Download className="size-4" />
              {t("calendar.exportIcs")}
            </Button>
            <Button intent="primary" onClick={() => openNew()}>
              <CalendarPlus className="size-4" />
              {t("calendar.newEvent")}
            </Button>
          </>
        }
      />

      {/* Connected Calendars Strip */}
      <div className="stagger mb-6 grid gap-3 sm:grid-cols-2">
        {([
          { id: "google" as const, name: "Google Calendar", conn: googleConn, dot: "bg-emerald-500", badgeTone: "google" as const },
          { id: "outlook" as const, name: "Outlook Calendar", conn: outlookConn, dot: "bg-sky-500", badgeTone: "outlook" as const },
        ]).map((p) => (
          <div key={p.id} className="card-interactive flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-card p-4 shadow-card">
            <div className="flex items-center gap-3">
              <span className={cn("size-2.5 rounded-full", p.conn ? p.dot : "bg-line")} />
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium">{p.name}</span>
                  <Badge tone={p.conn ? p.badgeTone : "neutral"}>
                    {p.conn ? `${p.conn.eventCount} synced` : "Not linked"}
                  </Badge>
                </div>
                <p className="mt-0.5 text-xs text-muted">
                  {p.conn?.lastError
                    ? p.conn.lastError
                    : p.conn?.lastSyncedAt
                      ? `Last synced ${formatWhen(p.conn.lastSyncedAt, tz, ws.profile.locale, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}`
                      : "Attach an iCal (.ics) feed or import an export file"}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              {p.conn?.feedUrl ? (
                <Button size="sm" intent="ghost" disabled={syncBusy} onClick={() => void runSync(p.id)}>
                  <RefreshCw className={"size-3.5"} />
                  Sync
                </Button>
              ) : null}
              <Button size="sm" intent="quiet" onClick={() => openConnect(p.id)}>
                {p.conn ? "Manage" : "Connect"}
              </Button>
            </div>
          </div>
        ))}
      </div>

      {/* Controls */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:flex-none sm:gap-2">
          <Button size="icon" intent="quiet" aria-label="Previous" onClick={() => setCursor(shiftDay(anchor, view === "month" ? -30 : view === "week" ? -7 : -1))}>
            <ChevronLeft className="size-4" />
          </Button>
          <h2 className="min-w-0 flex-1 truncate text-center font-display text-lg sm:min-w-44 sm:flex-none sm:text-2xl">{monthLabel}</h2>
          <Button size="icon" intent="quiet" aria-label="Next" onClick={() => setCursor(shiftDay(anchor, view === "month" ? 30 : view === "week" ? 7 : 1))}>
            <ChevronRight className="size-4" />
          </Button>
          <Button size="sm" intent="ghost" onClick={() => setCursor(today)}>Today</Button>
        </div>
        <div className="inline-flex rounded-full bg-card p-1 shadow-card">
          {(["day", "week", "month"] as const).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setView(v)}
              className={cn(
                "h-8 rounded-full px-3.5 text-xs font-medium capitalize motion-control duration-200",
                view === v ? "bg-ink text-paper shadow-xs" : "text-muted hover:text-ink",
              )}
            >
              {v}
            </button>
          ))}
        </div>
      </div>

      {view === "month" ? (
        <div className="overflow-x-auto rounded-2xl bg-card p-1.5 shadow-card sm:p-3">
          <div className="grid grid-cols-7 gap-0.5 pb-2 sm:gap-1">
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
              <div key={d} className="px-0.5 text-center text-[10px] font-medium uppercase tracking-wider text-muted sm:px-1.5 sm:text-[11px]">
                <span className="sm:hidden">{d.slice(0, 1)}</span>
                <span className="hidden sm:inline">{d}</span>
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-0.5 sm:gap-1">
            {monthCells(anchor).map((day) => {
              const dayItems = itemsByDay.get(day.key) ?? [];
              const isToday = day.key === today;
              return (
                <div
                  key={day.key}
                  onClick={() => openNew(day.key)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") openNew(day.key); }}
                  className={cn(
                    "min-h-14 min-w-0 cursor-pointer rounded-lg p-1 text-start text-xs motion-control duration-150 hover:bg-paper sm:min-h-24 sm:rounded-xl sm:p-1.5",
                    day.inMonth ? "bg-paper/45" : "opacity-45",
                    isToday && "bg-accent-soft/55 ring-1 ring-accent",
                  )}
                >
                  <span className={cn("num inline-grid size-6 place-items-center rounded-full text-xs", isToday && "bg-accent font-semibold text-accent-fg")}>
                    {Number(day.key.slice(-2))}
                  </span>
                  <div className="mt-1 space-y-1">
                    {dayItems.slice(0, 3).map((i) => (
                      <button
                        key={`${i.event.id}-${i.start}`}
                        type="button"
                        onClick={(e) => { e.stopPropagation(); openEdit(i.event); }}
                        className={cn(
                          "block w-full truncate rounded-md px-1.5 py-0.5 text-start text-[11px] font-medium transition-opacity hover:opacity-80",
                          i.event.source === "google"
                            ? "bg-emerald-500/15 text-emerald-800 dark:text-emerald-200"
                            : i.event.source === "outlook"
                              ? "bg-sky-500/15 text-sky-800 dark:text-sky-200"
                              : "bg-accent-soft text-accent",
                        )}
                      >
                        {i.event.title}
                      </button>
                    ))}
                    {dayItems.length > 3 ? (
                      <span className="block px-1 text-[10px] text-muted">+{dayItems.length - 3} more</span>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="stagger space-y-4">
          {days.map((day) => {
            const list = itemsByDay.get(day) ?? [];
            return (
              <section key={day} className="rounded-2xl bg-card p-4 shadow-card">
                <div className="mb-2 flex items-center justify-between">
                  <h2 className="text-sm font-medium text-muted">
                    {formatWhen(`${day}T12:00:00Z`, "UTC", ws.profile.locale, { weekday: "short", month: "short", day: "numeric" })}
                  </h2>
                  <Button size="sm" intent="ghost" onClick={() => openNew(day)}>+ Add</Button>
                </div>
                {list.length === 0 ? <p className="text-sm text-muted">Clear schedule.</p> : (
                  <div className="space-y-2">
                    {list.map((i) => (
                      <button
                        key={`${i.event.id}-${i.start}`}
                        type="button"
                        className="card-interactive flex w-full flex-wrap items-center justify-between gap-2 rounded-xl bg-paper px-3.5 py-3 text-start text-sm"
                        onClick={() => openEdit(i.event)}
                      >
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="num text-xs font-medium text-muted">
                            {formatWhen(i.start, tz, ws.profile.locale, { hour: "numeric", minute: "2-digit" })}
                          </span>
                          <span className="font-medium">{i.event.title}</span>
                          <Sample source={i.event.source} />
                        </span>
                        {i.event.location ? <span className="text-xs text-muted">{i.event.location}</span> : null}
                      </button>
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      {/* Create / Edit Event Modal */}
      <Modal open={open} onClose={() => setOpen(false)} title={editing ? "Edit event" : "New event"}>
        <div className="space-y-3">
          <Field label="Title" hint="Required"><TextInput required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Design review" /></Field>
          <Field label="Location"><TextInput value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} placeholder="Room, address, or link" /></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Starts"><TextInput type="datetime-local" value={form.startsAt} onChange={(e) => setForm({ ...form, startsAt: e.target.value })} /></Field>
            <Field label="Ends"><TextInput type="datetime-local" value={form.endsAt} onChange={(e) => setForm({ ...form, endsAt: e.target.value })} /></Field>
          </div>
          {form.startsAt && form.endsAt && form.endsAt <= form.startsAt ? (
            <p role="alert" className="text-sm text-danger">The end must be after the start.</p>
          ) : null}
          <Field label="Notes"><TextArea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="min-h-20" /></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Repeats">
              <Select value={form.recurrence} onChange={(e) => setForm({ ...form, recurrence: e.target.value })}>
                <option value="">Once</option><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option>
              </Select>
            </Field>
            <Field label="Remind before (min)"><TextInput value={form.reminderMinutes} onChange={(e) => setForm({ ...form, reminderMinutes: e.target.value })} placeholder="15" /></Field>
          </div>
          {ws.profile.householdId ? (
            <Field label="Visibility">
              <Select value={form.visibility} onChange={(e) => setForm({ ...form, visibility: e.target.value })}>
                <option value="private">Private</option><option value="household">Household</option>
              </Select>
            </Field>
          ) : null}

          {currentGoogleUrl ? (
            <div className="flex flex-wrap gap-2 rounded-2xl border border-line bg-paper/70 p-3">
              <span className="w-full text-xs text-muted">Also push this event to your external calendar:</span>
              <a href={currentGoogleUrl} target="_blank" rel="noopener noreferrer" className="inline-flex h-8 items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 text-xs font-medium text-emerald-800 hover:bg-emerald-500/25 dark:text-emerald-200">
                Google Calendar <ExternalLink className="size-3" />
              </a>
              <a href={currentOutlookUrl} target="_blank" rel="noopener noreferrer" className="inline-flex h-8 items-center gap-1.5 rounded-full bg-sky-500/15 px-3 text-xs font-medium text-sky-800 hover:bg-sky-500/25 dark:text-sky-200">
                Outlook Calendar <ExternalLink className="size-3" />
              </a>
            </div>
          ) : null}

          <div className="flex flex-wrap gap-2 pt-1">
            <Button intent="primary" disabled={!form.title.trim() || !form.startsAt || !form.endsAt || form.endsAt <= form.startsAt} onClick={() => void save()}>Save event</Button>
            {editing ? (
              <ConfirmButton intent="danger" confirmTitle="Delete event?" onConfirm={() => commit(() => deleteEvent({ data: { id: editing.id } }), "Event deleted").then((ok) => { if (ok) setOpen(false); return ok; })}>
                Delete
              </ConfirmButton>
            ) : null}
          </div>
        </div>
      </Modal>

      {/* Google Calendar / Outlook Sync Modal */}
      <Modal
        open={syncOpen}
        onClose={() => setSyncOpen(false)}
        title={syncProvider === "google" ? "Connect Google Calendar" : "Connect Outlook Calendar"}
        description="Sync events via your private iCal (.ics) feed URL or upload an exported .ics file."
      >
        <div className="space-y-4">
          <div className="rounded-2xl bg-paper p-3.5 text-xs leading-relaxed text-muted">
            {syncProvider === "google" ? (
              <>In Google Calendar: <strong>Settings → [Your calendar] → Integrate calendar → Secret address in iCal format</strong>. Copy that URL below.</>
            ) : (
              <>In Outlook on the web: <strong>Settings → Calendar → Shared calendars → Publish a calendar → ICS link</strong>. Copy that URL below.</>
            )}
          </div>
          <Field label="iCal (.ics) feed URL" hint="HTTPS or webcal://">
            <TextInput
              value={feedUrl}
              onChange={(e) => setFeedUrl(e.target.value)}
              placeholder={syncProvider === "google" ? "https://calendar.google.com/calendar/ical/.../basic.ics" : "https://outlook.live.com/owa/calendar/.../calendar.ics"}
            />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button intent="primary" disabled={syncBusy || !feedUrl.trim()} onClick={() => void saveAndSync()}>
              <RefreshCw className={"size-4"} />
              {syncBusy ? "Syncing…" : "Save & Sync now"}
            </Button>
            <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-full bg-card px-4 text-sm font-medium text-ink shadow-card motion-control hover:bg-paper">
              <Upload className="size-4" />
              Import .ics file
              <input
                type="file"
                accept=".ics,text/calendar"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleIcsFile(f, syncProvider);
                  e.target.value = "";
                }}
              />
            </label>
            {ws.calendarConnections.some((c) => c.provider === syncProvider) ? (
              <Button
                intent="ghost"
                className="text-danger hover:bg-danger/10"
                onClick={() => void deleteCalendarConnection({ data: { provider: syncProvider } }).then(async () => {
                  toast.success("Disconnected");
                  setSyncOpen(false);
                  await refresh();
                })}
              >
                <Unlink className="size-4" />
                Disconnect
              </Button>
            ) : null}
          </div>
        </div>
      </Modal>
    </div>
  );
}

function toLocal(iso: string) {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
function rangeFor(view: "month" | "week" | "day", anchor: string) {
  if (view === "day") return { start: anchor, end: anchor };
  if (view === "week") {
    const wd = new Date(`${anchor}T12:00:00Z`).getUTCDay();
    return { start: shiftDay(anchor, -wd), end: shiftDay(anchor, 6 - wd) };
  }
  const first = `${anchor.slice(0, 7)}-01`;
  const next = shiftDay(first, 32).slice(0, 7) + "-01";
  return { start: first, end: shiftDay(next, -1) };
}
function daysBetween(start: string, end: string) {
  const out: string[] = [];
  let c = start;
  for (let i = 0; i < 40 && c <= end; i += 1) { out.push(c); c = shiftDay(c, 1); }
  return out;
}
function monthCells(anchor: string) {
  const first = `${anchor.slice(0, 7)}-01`;
  const wd = new Date(`${first}T12:00:00Z`).getUTCDay();
  const start = shiftDay(first, -wd);
  return Array.from({ length: 42 }, (_, i) => {
    const key = shiftDay(start, i);
    return { key, inMonth: key.slice(0, 7) === anchor.slice(0, 7) };
  });
}
