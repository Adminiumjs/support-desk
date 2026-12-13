/**
 * Hearth's target clocks, counted as the desk door would have counted them.
 *
 * Each round is made, paused, resumed and stopped with the engine's own clock
 * (`../desk-core/`, vendored from the product), on Hearth's working
 * calendar, at the moments the world's history gives:
 *
 *  - FIRST REPLY runs from the moment the clock starts (a chat's ticket from
 *    when it was made, otherwise when the request came in) to the first
 *    reply of an agent.
 *  - NEXT REPLY runs once a round for each customer message that waited for
 *    an answer after the first reply, to the agent's answer. One still
 *    waiting runs on, unless the ticket is solved or closed.
 *  - RESOLUTION runs to the last time the ticket was solved. A
 *    data-protection request counts every minute of one calendar month
 *    instead of the working minutes of the resolution target.
 *
 * Waiting on the customer pauses a working-minutes round; On hold does not.
 * A merged ticket has no clocks, nor a request whose sender has not confirmed
 * their address yet.
 *
 * A round is written as the door keeps it: the minutes counted up to its last
 * pause or stop, the moment it runs from while it runs, and the moment it
 * went past its target once it has. The ticket's stamps are worked from its
 * live rounds by the same function the door uses.
 */
import * as desk from "../desk-core/index.ts";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export type ClockName = "first" | "next" | "resolution";

/** One round, with the instants it is written with. */
export interface SampleRound {
  ticket: string;
  team: string | null;
  topic: string | null;
  name: ClockName;
  round: number;
  startedAt: number;
  state: desk.DeskClockRound;
}

export interface SampleClocks {
  calendar: desk.WorkingCalendar;
  now: number;
  rounds: SampleRound[];
  /** By ticket code: the stamps of its live rounds. Tickets with no clocks are left out. */
  stamps: Map<string, desk.DeskTicketStamps>;
}

/** The states a working-minutes round counts through. */
const RUNS = new Set(["new", "open", "on_hold"]);

/** Hearth's working calendar, read as the engine reads the hours, spans and closed days. */
export function hearthCalendar(world: Doc, instant: (wall: string) => number): { calendar: desk.WorkingCalendar; now: number } {
  const hhmm = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
  const week = Object.fromEntries(
    Object.entries(world["HOURS"] as Record<string, number[][]>).map(([day, spans]) => [day, spans.map(([from, to]) => [hhmm(from!), hhmm(to!)] as const)]),
  );
  const calendar = desk.workingCalendar({ zone: world["NOW"]["zone"] as string, week, closed: (world["CLOSED_DAYS"] as Doc[]).map((day) => day["day"] as string) });
  return { calendar, now: instant(world["NOW"]["iso"] as string) };
}

/** Every ticket's rounds and stamps. `instant` turns one of the world's Bristol wall times into the instant it was. */
export function sampleClocks(world: Doc, instant: (wall: string) => number): SampleClocks {
  const { calendar, now } = hearthCalendar(world, instant);
  const zone = calendar.zone;
  const targets = new Map((world["SLA_TARGETS"] as Doc[]).map((target) => [target["priority"] as string, target]));
  const byTicket = <T extends Doc>(rows: T[]) => {
    const out = new Map<string, T[]>();
    for (const row of rows) (out.get(row["ticket"] as string) ?? out.set(row["ticket"] as string, []).get(row["ticket"] as string)!).push(row);
    return out;
  };
  const messages = byTicket(world["MESSAGES"] as Doc[]);
  const events = byTicket((world["EVENTS"] as Doc[]).filter((event) => event["kind"] === "state"));

  const rounds: SampleRound[] = [];
  const stamps = new Map<string, desk.DeskTicketStamps>();
  for (const t of world["TICKETS"] as Doc[]) {
    if (t["mergedInto"] || t["awaitingConfirmation"] || (t["source"] === "chat" && t["address"] === "not_confirmed")) continue;
    const code = t["code"] as string;
    const target = targets.get(t["priority"] as string)!;
    const created = instant(t["createdAt"] as string);
    const start = instant((t["clockFrom"] ?? t["createdAt"]) as string);
    const moves = (events.get(code) ?? []).map((event) => ({ at: instant(event["at"] as string), to: event["to"] as string }));
    const stateAt = (at: number) => moves.filter((move) => move.at <= at).reduce((_, move) => move.to, "new");
    const done = t["state"] === "solved" || t["state"] === "closed";
    const solvedAt = moves.filter((move) => move.to === "solved").at(-1)?.at ?? null;

    /** A round from `from`, paused and resumed by the ticket's moves, stopped at `to` when it stopped. */
    const counted = (basis: desk.DeskClockBasis, minutes: number, from: number, to: number | null): desk.DeskClockRound => {
      let round = desk.startRound(basis, minutes, from);
      if (basis === "calendar") return to === null ? round : desk.stopRound(calendar, round, to);
      let running = RUNS.has(stateAt(from));
      if (!running) round = desk.pauseRound(calendar, round, from);
      for (const move of moves) {
        if (move.at <= from || (to !== null && move.at >= to) || move.at > now) continue;
        const runs = RUNS.has(move.to);
        if (runs && !running) round = desk.resumeRound(round, move.at);
        else if (!runs && running) round = desk.pauseRound(calendar, round, move.at);
        running = runs;
      }
      return to === null ? round : desk.stopRound(calendar, round, to);
    };
    const add = (name: ClockName, number: number, from: number, state: desk.DeskClockRound) =>
      rounds.push({ ticket: code, team: (t["team"] as string | null) ?? null, topic: (t["topic"] as string | null) ?? null, name, round: number, startedAt: desk.onMinute(from), state });
    const own: desk.DeskClockRound[] = [];
    const keep = (name: ClockName, number: number, from: number, state: desk.DeskClockRound) => {
      add(name, number, from, state);
      own.push(state);
    };

    // The thread as the clocks read it: a customer's and an agent's messages, none moved in by a merge.
    const thread = (messages.get(code) ?? []).filter((m) => (m["side"] === "customer" || m["side"] === "agent") && !m["mergedFrom"] && instant(m["at"] as string) >= created);
    const firstReply = thread.find((m) => m["side"] === "agent");
    keep("first", 1, start, counted("business", target["first"] as number, start, firstReply ? instant(firstReply["at"] as string) : null));

    let waiting: number | null = null;
    let answered = false;
    let number = 0;
    for (const m of thread) {
      const at = instant(m["at"] as string);
      if (m["side"] === "customer") {
        if (answered && waiting === null) waiting = at;
      } else {
        if (waiting !== null) keep("next", ++number, waiting, counted("business", target["next"] as number, waiting, at));
        waiting = null;
        answered = true;
      }
    }
    if (waiting !== null && !done) keep("next", ++number, waiting, counted("business", target["next"] as number, waiting, null));

    const stop = done ? solvedAt : null;
    if (t["topic"] === "dataprotection") keep("resolution", 1, start, counted("calendar", (desk.monthAfter(start, zone) - desk.onMinute(start)) / 60_000, start, stop));
    else keep("resolution", 1, start, counted("business", target["resolution"] as number, start, stop));

    stamps.set(code, desk.ticketStamps(calendar, own));
  }
  return { calendar, now, rounds, stamps };
}
