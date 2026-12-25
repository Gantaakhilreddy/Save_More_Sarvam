/**
 * Pure helpers for Google Calendar & Outlook integration:
 * - RFC 5545 `.ics` parsing (import from Google Calendar / Outlook feeds or files)
 * - RFC 5545 `.ics` generation (export LifeOS events to Google Calendar / Outlook)
 * - One-click compose deep-links for Google Calendar, Outlook Calendar, Gmail, Outlook Mail, and mailto:
 */

export type ParsedIcsEvent = {
  uid: string;
  title: string;
  location: string;
  notes: string;
  startsAt: string;
  endsAt: string;
  allDay: boolean;
  recurrence: "" | "daily" | "weekly" | "monthly";
};

function unescapeIcs(value: string): string {
  return value
    .replace(/\\n/gi, "\n")
    .replace(/\\,/g, ",")
    .replace(/\\;/g, ";")
    .replace(/\\\\/g, "\\")
    .trim();
}

function escapeIcs(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
}

function parseIcsDate(raw: string, isAllDayParam: boolean): { iso: string; allDay: boolean } | null {
  const val = raw.trim();
  // Date-only: YYYYMMDD
  const dateOnly = val.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (dateOnly || isAllDayParam) {
    const m = dateOnly || val.match(/^(\d{4})(\d{2})(\d{2})/);
    if (!m) return null;
    const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 9, 0, 0));
    return Number.isNaN(d.getTime()) ? null : { iso: d.toISOString(), allDay: true };
  }
  // Date-time: YYYYMMDDTHHMMSSZ or YYYYMMDDTHHMMSS
  const dt = val.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/i);
  if (dt) {
    const sec = Number(dt[6] || "0");
    const ms = Date.UTC(
      Number(dt[1]),
      Number(dt[2]) - 1,
      Number(dt[3]),
      Number(dt[4]),
      Number(dt[5]),
      sec,
    );
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? null : { iso: d.toISOString(), allDay: false };
  }
  const fallback = Date.parse(val);
  if (!Number.isNaN(fallback)) return { iso: new Date(fallback).toISOString(), allDay: false };
  return null;
}

function parseRrule(raw: string): "" | "daily" | "weekly" | "monthly" {
  const upper = raw.toUpperCase();
  if (upper.includes("FREQ=DAILY")) return "daily";
  if (upper.includes("FREQ=WEEKLY")) return "weekly";
  if (upper.includes("FREQ=MONTHLY")) return "monthly";
  return "";
}

export function parseIcs(text: string): ParsedIcsEvent[] {
  // Unfold RFC 5545 folded lines (CRLF/LF followed by space or tab).
  const unfolded = text.replace(/\r?\n[ \t]/g, "");
  const lines = unfolded.split(/\r?\n/);
  const events: ParsedIcsEvent[] = [];

  let current: {
    uid: string;
    title: string;
    location: string;
    notes: string;
    dtStartRaw: string;
    dtStartAllDay: boolean;
    dtEndRaw: string;
    dtEndAllDay: boolean;
    rrule: string;
  } | null = null;

  for (const line of lines) {
    const upper = line.trim().toUpperCase();
    if (upper === "BEGIN:VEVENT") {
      current = {
        uid: "",
        title: "",
        location: "",
        notes: "",
        dtStartRaw: "",
        dtStartAllDay: false,
        dtEndRaw: "",
        dtEndAllDay: false,
        rrule: "",
      };
      continue;
    }
    if (upper === "END:VEVENT" && current) {
      const start = current.dtStartRaw ? parseIcsDate(current.dtStartRaw, current.dtStartAllDay) : null;
      if (start && current.title.trim()) {
        const parsedEnd = current.dtEndRaw ? parseIcsDate(current.dtEndRaw, current.dtEndAllDay) : null;
        let endIso = parsedEnd?.iso;
        if (!endIso || Date.parse(endIso) <= Date.parse(start.iso)) {
          const durationMs = start.allDay ? 86_400_000 : 3_600_000;
          endIso = new Date(Date.parse(start.iso) + durationMs).toISOString();
        }
        const uid = current.uid.trim() || `${current.title.trim().toLowerCase()}|${start.iso.slice(0, 16)}`;
        events.push({
          uid: uid.slice(0, 200),
          title: current.title.trim().slice(0, 200),
          location: current.location.trim().slice(0, 200),
          notes: current.notes.trim().slice(0, 2000),
          startsAt: start.iso,
          endsAt: endIso,
          allDay: start.allDay,
          recurrence: parseRrule(current.rrule),
        });
      }
      current = null;
      continue;
    }
    if (!current) continue;
    const colon = line.indexOf(":");
    if (colon <= 0) continue;
    const propPart = line.slice(0, colon);
    const value = line.slice(colon + 1);
    const [propName, ...params] = propPart.split(";");
    const key = propName.trim().toUpperCase();
    const isDateParam = params.some((p) => p.trim().toUpperCase() === "VALUE=DATE");

    if (key === "UID") current.uid = value.trim();
    else if (key === "SUMMARY") current.title = unescapeIcs(value);
    else if (key === "LOCATION") current.location = unescapeIcs(value);
    else if (key === "DESCRIPTION") current.notes = unescapeIcs(value);
    else if (key === "DTSTART") {
      current.dtStartRaw = value;
      current.dtStartAllDay = isDateParam;
    } else if (key === "DTEND") {
      current.dtEndRaw = value;
      current.dtEndAllDay = isDateParam;
    } else if (key === "RRULE") current.rrule = value;
  }

  return events.slice(0, 250);
}

function toIcsTimestamp(iso: string): string {
  const d = new Date(iso);
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

export function buildIcsExport(
  events: {
    id: number;
    title: string;
    location: string;
    notes: string;
    startsAt: string;
    endsAt: string;
    recurrence: string;
  }[],
): string {
  const now = toIcsTimestamp(new Date().toISOString());
  const out = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//LifeOS//Personal Calendar//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:LifeOS",
  ];
  for (const e of events) {
    out.push("BEGIN:VEVENT");
    out.push(`UID:lifeos-${e.id}@lifeos.local`);
    out.push(`DTSTAMP:${now}`);
    out.push(`DTSTART:${toIcsTimestamp(e.startsAt)}`);
    out.push(`DTEND:${toIcsTimestamp(e.endsAt)}`);
    out.push(`SUMMARY:${escapeIcs(e.title)}`);
    if (e.location) out.push(`LOCATION:${escapeIcs(e.location)}`);
    if (e.notes) out.push(`DESCRIPTION:${escapeIcs(e.notes)}`);
    if (e.recurrence === "daily" || e.recurrence === "weekly" || e.recurrence === "monthly") {
      out.push(`RRULE:FREQ=${e.recurrence.toUpperCase()}`);
    }
    out.push("END:VEVENT");
  }
  out.push("END:VCALENDAR");
  return out.join("\r\n");
}

export function googleCalendarUrl(event: {
  title: string;
  startsAt: string;
  endsAt: string;
  location?: string;
  notes?: string;
}): string {
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: event.title,
    dates: `${toIcsTimestamp(event.startsAt)}/${toIcsTimestamp(event.endsAt)}`,
  });
  if (event.location) params.set("location", event.location);
  if (event.notes) params.set("details", event.notes);
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function outlookCalendarUrl(event: {
  title: string;
  startsAt: string;
  endsAt: string;
  location?: string;
  notes?: string;
}): string {
  const params = new URLSearchParams({
    path: "/calendar/action/compose",
    rru: "addevent",
    subject: event.title,
    startdt: new Date(event.startsAt).toISOString(),
    enddt: new Date(event.endsAt).toISOString(),
  });
  if (event.location) params.set("location", event.location);
  if (event.notes) params.set("body", event.notes);
  return `https://outlook.live.com/calendar/0/deeplink/compose?${params.toString()}`;
}

export function gmailComposeUrl(draft: {
  recipientEmail?: string;
  subject: string;
  body: string;
}): string {
  const params = new URLSearchParams({
    view: "cm",
    fs: "1",
    su: draft.subject,
    body: draft.body,
  });
  if (draft.recipientEmail) params.set("to", draft.recipientEmail);
  return `https://mail.google.com/mail/?${params.toString()}`;
}

export function outlookComposeUrl(draft: {
  recipientEmail?: string;
  subject: string;
  body: string;
}): string {
  const params = new URLSearchParams({
    subject: draft.subject,
    body: draft.body,
  });
  if (draft.recipientEmail) params.set("to", draft.recipientEmail);
  return `https://outlook.live.com/mail/0/deeplink/compose?${params.toString()}`;
}

export function mailtoComposeUrl(draft: {
  recipientEmail?: string;
  subject: string;
  body: string;
}): string {
  const to = encodeURIComponent(draft.recipientEmail ?? "");
  const su = encodeURIComponent(draft.subject);
  const body = encodeURIComponent(draft.body);
  return `mailto:${to}?subject=${su}&body=${body}`;
}

export function normalizeFeedUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (trimmed.toLowerCase().startsWith("webcal://")) {
    return `https://${trimmed.slice("webcal://".length)}`;
  }
  return trimmed;
}

export function isValidFeedUrl(raw: string): boolean {
  const normalized = normalizeFeedUrl(raw);
  try {
    const u = new URL(normalized);
    if (u.protocol !== "https:") return false;
    const host = u.hostname.toLowerCase();
    // Guard against SSRF to loopback / private IP ranges.
    if (
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "::1" ||
      host.startsWith("10.") ||
      host.startsWith("192.168.") ||
      host.startsWith("169.254.") ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}
