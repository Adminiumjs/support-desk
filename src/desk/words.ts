/**
 * How a line's codes read: its target chip (from the deciding clock the
 * server read), its state's tone, and a bulk refusal's reason. The server
 * sends numbers and codes; the words are chosen here.
 */
import type { DeskI18n, DeskKey } from "./i18n.tsx";
import type { DeskState, Line } from "./port.ts";

export type Tone = "neutral" | "info" | "accent" | "pos" | "warn" | "danger";
export type ChipIcon = "missed" | "paused" | "risk" | "clock" | "due" | "chat" | "none";

export interface Chip {
  label: string;
  icon: ChipIcon;
  tone: Tone;
  /** The reason, in a sentence: shown on hover and focus, and read with the chip. */
  why: string;
}

export const STATE_TONE: Record<DeskState, Tone> = { new: "info", open: "accent", waiting: "warn", on_hold: "neutral", solved: "pos", closed: "neutral" };

/** A chat's ticket nobody has asked to confirm their address: no clock runs yet. */
export const notAsked = (line: Pick<Line, "source" | "addressState">): boolean => line.source === "chat" && line.addressState === "unverified";

export function chipOf(line: Pick<Line, "clock" | "source" | "addressState">, i18n: DeskI18n): Chip {
  const { t, minutes } = i18n;
  const clock = line.clock;
  if (clock === null) {
    if (notAsked(line)) return { label: t("chipNotAsked"), icon: "chat", tone: "neutral", why: t("why_notasked") };
    return { label: t("chipNone"), icon: "none", tone: "neutral", why: t("why_none") };
  }
  const name = t(`clk_${clock.name}` as DeskKey);
  const due = clock.dueAt === null ? "" : i18n.stamp(clock.dueAt);
  if (clock.noHours) return { label: t("chipNoHours"), icon: "none", tone: "neutral", why: t("why_nohours", { clock: name }) };
  if (clock.band === "missed") return { label: t("chipMissed", { n: minutes(-clock.left) }), icon: "missed", tone: "danger", why: t("why_missed", { clock: name, over: minutes(-clock.left), target: minutes(clock.target) }) };
  // A data-protection request counts a calendar month: it reads as the day it is due.
  if (clock.basis === "calendar" && clock.dueAt !== null) {
    return { label: t("chipDue", { date: i18n.day(clock.dueAt) }), icon: "due", tone: clock.band === "at_risk" ? "warn" : "neutral", why: t("why_privacy", { date: i18n.day(clock.dueAt) }) };
  }
  if (clock.band === "paused") return { label: t("chipPaused"), icon: "paused", tone: "info", why: t("why_paused", { clock: name, left: minutes(clock.left) }) };
  const left = minutes(clock.left);
  if (clock.band === "at_risk") return { label: t("chipLeft", { n: left }), icon: "risk", tone: "warn", why: t("why_risk", { clock: name, left, target: minutes(clock.target), due }) };
  return { label: t("chipLeft", { n: left }), icon: "clock", tone: "neutral", why: t("why_running", { clock: name, left, target: minutes(clock.target), due }) };
}

const CODES = new Set(["DESK_NOT_IN_TEAM", "DESK_MOVE_REFUSED", "DESK_ADDRESS_PENDING", "DESK_ASSIGN_RIGHT", "DESK_ASSIGN_RIGHT_THEIRS", "DESK_NO_UPDATE_REACH", "DESK_NOT_AN_AGENT", "DESK_TICKET_MERGED", "DESK_TICKET_SPAM", "DESK_NO_SUCH_TAG", "NOT_FOUND"]);

/**
 * The assign right's refusal, as the verb asked it: one code from the server
 * for giving a ticket to somebody else, taking a colleague's, and moving one
 * to another team, said apart so each reads true.
 */
export function assignRefusal(code: string, kind: string): string {
  return code === "DESK_ASSIGN_RIGHT" && (kind === "take" || kind === "team") ? "DESK_ASSIGN_RIGHT_THEIRS" : code;
}

/** Why one ticket of a bulk change was not changed, from its code. */
export function refusedWhy(code: string | null, outcome: "refused" | "not_run" | "done", t: DeskI18n["t"]): string {
  if (outcome === "not_run") return t("why_code_not_run");
  if (code !== null && CODES.has(code)) return t(`why_code_${code}` as DeskKey);
  return t("why_code_other");
}
