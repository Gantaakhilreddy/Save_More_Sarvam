/**
 * Deterministic Calendar-Aware Day Planning Engine.
 * Finds free time blocks around existing LifeOS / Google / Outlook events,
 * prioritizes open tasks, adds short break buffers, and proposes schedules.
 */
import { dayKeyOf, hourIn, zonedToUtc } from "./logic.ts";
import type { CalEvent, ScheduleBlock, Task } from "./types";

const PRIORITY_RANK: Record<string, number> = { high: 0, med: 1, low: 2 };

export type FreeSlot = {
  startHour: number;
  endHour: number;
  label: string;
};

export function findFreeSlots(events: CalEvent[], day: string, tz: string, startHour = 8, endHour = 20): FreeSlot[] {
  const occupied = new Set<number>();
  for (const e of events) {
    if (dayKeyOf(e.startsAt, tz) !== day) continue;
    const hs = hourIn(tz, new Date(e.startsAt));
    const heRaw = hourIn(tz, new Date(e.endsAt));
    const he = heRaw <= hs ? hs + 1 : heRaw;
    for (let h = hs; h < he; h += 1) occupied.add(h);
  }
  const slots: FreeSlot[] = [];
  let cursor: number | null = null;
  for (let h = startHour; h < endHour; h += 1) {
    if (!occupied.has(h) && cursor === null) cursor = h;
    if (occupied.has(h) && cursor !== null) {
      slots.push({
        startHour: cursor,
        endHour: h,
        label: `${String(cursor).padStart(2, "0")}:00–${String(h).padStart(2, "0")}:00`,
      });
      cursor = null;
    }
  }
  if (cursor !== null) {
    slots.push({
      startHour: cursor,
      endHour,
      label: `${String(cursor).padStart(2, "0")}:00–${String(endHour).padStart(2, "0")}:00`,
    });
  }
  return slots;
}

export function autoPlanDay(input: {
  tasks: Task[];
  events: CalEvent[];
  day: string;
  tz: string;
  startHour?: number;
  endHour?: number;
}): { proposals: (ScheduleBlock & { taskId: number; reason: string })[]; unplaced: Task[] } {
  const { tasks, events, day, tz, startHour = 9, endHour = 19 } = input;
  const occupied = new Set<number>();
  for (const e of events) {
    if (dayKeyOf(e.startsAt, tz) !== day) continue;
    const hs = hourIn(tz, new Date(e.startsAt));
    const heRaw = hourIn(tz, new Date(e.endsAt));
    const he = heRaw <= hs ? hs + 1 : heRaw;
    for (let h = hs; h < he; h += 1) occupied.add(h);
  }
  for (const t of tasks) {
    if (t.scheduledStart && dayKeyOf(t.scheduledStart, tz) === day) {
      occupied.add(hourIn(tz, new Date(t.scheduledStart)));
    }
  }

  const candidates = tasks
    .filter((t) => t.mine && t.status !== "done" && !t.scheduledStart)
    .sort((a, b) => {
      const pa = PRIORITY_RANK[a.priority] ?? 1;
      const pb = PRIORITY_RANK[b.priority] ?? 1;
      if (pa !== pb) return pa - pb;
      if (a.dueAt && b.dueAt) return a.dueAt.localeCompare(b.dueAt);
      if (a.dueAt) return -1;
      if (b.dueAt) return 1;
      return a.id - b.id;
    });

  const proposals: (ScheduleBlock & { taskId: number; reason: string })[] = [];
  const unplaced: Task[] = [];
  let hour = startHour;

  for (const task of candidates) {
    const durHours = Math.max(1, Math.min(3, Math.ceil((task.estimatedMinutes ?? 60) / 60)));
    let placed = false;
    while (hour + durHours <= endHour) {
      let free = true;
      for (let h = hour; h < hour + durHours; h += 1) {
        if (occupied.has(h)) { free = false; break; }
      }
      if (free) {
        const start = zonedToUtc(day, `${String(hour).padStart(2, "0")}:00`, tz);
        const end = zonedToUtc(day, `${String(hour + durHours).padStart(2, "0")}:00`, tz);
        proposals.push({
          taskId: task.id,
          title: task.title,
          start,
          end,
          reason: `${task.priority.toUpperCase()} priority · ${durHours}h block`,
        });
        for (let h = hour; h < hour + durHours; h += 1) occupied.add(h);
        // Leave a breathing break after deep blocks when possible
        hour += durHours + (durHours >= 2 ? 1 : 0);
        placed = true;
        break;
      }
      hour += 1;
    }
    if (!placed) unplaced.push(task);
  }

  return { proposals, unplaced };
}
