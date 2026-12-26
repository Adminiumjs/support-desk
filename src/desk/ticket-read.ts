/**
 * How a ticket's rows read on the workspace, the same from the sample and
 * from the server: its three clocks as the rail names them, and the actions
 * the reader may take on it (the server refuses the rest; these decide what
 * is offered).
 */
import * as desk from "../desk-core/index.ts";
import type { ClockName, ClockRead, DeskRight, DeskState, Me, TicketFile, TicketMessage, TicketView } from "./port.ts";

/** One round of a clock, its instants as ISO text. */
export interface ClockRow {
  name: ClockName;
  round: number;
  basis: "business" | "calendar";
  target: number;
  used: number;
  runningSince: string | null;
  missAt: string | null;
  stoppedAt: string | null;
  outcome: "met" | "missed" | "void" | null;
}

const ms = (iso: string | null): number | null => (iso === null ? null : Date.parse(iso));
export const CLOCK_NAMES: readonly ClockName[] = ["first", "next", "resolution"];

/**
 * The rail's three clocks. Each reads its latest round: running (its band), or
 * finished (met or missed); a voided round, or none, reads as not running, and
 * as not started while the ticket waits for its address (a guest, or a chat's
 * ticket nobody has asked to confirm).
 */
export function readClocks(rows: readonly ClockRow[], calendar: desk.WorkingCalendar, now: number, waitsForAddress: boolean): ClockRead[] {
  return CLOCK_NAMES.map((name): ClockRead => {
    const latest = rows.filter((r) => r.name === name).sort((a, b) => b.round - a.round)[0];
    if (latest === undefined || latest.outcome === "void") {
      return { name, basis: latest?.basis ?? "business", state: waitsForAddress ? "not_started" : "not_running", target: latest?.target ?? null, left: null, dueAt: null, noHours: false };
    }
    const reading = desk.readRound(calendar, { basis: latest.basis, target: latest.target, used: latest.used, runningSince: ms(latest.runningSince), missAt: ms(latest.missAt), stoppedAt: ms(latest.stoppedAt), outcome: latest.outcome }, now);
    const state: ClockRead["state"] = reading.band === "void" ? "not_running" : reading.band;
    return { name, basis: latest.basis, state, target: latest.target, left: state === "met" ? null : reading.left, dueAt: reading.dueAt === null ? null : new Date(reading.dueAt).toISOString(), noHours: reading.noHours };
  });
}

/** Whether the ticket waits for its customer's address: a guest's request, or a chat's ticket nobody has asked to confirm. */
export const waitsForAddress = (t: { addressState: string | null; source: string | null }): boolean =>
  t.addressState === "pending" || (t.source === "chat" && t.addressState === "unverified");

/** How Adminium begins the words of a mail it held because the request is a sample's: fixed, in no language but this. */
const HELD_SAMPLE = "Sample data (never sent): ";

/**
 * A mail the desk writes by itself: its words, and why it did not go (null
 * when it went). `sample`: about a sample request. `stopped`: the address is
 * on the stop list. `failed`: there was no mail service, or no address to
 * send to; the message keeps no more than that.
 */
export function autoMail(m: Pick<TicketMessage, "body" | "delivery">): { unsent: "sample" | "stopped" | "failed" | null; words: string } {
  if (m.delivery === "failed") return { unsent: "failed", words: m.body };
  if (m.delivery !== "suppressed") return { unsent: null, words: m.body };
  return m.body.startsWith(HELD_SAMPLE) ? { unsent: "sample", words: m.body.slice(HELD_SAMPLE.length) } : { unsent: "stopped", words: m.body };
}

/** The name a ticket shows: its own, the erased word once its customer was erased, or "no name given". */
export const ticketName = (name: string | null, erased: boolean, t: (key: "erasedCustomer" | "noName") => string): string =>
  name ?? (erased ? t("erasedCustomer") : t("noName"));

/** Whether a ticket's customer was erased: its link stopped, or the customer it reads is marked so. */
export const isErased = (view: TicketView): boolean => view.ticket.linkStopped || view.customer?.erased === true;

export type TicketAction = "assign" | "take" | "solve" | "merge" | "split" | "followUp" | "spam";

/** Why reply is off on this ticket, or null when it is on: only a guest's, a chat's unconfirmed, a merged or an erased ticket blocks it. */
export function replyBlock(view: TicketView): "guest" | "chat" | "merged" | "spam" | "erased" | "closed" | null {
  const t = view.ticket;
  if (t.mergedInto !== null) return "merged";
  if (t.spamAt !== null) return "spam";
  if (view.customer?.erased === true || t.linkStopped) return "erased";
  if (t.addressState === "pending") return "guest";
  // A chat's address is only what was typed: no reply goes to it until it is confirmed (the server refuses one).
  if (t.source === "chat" && t.addressState !== "confirmed") return "chat";
  if (t.state === "closed") return "closed";
  return null;
}

const OPEN: readonly DeskState[] = ["new", "open", "waiting", "on_hold"];

/**
 * The actions offered on a ticket: Assign (or, without the assign right, Take
 * of one nobody has: a colleague's is the right's to move),
 * Solve on an open ticket, Merge and Split with the merge right on an open one,
 * Follow up on a closed one, Mark as spam on an open one. A merged ticket
 * offers none, nor does one marked as spam: its banner lets it back in.
 */
export function ticketActions(view: TicketView, me: Me | null): TicketAction[] {
  const t = view.ticket;
  if (t.mergedInto !== null || t.spamAt !== null || me === null || !me.works) return [];
  const right = (r: DeskRight) => me.rights[r];
  const open = OPEN.includes(t.state);
  const actions: TicketAction[] = [];
  if (open && right("assign")) actions.push("assign");
  else if (open && me.agentId !== null && t.assigneeId === null) actions.push("take");
  if (open && t.addressState !== "pending") actions.push("solve");
  if (open && right("merge") && t.addressState !== "pending") actions.push("merge");
  if (open && right("merge") && view.messages.filter((m) => m.side !== "system").length > 1 && view.messages.some((m) => m.side === "customer")) actions.push("split");
  if (t.state === "closed") actions.push("followUp");
  if (open) actions.push("spam");
  return actions;
}

/** The pictures the server writes again: the only files of a stranger a page may show. */
const PREVIEW_TYPES = new Set(["image/jpeg", "image/png", "image/gif", "image/webp"]);

/**
 * Whether a file draws as a picture. A mail's file goes as the server says it
 * is served (`served`); any other file, an agent's upload, by its type and a
 * clean scan.
 */
export const isPicture = (f: Pick<TicketFile, "served" | "scan" | "type">): boolean =>
  f.served !== undefined ? f.served === "preview" : f.scan === "clean" && PREVIEW_TYPES.has(f.type);
