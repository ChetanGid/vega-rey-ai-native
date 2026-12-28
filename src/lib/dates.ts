/* Due-date buckets.
 *
 * The Paper boards group tasks by when they are due rather than by status,
 * which is the right call: a list sorted by status tells you about the system,
 * a list grouped by date tells you about your day. Buckets are computed
 * against local midnight, not UTC — a task due at 23:00 tonight is due today
 * wherever you are. */
export type DueBucket = "Overdue" | "Today" | "Tomorrow" | "This week" | "Later" | "No due date";

export const BUCKET_ORDER: DueBucket[] = [
  "Overdue",
  "Today",
  "Tomorrow",
  "This week",
  "Later",
  "No due date",
];

const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

export function dueBucket(dueAt: string | null | undefined): DueBucket {
  if (!dueAt) return "No due date";
  const due = new Date(dueAt);
  if (Number.isNaN(due.getTime())) return "No due date";

  const today = midnight(new Date());
  const day = Math.round((midnight(due) - today) / 86_400_000);

  if (day < 0) return "Overdue";
  if (day === 0) return "Today";
  if (day === 1) return "Tomorrow";
  if (day <= 7) return "This week";
  return "Later";
}

/** Groups rows into the buckets above, dropping any bucket that stays empty. */
export function groupByDue<T>(rows: T[], dueOf: (row: T) => string | null | undefined) {
  const map = new Map<DueBucket, T[]>();
  for (const row of rows) {
    const b = dueBucket(dueOf(row));
    const list = map.get(b);
    if (list) list.push(row);
    else map.set(b, [row]);
  }
  return BUCKET_ORDER.filter((b) => map.has(b)).map((b) => ({ bucket: b, rows: map.get(b)! }));
}

/* ------------------------------------------------------------------ *
 * Due-date presets, for the assign sheet
 *
 * A wheel picker on a phone costs four taps to say "Friday". These are the
 * four answers people actually give, as chips.
 *
 * Each resolves to 18:00 local on the day, then goes out as UTC ISO. Not
 * midnight: a task "due Friday" that lapses the instant Thursday ends reads as
 * overdue for a whole working day, and the backend's own dueBucket compares
 * against local midnight anyway, so an evening time keeps the bucket right
 * without pretending to a precision nobody typed.
 * ------------------------------------------------------------------ */
const atSix = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 18, 0, 0, 0).toISOString();

export interface DuePreset {
  key: string;
  label: string;
  /** UTC ISO, or null for "no date". */
  value: string | null;
}

export function duePresets(now = new Date()): DuePreset[] {
  const plus = (days: number) => {
    const d = new Date(now);
    d.setDate(d.getDate() + days);
    return d;
  };
  // Friday is only offered while it is still ahead; on a Friday or at the
  // weekend the chip would either mean today or be a week out, and both are
  // already covered by the chips either side of it.
  const toFriday = (5 - now.getDay() + 7) % 7;
  const friday = toFriday >= 1 && toFriday <= 6 ? plus(toFriday) : null;

  return [
    { key: "today", label: "Today", value: atSix(now) },
    { key: "tomorrow", label: "Tomorrow", value: atSix(plus(1)) },
    ...(friday ? [{ key: "friday", label: "Friday", value: atSix(friday) }] : []),
    { key: "week", label: "Next week", value: atSix(plus(7)) },
    { key: "none", label: "No date", value: null },
  ];
}
