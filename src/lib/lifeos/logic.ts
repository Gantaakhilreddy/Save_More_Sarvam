export const CURRENCIES = ["USD", "EUR", "GBP", "INR", "CAD", "AUD", "JPY", "SGD", "AED"] as const;
export const LOCALES = [
  { id: "en", label: "English" },
  { id: "es", label: "Español" },
  { id: "fr", label: "Français" },
  { id: "de", label: "Deutsch" },
  { id: "pt", label: "Português" },
  { id: "hi", label: "हिन्दी" },
  { id: "ar", label: "العربية" },
  { id: "ja", label: "日本語" },
  { id: "zh", label: "中文" },
] as const;

export const FOCUS_AREAS = ["Work", "Study", "Health", "Money", "Home", "Family", "Travel", "Goals"] as const;

export const WIDGETS = [
  { id: "briefing", label: "Life briefing" },
  { id: "schedule", label: "Today’s schedule" },
  { id: "tasks", label: "Tasks" },
  { id: "reminders", label: "Reminders" },
  { id: "bills", label: "Upcoming bills" },
  { id: "goals", label: "Goals" },
  { id: "documents", label: "Recent documents" },
] as const;

const ZERO_DECIMAL = new Set(["JPY"]);

export function clip(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, max);
}

export function toMinor(amount: string, currency: string): number | null {
  const cleaned = amount.replace(/,/g, "").trim();
  if (!cleaned) return null;
  const n = Number(cleaned);
  if (!Number.isFinite(n) || n < 0 || n > 1_000_000_000) return null;
  return ZERO_DECIMAL.has(currency) ? Math.round(n) : Math.round(n * 100);
}

const numberFormatCache = new Map<string, Intl.NumberFormat>();
const dateFormatCache = new Map<string, Intl.DateTimeFormat>();

function getNumberFormat(locale: string, currency: string): Intl.NumberFormat {
  const key = `${locale}|${currency}`;
  let fmt = numberFormatCache.get(key);
  if (!fmt) {
    fmt = new Intl.NumberFormat(locale || "en", {
      style: "currency",
      currency: currency || "USD",
      maximumFractionDigits: ZERO_DECIMAL.has(currency) ? 0 : 2,
    });
    numberFormatCache.set(key, fmt);
  }
  return fmt;
}

function getDateFormat(locale: string, timeZone: string, opts: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = `${locale}|${timeZone}|${JSON.stringify(opts)}`;
  let fmt = dateFormatCache.get(key);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat(locale || "en", { timeZone: timeZone || "UTC", ...opts });
    dateFormatCache.set(key, fmt);
  }
  return fmt;
}

export function formatMoney(minor: number, currency: string, locale = "en"): string {
  const major = ZERO_DECIMAL.has(currency) ? minor : minor / 100;
  try {
    return getNumberFormat(locale || "en", currency || "USD").format(major);
  } catch {
    return `${major} ${currency}`;
  }
}

export function todayKey(timeZone: string, now = new Date()): string {
  return getDateFormat("en-CA", timeZone || "UTC", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function hourIn(timeZone: string, now = new Date()): number {
  const h = getDateFormat("en-GB", timeZone || "UTC", {
    hour: "numeric",
    hourCycle: "h23",
  }).format(now);
  return Number(h);
}

export function dayKeyOf(iso: string, timeZone: string): string {
  const d = iso.length <= 10 ? new Date(`${iso}T12:00:00Z`) : new Date(iso);
  return todayKey(timeZone, d);
}

export function formatWhen(
  iso: string,
  timeZone: string,
  locale: string,
  opts: Intl.DateTimeFormatOptions,
): string {
  const d = iso.length <= 10 ? new Date(`${iso}T12:00:00Z`) : new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  try {
    return getDateFormat(locale || "en", timeZone || "UTC", opts).format(d);
  } catch {
    return getDateFormat("en", "UTC", opts).format(d);
  }
}

export function greeting(hour: number): string {
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function joinList(items: string[]): string {
  if (items.length === 0) return "";
  if (items.length === 1) return items[0];
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(", ")}, and ${items[items.length - 1]}`;
}

export type BriefingInput = {
  name: string;
  hour: number;
  tasksToday: { title: string; priority: string }[];
  openTasks: number;
  eventsToday: { title: string; time: string }[];
  reminders: { title: string }[];
  billsSoon: { name: string }[];
};

/** Briefing built only from records the caller passes in. */
export function composeBriefing(input: BriefingInput): string {
  const hello = greeting(input.hour);
  const who = input.name ? `, ${input.name}` : "";
  const bits: string[] = [];
  if (input.tasksToday.length > 0) {
    const n = input.tasksToday.length;
    bits.push(`${n} task${n === 1 ? "" : "s"} on today’s list`);
  } else if (input.openTasks === 0) {
    bits.push("nothing waiting on your task list");
  } else {
    bits.push("no tasks due today");
  }
  if (input.eventsToday.length > 0) {
    const n = input.eventsToday.length;
    bits.push(`${n} appointment${n === 1 ? "" : "s"}`);
  }
  if (input.billsSoon.length > 0) {
    const n = input.billsSoon.length;
    bits.push(`${n} bill${n === 1 ? "" : "s"} coming due`);
  }
  if (input.reminders.length > 0) {
    const n = input.reminders.length;
    bits.push(`${n} reminder${n === 1 ? "" : "s"}`);
  }
  const head = bits.length > 0 ? `${joinList(bits)[0].toUpperCase()}${joinList(bits).slice(1)}` : "Your day is open";
  let text = `${hello}${who}. ${head}.`;
  const top = input.tasksToday.find((t) => t.priority === "high") ?? input.tasksToday[0];
  if (top) text += ` Start with “${top.title}”.`;
  else if (input.eventsToday[0]) {
    const ev = input.eventsToday[0];
    text += ` Next up: ${ev.title}${ev.time ? ` at ${ev.time}` : ""}.`;
  } else text += " Add one intention, or ask the assistant to plan the day.";
  return text;
}

export function habitStreak(loggedOn: string[], today: string): number {
  const set = new Set(loggedOn);
  let streak = 0;
  const cursor = new Date(`${today}T12:00:00Z`);
  if (!set.has(today)) cursor.setUTCDate(cursor.getUTCDate() - 1);
  for (let i = 0; i < 400; i += 1) {
    const key = cursor.toISOString().slice(0, 10);
    if (!set.has(key)) break;
    streak += 1;
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  return streak;
}

export function addRecurrence(iso: string, recurrence: string): string | null {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  if (recurrence === "daily") d.setUTCDate(d.getUTCDate() + 1);
  else if (recurrence === "weekly") d.setUTCDate(d.getUTCDate() + 7);
  else if (recurrence === "monthly") d.setUTCMonth(d.getUTCMonth() + 1);
  else return null;
  return d.toISOString();
}

export type Occurrence = { start: string; end: string };

export function occurrencesInRange(
  startsAt: string,
  endsAt: string,
  recurrence: string,
  rangeStartMs: number,
  rangeEndMs: number,
): Occurrence[] {
  const start0 = new Date(startsAt).getTime();
  const end0 = new Date(endsAt).getTime();
  if (!Number.isFinite(start0) || !Number.isFinite(end0)) return [];
  const dur = Math.max(0, end0 - start0);
  const out: Occurrence[] = [];
  let s = start0;
  const step =
    recurrence === "daily" ? 86_400_000 : recurrence === "weekly" ? 7 * 86_400_000 : 0;
  for (let i = 0; i < 48; i += 1) {
    const e = s + dur;
    if (s >= rangeEndMs) break;
    if (e > rangeStartMs && s < rangeEndMs) {
      out.push({ start: new Date(s).toISOString(), end: new Date(e).toISOString() });
    }
    if (!recurrence) break;
    if (recurrence === "monthly") {
      const d = new Date(s);
      d.setUTCMonth(d.getUTCMonth() + 1);
      s = d.getTime();
    } else if (step) s += step;
    else break;
  }
  return out;
}

export function monthKey(timeZone: string, now = new Date()): string {
  const parts = getDateFormat("en-CA", timeZone || "UTC", {
    year: "numeric",
    month: "2-digit",
  }).format(now);
  return parts.slice(0, 7);
}

export function parseJson<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function shiftDay(day: string, days: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function zoneOffsetMs(date: Date, timeZone: string): number {
  const dtf = getDateFormat("en-US", timeZone || "UTC", {
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const map: Record<string, string> = {};
  for (const p of dtf.formatToParts(date)) if (p.type !== "literal") map[p.type] = p.value;
  const hour = map.hour === "24" ? 0 : Number(map.hour);
  const asUtc = Date.UTC(
    Number(map.year),
    Number(map.month) - 1,
    Number(map.day),
    hour,
    Number(map.minute),
    Number(map.second),
  );
  return asUtc - date.getTime();
}

/** Wall-clock time in a timezone → ISO instant. */
export function zonedToUtc(day: string, time: string, timeZone: string): string {
  const [y, m, d] = day.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  const guess = Date.UTC(y, (m ?? 1) - 1, d ?? 1, hh ?? 0, mm ?? 0, 0);
  const offset = zoneOffsetMs(new Date(guess), timeZone || "UTC");
  return new Date(guess - offset).toISOString();
}

export function overlaps(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  const as = new Date(aStart).getTime();
  const ae = new Date(aEnd).getTime();
  const bs = new Date(bStart).getTime();
  const be = new Date(bEnd).getTime();
  return as < be && ae > bs;
}
