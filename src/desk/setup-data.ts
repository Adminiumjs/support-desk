/**
 * THE DESK'S SETUP IN THE SAMPLE: the inboxes, held mail, routing rules,
 * targets, hours, closed days, service status, people and settings, and what
 * the reports and a clock's working out are counted from (each clock's
 * rounds, the state moves, the ratings).
 *
 * Cut from the sample bundle (`seeds/helpdesk.sample.json`) and the install's
 * own seeds (`src/manifest/seeds.ts`: the first inbox, the targets and the
 * settings row are made at install, not by the sample) by one pure function,
 * and written as `desk-setup.json` by `npm run sample`, loaded when a setup
 * screen first opens. A test holds it to the bundle.
 *
 * The rounds, moves and ratings are kept as short rows (arrays), since there
 * are thousands of them.
 */
import { TARGETS } from "../manifest/seeds.ts";

type Doc = Record<string, unknown>;
interface Bundle {
  tables: { ref: string; rows: Doc[] }[];
}

/** `[ticket, team, name, basis, target, used, startedAt, stoppedAt, runningSince, outcome, round]` */
export type SetupRound = [string, string | null, "first" | "next" | "resolution", "business" | "calendar", number, number, string, string | null, string | null, string | null, number];
/** `[ticket, from, to, at]` */
export type SetupMove = [string, string | null, string | null, string];
/** `[ticket, score, at]` */
export type SetupRating = [string, "good" | "bad", string];

export interface DeskSetupData {
  inboxes: { id: string; name: string; address: string | null; teamId: string | null; priority: string; greeting: boolean; webForm: boolean; active: boolean }[];
  held: { id: string; ticket: string | null; inbox: string | null; reason: string; address: string | null; subject: string | null; body: string; senderTrust: string | null; receivedAt: string | null; state: string; decidedBy: string | null; decidedAt: string | null }[];
  rules: { id: string; name: string; position: number; active: boolean; when: { field: string; op: string; value: string | string[] | null }[]; team: string | null; assignee: string | null; spread: boolean; priority: string | null; tag: string | null }[];
  targets: { id: string; priority: string; first: number; next: number; resolution: number }[];
  hours: { id: string; name: string; zone: string }[];
  spans: { id: string; hoursId: string; weekday: string; starts: string; ends: string }[];
  closed: { id: string; hoursId: string; day: string; name: string; source: string }[];
  components: { id: string; name: string; blurb: string | null; state: string; position: number; shown: boolean }[];
  incidents: { id: string; title: string; state: string; impact: string; componentId: string | null; startedAt: string | null; resolvedAt: string | null; published: boolean }[];
  updates: { id: string; incidentId: string; body: string; postedAt: string | null; published: boolean }[];
  members: { agentId: string; teamId: string; lead: boolean }[];
  teamHours: Record<string, string | null>;
  rounds: SetupRound[];
  moves: SetupMove[];
  ratings: SetupRating[];
}

/**
 * What each held mail says. The server reads it from the stored mail, which
 * the sample has no table for; these are the sample's own words, in the held
 * rows' order.
 */
const HELD_TEXT: readonly string[] = [
  "Hi, it’s Lucia, writing from my home address. The chime is still very quiet, even on the loudest setting.",
  "Please change the email on my account to hannah.new@mailbox.example and send the new sign-in link there today.",
  "Congratulations! Click the link below to claim your free smart home bundle.",
  "Please find attached the parts invoice for October.",
  "Installed upstairs. It found the 2.4 GHz network on the second try.",
];

const refOf = (v: unknown): string | null => (v !== null && typeof v === "object" && "@ref" in v ? String((v as { "@ref": unknown })["@ref"]) : null);
const idOf = (label: unknown): string => {
  const text = String(label ?? "");
  const at = text.indexOf(":");
  return at === -1 ? text : text.slice(at + 1);
};
/** A reference's id; the install's own first inbox and team are the sample's `support`. */
const refId = (v: unknown): string | null => {
  const ref = refOf(v);
  if (ref === null) return null;
  if (ref === "inbox" || ref === "team") return "support";
  return idOf(ref);
};
const text = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);
const bool = (v: unknown, otherwise: boolean): boolean => (v === undefined || v === null ? otherwise : v === true);

export function deskSetupOf(bundle: Bundle): DeskSetupData {
  const rows = (ref: string): Doc[] => bundle.tables.find((t) => t.ref === ref)?.rows ?? [];
  const numbered = (ref: string): (Doc & { id: string })[] => rows(ref).map((r, i) => ({ ...r, id: r["@label"] === undefined ? `${ref}-${String(i + 1)}` : idOf(r["@label"]) }));
  const condition = (c: Doc) => {
    const v = c["value"];
    return { field: String(c["field"]), op: String(c["op"]), value: Array.isArray(v) ? v.map((x) => refId(x) ?? String(x)) : v === null || v === undefined ? null : (refId(v) ?? String(v)) };
  };
  const hoursSets = numbered("hours");
  return {
    // The install's own first inbox comes first, as the server makes it.
    inboxes: [
      { id: "support", name: "Support", address: null, teamId: "support", priority: "normal", greeting: false, webForm: true, active: true },
      ...numbered("inboxes").map((r) => ({ id: r.id, name: String(r["name"]), address: text(r["address"]), teamId: refId(r["team_id"]), priority: text(r["priority"]) ?? "normal", greeting: r["greeting"] === true, webForm: r["web_form"] === true, active: bool(r["active"], true) })),
    ],
    held: numbered("held_mail").map((r, i) => ({
      id: `h-${String(i + 1)}`,
      ticket: refId(r["ticket_id"]),
      inbox: refId(r["inbox_id"]),
      reason: String(r["reason"]),
      address: text(r["address"]),
      subject: text(r["subject"]),
      body: HELD_TEXT[i] ?? "",
      senderTrust: text(r["sender_trust"]),
      receivedAt: text(r["received_at"]),
      state: text(r["state"]) ?? "held",
      decidedBy: text(r["decided_by"]),
      decidedAt: text(r["decided_at"]),
    })),
    rules: numbered("routing_rules").map((r, i) => ({
      id: String(i + 1),
      name: String(r["name"]),
      position: Number(r["position"] ?? i + 1),
      active: bool(r["active"], true),
      when: (Array.isArray(r["when_match"]) ? (r["when_match"] as Doc[]) : []).map(condition),
      team: refId(r["then_team_id"]),
      assignee: refId(r["then_assignee_id"]),
      spread: r["then_spread"] === true,
      priority: text(r["then_priority"]),
      tag: refId(r["then_tag_id"]),
    })),
    targets: Object.entries(TARGETS).map(([priority, t], i) => ({ id: String(i + 1), priority, first: t.first, next: t.next, resolution: t.resolution })),
    // The install's own working hours, then the sample's.
    hours: [{ id: "hours", name: "Working hours", zone: "Europe/London" }, ...hoursSets.map((h) => ({ id: h.id, name: String(h["name"]), zone: text(h["time_zone"]) ?? "UTC" }))],
    spans: [
      ...(["mon", "tue", "wed", "thu", "fri"] as const).map((weekday, i) => ({ id: `s-seed-${String(i + 1)}`, hoursId: "hours", weekday, starts: "09:00", ends: "17:00" })),
      ...rows("hour_spans").map((s, i) => ({ id: `s-${String(i + 1)}`, hoursId: refId(s["hours_id"]) ?? "", weekday: String(s["weekday"]), starts: String(s["starts"]), ends: String(s["ends"]) })),
    ],
    closed: rows("closed_days").map((c, i) => ({ id: `c-${String(i + 1)}`, hoursId: refId(c["hours_id"]) ?? "", day: String(c["day"]), name: String(c["name"]), source: text(c["source"]) ?? "typed" })),
    components: numbered("status_components").map((c) => ({ id: c.id, name: String(c["name"]), blurb: text(c["blurb"]), state: text(c["state"]) ?? "working", position: Number(c["position"] ?? 0), shown: bool(c["shown"], true) })),
    incidents: numbered("incidents").map((x) => ({
      id: x.id,
      title: String(x["title"]),
      state: text(x["state"]) ?? "investigating",
      impact: text(x["impact"]) ?? "degraded",
      componentId: refId(x["component_id"]),
      startedAt: text(x["started_at"]),
      resolvedAt: text(x["resolved_at"]),
      published: x["published"] === true,
    })),
    updates: rows("incident_updates").map((u, i) => ({ id: `u-${String(i + 1)}`, incidentId: refId(u["incident_id"]) ?? "", body: String(u["body"]), postedAt: text(u["posted_at"]), published: u["published"] === true })),
    members: rows("team_members").map((m) => ({ agentId: refId(m["agent_id"]) ?? "", teamId: refId(m["team_id"]) ?? "", lead: m["lead"] === true })),
    teamHours: { support: "hours", ...Object.fromEntries(numbered("teams").map((t) => [t.id, refId(t["hours_id"])])) },
    rounds: rows("ticket_clocks").map((c): SetupRound => [
      refId(c["ticket_id"]) ?? "",
      refId(c["team_id"]),
      c["name"] as SetupRound[2],
      c["basis"] === "calendar" ? "calendar" : "business",
      Number(c["target_min"]),
      Number(c["used_min"] ?? 0),
      String(c["started_at"]),
      text(c["stopped_at"]),
      text(c["running_since"]),
      text(c["outcome"]),
      Number(c["round"] ?? 1),
    ]),
    moves: rows("ticket_events")
      .filter((e) => e["kind"] === "state")
      .map((e): SetupMove => [refId(e["ticket_id"]) ?? "", text(e["from_state"]), text(e["to_state"]), String(e["at"])]),
    ratings: rows("ticket_ratings").map((r): SetupRating => [refId(r["ticket_id"]) ?? "", r["score"] === "bad" ? "bad" : "good", String(r["answered_at"])]),
  };
}
