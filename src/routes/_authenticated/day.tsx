import { createFileRoute } from "@tanstack/react-router";
import { CalendarClock, ChevronLeft, ChevronRight, GripVertical, Sparkles } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { SectionIntro } from "@/components/life/section-intro";
import { Badge, Button, Sample } from "@/components/life/ui";
import { useI18n } from "@/components/life/i18n-provider";
import { applyProposal, scheduleTask } from "@/lib/lifeos/api";
import { dayKeyOf, formatWhen, hourIn, shiftDay, todayKey, zonedToUtc } from "@/lib/lifeos/logic";
import { autoPlanDay, findFreeSlots } from "@/lib/lifeos/planning";
import { commit, useLife } from "@/lib/lifeos/store";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/day")({ component: DayPage });

function DayPage() {
  const ws = useLife((s) => s.ws);
  const { t } = useI18n();
  const [day, setDay] = useState<string | null>(null);
  const [dragHour, setDragHour] = useState<number | null>(null);
  const [pickedTask, setPickedTask] = useState<number | null>(null);
  const [nowHour, setNowHour] = useState<number | null>(() => (ws ? hourIn(ws.profile.timezone) : null));
  const [planOpen, setPlanOpen] = useState(false);

  const tz = ws?.profile.timezone ?? "UTC";
  const today = todayKey(tz);
  const current = day ?? today;
  const freeSlots = useMemo(() => (ws ? findFreeSlots(ws.events, current, tz) : []), [ws, current, tz]);
  const autoPlan = useMemo(
    () => (ws ? autoPlanDay({ tasks: ws.tasks, events: ws.events, day: current, tz }) : { proposals: [], unplaced: [] }),
    [ws, current, tz],
  );

  if (!ws) return null;
  const hours = Array.from({ length: 16 }, (_, i) => i + 7);
  const events = ws.events.filter((e) => dayKeyOf(e.startsAt, tz) === current);
  const scheduled = ws.tasks.filter((t) => t.scheduledStart && dayKeyOf(t.scheduledStart, tz) === current);
  const loose = ws.tasks.filter((t) => t.mine && t.status !== "done" && !t.scheduledStart);
  const dateLabel = formatWhen(`${current}T12:00:00Z`, "UTC", ws.profile.locale, {
    weekday: "long",
    month: "long",
    day: "numeric",
  });

  function placeTask(taskId: number, hour: number) {
    const start = zonedToUtc(current, `${String(hour).padStart(2, "0")}:00`, tz);
    const end = zonedToUtc(current, `${String(Math.min(hour + 1, 23)).padStart(2, "0")}:00`, tz);
    setPickedTask(null);
    void commit(() => scheduleTask({ data: { id: taskId, start, end } }), `Scheduled for ${String(hour).padStart(2, "0")}:00`);
  }

  return (
    <div>
      <SectionIntro
        icon={CalendarClock}
        badge="Daily Timeline"
        title={t("day.title")}
        description="See your day hour by hour alongside your synced calendar events. Drag or tap tasks into open time slots, or auto-plan your highest-priority work."
        tone="sun"
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Button intent="sun" onClick={() => setPlanOpen((v) => !v)}>
              <Sparkles className="size-4" />
              {t("day.autoPlan")}
            </Button>
            <Button size="icon" intent="quiet" aria-label="Previous day" onClick={() => setDay(shiftDay(current, -1))}>
              <ChevronLeft className="size-4" />
            </Button>
            <Button intent="quiet" onClick={() => setDay(today)}>{t("common.today")}</Button>
            <Button size="icon" intent="quiet" aria-label="Next day" onClick={() => setDay(shiftDay(current, 1))}>
              <ChevronRight className="size-4" />
            </Button>
          </div>
        }
      />

      <div className="mb-5 flex flex-wrap items-center gap-3">
        <h2 className="font-display text-2xl">{dateLabel}</h2>
        {current === today ? <Badge tone="accent">Today</Badge> : null}
        <span className="num text-xs text-muted">{events.length} event(s) · {scheduled.length} time-blocked · {freeSlots.length} open window(s)</span>
      </div>

      {planOpen ? (
        <section className="mb-5 rounded-2xl border border-accent/25 bg-card p-4 shadow-card">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-lg">Suggested schedule ({current})</h3>
              <p className="text-xs text-muted">
                Free windows: {freeSlots.length ? freeSlots.map((s) => s.label).join(", ") : "None"}
              </p>
            </div>
            {autoPlan.proposals.length ? (
              <Button
                size="sm"
                intent="primary"
                onClick={() => void applyProposal({ data: { blocks: autoPlan.proposals.map(({ title, start, end }) => ({ title, start, end })) } }).then(async (res) => {
                  if (!res.ok) toast.error(res.error);
                  else {
                    toast.success("Schedule applied to your calendar");
                    setPlanOpen(false);
                    await useLife.getState().refresh();
                  }
                })}
              >
                Apply {autoPlan.proposals.length} block(s)
              </Button>
            ) : null}
          </div>
          {autoPlan.proposals.length === 0 ? (
            <p className="mt-3 text-sm text-muted">No unscheduled open tasks fit into today's free windows.</p>
          ) : (
            <ul className="mt-3 space-y-2 text-sm">
              {autoPlan.proposals.map((p) => (
                <li key={`${p.taskId}-${p.start}`} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-paper px-3 py-2">
                  <span className="font-medium">{p.title}</span>
                  <span className="num text-xs text-muted">
                    {formatWhen(p.start, tz, ws.profile.locale, { hour: "numeric", minute: "2-digit" })} – {formatWhen(p.end, tz, ws.profile.locale, { hour: "numeric", minute: "2-digit" })} · {p.reason}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}

      <div className="grid min-w-0 gap-5 lg:grid-cols-[17rem_minmax(0,1fr)]">
        <aside className="h-fit rounded-2xl bg-card p-4 shadow-card lg:sticky lg:top-20">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="font-display text-lg">Unscheduled</h3>
            <Badge>{loose.length}</Badge>
          </div>
          {pickedTask ? (
            <p className="mb-3 rounded-xl bg-accent-soft px-3 py-2 text-xs text-accent">
              Now click any hour slot on the right to schedule this task.
            </p>
          ) : null}
          {loose.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted">Everything open is scheduled.</p>
          ) : (
            <div className="space-y-2">
              {loose.map((t) => {
                const selected = pickedTask === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData("text/task", String(t.id));
                      setPickedTask(t.id);
                    }}
                    onDragEnd={() => setDragHour(null)}
                    onClick={() => setPickedTask(selected ? null : t.id)}
                    className={cn(
                      "card-interactive flex w-full cursor-grab items-center gap-2 rounded-xl border px-3 py-2.5 text-start text-sm active:cursor-grabbing",
                      selected ? "border-accent bg-accent-soft/60 text-accent" : "border-line bg-paper/70",
                    )}
                  >
                    <GripVertical className="size-4 shrink-0 text-muted" />
                    <span className="truncate font-medium">{t.title}</span>
                  </button>
                );
              })}
            </div>
          )}
        </aside>

        <div className="overflow-hidden rounded-2xl bg-card p-3 shadow-card sm:p-4">
          {hours.map((hour) => {
            const label = `${String(hour).padStart(2, "0")}:00`;
            const here = scheduled.filter((t) => t.scheduledStart && hourOf(t.scheduledStart, tz) === hour);
            const ev = events.filter((e) => hourOf(e.startsAt, tz) === hour);
            const isNow = current === today && nowHour === hour;
            const isOver = dragHour === hour;
            return (
              <div
                key={hour}
                onDragOver={(e) => { e.preventDefault(); setDragHour(hour); }}
                onDragLeave={() => setDragHour((h) => (h === hour ? null : h))}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragHour(null);
                  const id = Number(e.dataTransfer.getData("text/task"));
                  if (id) placeTask(id, hour);
                }}
                onClick={() => { if (pickedTask) placeTask(pickedTask, hour); }}
                className={cn(
                  "relative grid min-h-14 grid-cols-[3.25rem_minmax(0,1fr)] gap-2 rounded-xl border-t border-line/70 px-1.5 py-2.5 transition-colors duration-150 first:border-t-0 sm:grid-cols-[4rem_minmax(0,1fr)] sm:gap-3 sm:px-2",
                  isOver && "bg-accent-soft/70 ring-1 ring-accent",
                  pickedTask && "cursor-pointer hover:bg-accent-soft/35",
                  isNow && "bg-paper/60",
                )}
              >
                <span className={cn("num pt-0.5 text-xs font-medium", isNow ? "text-accent" : "text-muted")}>
                  {label}
                  {isNow ? <span className="mt-1 block h-0.5 w-8 rounded-full bg-accent" /> : null}
                </span>
                <div className="min-w-0 space-y-1.5">
                  {ev.map((e) => (
                    <div
                      key={e.id}
                      className={cn(
                        "flex flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-2 text-sm",
                        e.source === "google"
                          ? "bg-emerald-500/12 text-emerald-900 dark:text-emerald-200"
                          : e.source === "outlook"
                            ? "bg-sky-500/12 text-sky-900 dark:text-sky-200"
                            : "bg-accent-soft text-ink",
                      )}
                    >
                      <span className="flex items-center gap-2 font-medium">
                        <CalendarClock className="size-3.5 opacity-75" />
                        {e.title}
                        <Sample source={e.source} />
                      </span>
                      <span className="num text-xs opacity-75">
                        {formatWhen(e.startsAt, tz, ws.profile.locale, { hour: "numeric", minute: "2-digit" })}
                      </span>
                    </div>
                  ))}
                  {here.map((t) => (
                    <div key={t.id} className="flex items-center justify-between rounded-xl border border-line bg-paper px-3 py-2 text-sm">
                      <span className="font-medium">{t.title}</span>
                      <Badge tone="neutral">Task</Badge>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function hourOf(iso: string, tz: string) {
  return hourIn(tz, new Date(iso));
}
