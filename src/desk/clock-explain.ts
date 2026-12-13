/**
 * HOW A CLOCK WAS WORKED OUT, day by day: each day's open hours, the spans the
 * clock counted (inside them, from its start to its stop, with the paused
 * spans taken out) and their minutes. Counted on the desk's own calendar,
 * with the server's pure code (`desk-core`), so the sum is the server's.
 *
 * A closed day and a day with no hours count 0, and say so; a clock on the
 * calendar basis counts every minute of every day.
 */
import * as desk from "../desk-core/index.ts";
import type { ClockDay } from "./setup-port.ts";

const MINUTE = 60_000;

export interface ClockCalendarInput {
  zone: string;
  spans: readonly { weekday: unknown; starts: unknown; ends: unknown }[];
  closed: readonly { day: string; name: string }[];
}

export interface ClockRoundInput {
  basis: "business" | "calendar";
  startedAt: number;
  /** When it stopped; null while it runs (counted to `now`). */
  stoppedAt: number | null;
  /** Spans the clock was paused, from and to (null: still paused). */
  paused: readonly (readonly [number, number | null])[];
}

const pad = (n: number): string => String(n).padStart(2, "0");
const hm = (at: number, zone: string): string => {
  const wall = desk.wallAt(at, zone);
  return `${pad(wall.hour)}:${pad(wall.minute)}`;
};

/** `[a, b)` with the paused spans cut out. */
function withoutPauses(a: number, b: number, paused: readonly (readonly [number, number | null])[], now: number): [number, number][] {
  let parts: [number, number][] = [[a, b]];
  for (const [from, toIn] of paused) {
    const to = toIn ?? now;
    parts = parts.flatMap(([x, y]): [number, number][] => {
      if (to <= x || from >= y) return [[x, y]];
      const out: [number, number][] = [];
      if (from > x) out.push([x, from]);
      if (to < y) out.push([to, y]);
      return out;
    });
  }
  return parts.filter(([x, y]) => y > x);
}

export function explainDays(calendarIn: ClockCalendarInput, round: ClockRoundInput, now: number): { days: ClockDay[]; used: number } {
  const zone = desk.knownZone(calendarIn.zone);
  const closedBy = new Map(calendarIn.closed.map((c) => [c.day, c.name]));
  const calendar = desk.workingCalendar({ zone, week: desk.weekFromSpans(calendarIn.spans), closed: calendarIn.closed.map((c) => c.day) });
  const start = desk.onMinute(round.startedAt);
  const stop = desk.onMinute(round.stoppedAt ?? now);
  const days: ClockDay[] = [];
  let used = 0;
  const first = desk.dayNumberAt(start, zone);
  const last = desk.dayNumberAt(Math.max(start, stop - 1), zone);
  // A clock can't run longer than the horizon the server counts on: past that the page stops listing days.
  for (let day = first; day <= last && day - first <= desk.HORIZON_DAYS; day += 1) {
    const text = desk.dayTextOf(day);
    const date = desk.dateOfDayNumber(day);
    const dayStart = desk.instantOfWall({ ...date, hour: 0, minute: 0 }, zone);
    const nextDate = desk.dateOfDayNumber(day + 1);
    const dayEnd = desk.instantOfWall({ ...nextDate, hour: 0, minute: 0 }, zone);
    const open = round.basis === "calendar" ? ([[dayStart, dayEnd]] as const) : calendar.spansOn(day);
    const counted: string[] = [];
    let minutes = 0;
    for (const [a, b] of open) {
      const lo = Math.max(a, start);
      const hi = Math.min(b, stop);
      if (hi <= lo) continue;
      for (const [x, y] of withoutPauses(lo, hi, round.paused, now)) {
        minutes += (y - x) / MINUTE;
        counted.push(`${hm(x, zone)}–${y === dayEnd ? "24:00" : hm(y, zone)}`);
      }
    }
    used += minutes;
    days.push({
      day: text,
      open: round.basis === "calendar" ? ["00:00–24:00"] : calendar.spansOn(day).map(([a, b]) => `${hm(a, zone)}–${b === dayEnd ? "24:00" : hm(b, zone)}`),
      closedName: closedBy.get(text) ?? null,
      counted,
      minutes,
    });
  }
  return { days, used };
}

/** The spans a ticket's clock was paused: from each move into Waiting until the next move out of it. */
export function pausedSpans(events: readonly { kind: string; to: string | null; from: string | null; at: number }[], pausedBy: readonly string[] = ["waiting"]): [number, number | null][] {
  const out: [number, number | null][] = [];
  let since: number | null = null;
  for (const e of [...events].sort((a, b) => a.at - b.at)) {
    if (e.kind !== "state") continue;
    const into = e.to !== null && pausedBy.includes(e.to);
    if (into && since === null) since = e.at;
    else if (!into && since !== null) {
      out.push([since, e.at]);
      since = null;
    }
  }
  if (since !== null) out.push([since, null]);
  return out;
}

/** Pauses cut to one round's run, `to` null while it still runs: a wait before it started or after it stopped took nothing from it. */
export function clipSpans(spans: readonly [number, number | null][], from: number, to: number | null): [number, number | null][] {
  return spans
    .map(([a, b]): [number, number | null] => [Math.max(a, from), to === null ? b : b === null ? to : Math.min(b, to)])
    .filter(([a, b]) => (to === null || a < to) && (b === null || b > a));
}
