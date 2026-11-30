export const APP_TIME_ZONE = "Asia/Colombo";

const dateTimeFmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: APP_TIME_ZONE,
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

const dateFmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: APP_TIME_ZONE,
  day: "2-digit",
  month: "short",
  year: "numeric",
});

/** Formats a timestamp for display in Asia/Colombo time. */
export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return `${dateTimeFmt.format(d)}`;
}

/** Formats a calendar date (no timezone shifting for plain dates). */
export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  const iso = /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00Z` : value;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return dateFmt.format(d);
}

/** Today's date in Asia/Colombo as YYYY-MM-DD. */
export function todayInColombo(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: APP_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  return parts;
}

/** Positive = overdue by N days. Negative = N days remaining. */
export function daysFromToday(date: string | null | undefined): number | null {
  if (!date) return null;
  const today = new Date(`${todayInColombo()}T00:00:00Z`).getTime();
  const target = new Date(`${date.slice(0, 10)}T00:00:00Z`).getTime();
  if (Number.isNaN(target)) return null;
  return Math.round((today - target) / 86_400_000);
}

export type DueTone = "none" | "ok" | "soon" | "overdue";

export function dueTone(date: string | null | undefined, closed: boolean): DueTone {
  if (closed || !date) return "none";
  const diff = daysFromToday(date);
  if (diff === null) return "none";
  if (diff > 0) return "overdue";
  if (diff >= -7) return "soon";
  return "ok";
}

