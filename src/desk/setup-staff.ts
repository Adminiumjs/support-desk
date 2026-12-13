/**
 * The desk's setup and reports on a real Adminium, through the operator's
 * own session (`staff-http.ts`).
 *
 *   held mail       the desk door (`/desk/…/held`, release, block, always
 *                   allowed): the server counts what waits and keeps the
 *                   reply address to itself
 *   reports         the desk door (`/desk/…/reports`): the server's sums,
 *                   with small teams held back and the workload only while
 *                   its switch is on
 *   everything else the setup tables as plain rows, read and written with
 *                   this person's grants (the desk admin's)
 *
 * Where a rule would send a ticket and how a clock was counted are worked out
 * here from those rows with the server's own pure code.
 */
import * as desk from "../desk-core/index.ts";
import { configBase } from "../help/config.ts";
import { clipSpans, explainDays, pausedSpans } from "./clock-explain.ts";
import { DeskError, isPriority, type DeskState, type Priority } from "./port.ts";
import type {
  ClockExplained,
  ClosedDay,
  ComponentState,
  DeskSettings,
  HeldDecided,
  HeldLine,
  HoursView,
  Incident,
  IncidentState,
  InboxRow,
  LookSettings,
  Report,
  ReportFigures,
  RuleCondition,
  RuleRow,
  SetupPort,
  StatusComponent,
  TargetRow,
  Weekday,
  WornPackage,
} from "./setup-port.ts";
import { flag, jsonOf, key, list, num, record, staffHttp, text, where, type Row } from "./staff-http.ts";
import type { StaffDeskConfig } from "./staff-port.ts";

const WEEKDAYS: readonly Weekday[] = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const PRIORITIES: readonly Priority[] = ["urgent", "high", "normal", "low"];
const COMPONENT_STATES: readonly ComponentState[] = ["working", "degraded", "outage", "maintenance"];
const INCIDENT_STATES: readonly IncidentState[] = ["draft", "investigating", "identified", "monitoring", "resolved"];
const DESK_STATES: readonly DeskState[] = ["new", "open", "waiting", "on_hold", "solved", "closed"];
const hm = (v: unknown): string => (typeof v === "string" ? v.slice(0, 5) : "");
const dayOf = (v: unknown): string => (typeof v === "string" ? v.slice(0, 10) : "");
const ms = (v: unknown): number | null => {
  const s = text(v);
  if (s === null) return null;
  // A MySQL timestamp comes as wall text in UTC.
  const at = Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : `${s.replace(" ", "T")}Z`);
  return Number.isNaN(at) ? null : at;
};
const iso = (v: unknown): string | null => {
  const at = ms(v);
  return at === null ? null : new Date(at).toISOString();
};

/** The staff config as the page serves it: its add-ons say whether Holiday calendars is here. */
const servedSurface = (fetchImpl: typeof fetch) => (): Promise<unknown> =>
  fetchImpl(`${configBase(import.meta.env.BASE_URL, window.location.pathname)}surface-config.json`, { cache: "no-store" })
    .then((res) => (res.ok ? res.json() : null))
    .catch(() => null) as Promise<unknown>;

export function conditionsOf(v: unknown): RuleCondition[] {
  return list(jsonOf(v)).flatMap((one): RuleCondition[] => {
    const c = record(one);
    const field = text(c["field"]);
    const op = text(c["op"]);
    if (field === null || op === null) return [];
    const value = c["value"];
    return [{ field, op: op as RuleCondition["op"], value: Array.isArray(value) ? value.map(String) : value === null || value === undefined ? null : String(value) }];
  });
}

export const ruleOf = (r: Row): RuleRow => ({
  id: String(r["id"]),
  name: text(r["name"]) ?? "",
  position: num(r["position"]),
  active: r["active"] === undefined || r["active"] === null ? true : flag(r["active"]),
  when: conditionsOf(r["when_match"]),
  team: key(r["then_team_id"]),
  assignee: key(r["then_assignee_id"]),
  spread: flag(r["then_spread"]),
  priority: isPriority(r["then_priority"]) ? r["then_priority"] : null,
  tag: key(r["then_tag_id"]),
});

const statOf = (v: unknown) => {
  const s = record(v);
  return { count: num(s["count"]), met: num(s["met"]), metPct: s["metPct"] === null ? null : num(s["metPct"]), medianMinutes: s["medianMinutes"] === null ? null : num(s["medianMinutes"]) };
};
export function figuresOf(v: unknown): ReportFigures {
  const f = record(v);
  const dp = record(f["dataProtection"]);
  const tm = record(f["targetsMet"]);
  const r = record(f["rating"]);
  return {
    created: num(f["created"]),
    solved: num(f["solved"]),
    firstReply: statOf(f["firstReply"]),
    nextReply: statOf(f["nextReply"]),
    resolution: statOf(f["resolution"]),
    dataProtection: { answered: num(dp["answered"]), met: num(dp["met"]) },
    targetsMet: { met: num(tm["met"]), of: num(tm["of"]), pct: tm["pct"] === null ? null : num(tm["pct"]) },
    rating: { answers: num(r["answers"]), shown: r["shown"] === true, pct: r["pct"] === null ? null : num(r["pct"]) },
  };
}

export function reportOf(v: unknown): Report {
  const d = record(v);
  const workload = d["workload"];
  return {
    from: text(d["from"]) ?? "",
    to: text(d["to"]) ?? "",
    figures: figuresOf(d["figures"]),
    weeks: list(d["weeks"]).map((w) => ({ from: text(record(w)["from"]) ?? "", to: text(record(w)["to"]) ?? "", created: num(record(w)["created"]), solved: num(record(w)["solved"]) })),
    byTopic: list(d["byTopic"]).map((x) => ({ topic: String(record(x)["topic"]), name: text(record(x)["name"]) ?? "", count: num(record(x)["count"]) })),
    byTeam: list(d["byTeam"]).map((x) => ({ ...figuresOf(x), team: String(record(x)["team"]), name: text(record(x)["name"]) ?? "" })),
    teamsWithheld: num(d["teamsWithheld"]),
    describesIndividuals: d["describesIndividuals"] === true,
    workload: Array.isArray(workload) ? workload.map((w) => ({ agent: String(record(w)["agent"]), name: text(record(w)["name"]) ?? "", open: num(record(w)["open"]) })) : null,
  };
}

function announcementsOf(v: unknown): LookSettings["announcements"] {
  const doc = record(jsonOf(v));
  const out: LookSettings["announcements"] = {};
  for (const [tag, one] of Object.entries(doc)) {
    const line = record(one);
    const words = text(line["text"]);
    if (words !== null) out[tag] = { text: words, link: text(line["link"]), linkLabel: text(line["linkLabel"]) };
  }
  return out;
}

export function settingsOf(s: Row): DeskSettings {
  const names = record(jsonOf(s["state_names"]));
  const look = text(s["look"]);
  const shape = text(s["shape"]);
  return {
    id: String(s["id"]),
    deskName: text(s["desk_name"]) ?? "",
    businessName: text(s["business_name"]) ?? "",
    businessEmail: text(s["business_email"]),
    perPerson: flag(s["per_person"]),
    closeAfterDays: num(s["close_after_days"] ?? 7),
    reopenDays: num(s["reopen_days"] ?? 7),
    unconfirmedDays: num(s["unconfirmed_days"] ?? 14),
    atRiskShare: num(s["at_risk_share"] ?? 25),
    ratingsOn: flag(s["ratings_on"]),
    statusOn: flag(s["status_on"]),
    kbOn: s["kb_on"] === undefined || s["kb_on"] === null ? true : flag(s["kb_on"]),
    webFormOn: s["web_form_on"] === undefined || s["web_form_on"] === null ? true : flag(s["web_form_on"]),
    stateNames: Object.fromEntries(DESK_STATES.flatMap((st) => (text(names[st]) === null ? [] : [[st, text(names[st])!]]))),
    accessibility: text(s["accessibility"]),
    accessibilityAt: iso(s["accessibility_at"]),
    look: {
      look: look === "editorial" || look === "lantern" ? look : "hearth",
      accent: text(s["accent"]),
      accentDark: text(s["accent_dark"]),
      shape: shape === "square" || shape === "soft" || shape === "round" ? shape : null,
      headingFace: text(s["heading_face"]),
      textFace: text(s["text_face"]),
      logo: text(s["logo"]),
      announcement: { text: text(s["announcement"]) ?? "", link: text(s["announcement_link"]), linkLabel: text(s["announcement_link_label"]) },
      announcements: announcementsOf(s["announcements"]),
    },
  };
}

/** The customer side's config, where the skin it wears is named. */
const customerSurface = (fetchImpl: typeof fetch) => (): Promise<unknown> =>
  fetchImpl(`${configBase(import.meta.env.BASE_URL, window.location.pathname).replace(/\/staff\/$/, "/customer/")}surface-config.json`, { cache: "no-store" })
    .then((res) => (res.ok ? res.json() : null))
    .catch(() => null) as Promise<unknown>;

export function staffSetupPort(
  config: StaffDeskConfig,
  fetchImpl: typeof fetch = (...args) => fetch(...args),
  surface: () => Promise<unknown> = servedSurface(fetchImpl),
  now: () => number = () => Date.now(),
  customer: () => Promise<unknown> = customerSurface(fetchImpl),
): SetupPort {
  const http = staffHttp(config, fetchImpl);
  const { send, rows, all, create, update, remove, desk: deskPath } = http;
  const data = (v: unknown): Row => record(record(v)["data"]);

  const ticketByCode = async (code: string): Promise<Row | null> => {
    const [row] = await rows("tickets", { where: where({ column: "code", op: "eq", value: code.trim().toUpperCase() }), limit: 1 });
    return row ?? null;
  };
  const deskSettingsRow = async (): Promise<Row> => {
    const [row] = await rows("desk_settings", { order: "id", limit: 1 });
    if (row === undefined) throw new DeskError(404, "NOT_FOUND");
    return row;
  };
  const hoursRows = async (id: string | null): Promise<{ hours: Row; spans: Row[]; closed: Row[] }> => {
    const [hours] = await rows("hours", id === null ? { order: "id", limit: 1 } : { where: where({ column: "id", op: "eq", value: id }), limit: 1 });
    if (hours === undefined) throw new DeskError(404, "NOT_FOUND");
    const hoursId = hours["id"];
    const [spans, closed] = await Promise.all([
      all("hour_spans", { where: where({ column: "hours_id", op: "eq", value: hoursId }), order: "weekday,starts,id" }),
      all("closed_days", { where: where({ column: "hours_id", op: "eq", value: hoursId }), order: "day,id" }),
    ]);
    return { hours, spans, closed };
  };

  return {
    async inboxes() {
      return (await rows("inboxes", { order: "name,id" })).map(
        (r): InboxRow => ({
          id: String(r["id"]),
          name: text(r["name"]) ?? "",
          address: text(r["address"]),
          teamId: key(r["team_id"]),
          priority: isPriority(r["priority"]) ? r["priority"] : "normal",
          greeting: flag(r["greeting"]),
          webForm: flag(r["web_form"]),
          active: r["active"] === undefined || r["active"] === null ? true : flag(r["active"]),
        }),
      );
    },

    async held() {
      const doc = data(await send("GET", deskPath("/held?limit=100")));
      const lines = list(doc["lines"]).map(record);
      const ids = [...new Set(lines.map((l) => key(l["ticket"])).filter((id): id is string => id !== null))];
      const codes = new Map<string, string>();
      if (ids.length > 0)
        for (const t of await rows("tickets", { where: where({ column: "id", op: "in", value: ids }), limit: 200 }).catch(() => [] as Row[])) codes.set(String(t["id"]), text(t["code"]) ?? String(t["id"]));
      // Who decided what lately: the setup's own rows, read only by those whose role reads held mail.
      const decided = await rows("held_mail", { where: where({ column: "state", op: "in", value: ["released", "blocked", "allowed"] }), order: "decided_at.desc,id.desc", limit: 10 }).catch(() => [] as Row[]);
      return {
        count: num(doc["count"]),
        lines: lines.map(
          (l): HeldLine => ({
            id: String(l["id"]),
            reason: text(l["reason"]) ?? "",
            ticketId: key(l["ticket"]),
            ticketCode: key(l["ticket"]) === null ? null : (codes.get(String(l["ticket"])) ?? null),
            subject: text(l["subject"]),
            address: text(l["address"]),
            body: typeof l["body"] === "string" ? l["body"] : "",
            senderTrust: l["senderTrust"] === "pass" || l["senderTrust"] === "unknown" || l["senderTrust"] === "fail" ? l["senderTrust"] : null,
            receivedAt: text(l["receivedAt"]),
            marked: l["marked"] === true,
          }),
        ),
        decided: decided.map(
          (h): HeldDecided => ({
            id: String(h["id"]),
            subject: text(h["subject"]),
            address: text(h["address"]),
            state: h["state"] === "blocked" ? "blocked" : h["state"] === "allowed" ? "allowed" : "released",
            decidedBy: text(h["decided_by"]),
            decidedAt: iso(h["decided_at"]),
          }),
        ),
      };
    },
    async release(id, input) {
      const d = data(await send("POST", deskPath(`/held/${encodeURIComponent(id)}/release`), { as: input.as, confirm: input.confirm === true, always: input.always === true }));
      return { ticketId: String(d["ticketId"]), created: d["created"] === true, as: text(d["as"]) ?? input.as, allowed: d["allowed"] === true };
    },
    async block(id) {
      await send("POST", deskPath(`/held/${encodeURIComponent(id)}/block`), {});
    },
    async allowed() {
      return list(data(await send("GET", deskPath("/allowed")))["lines"]).map((v) => {
        const l = record(v);
        return { id: String(l["id"]), address: text(l["address"]), ticketId: key(l["ticket"]), decidedBy: text(l["decidedBy"]), decidedAt: text(l["decidedAt"]) };
      });
    },
    async stopAllowing(id) {
      await send("DELETE", deskPath(`/allowed/${encodeURIComponent(id)}`));
    },

    async rules() {
      return (await rows("routing_rules", { order: "position,id" })).map(ruleOf);
    },
    async saveRule(id, input) {
      const values: Row = {
        name: input.name.trim(),
        active: input.active,
        when_match: input.when.map((c) => ({ field: c.field, op: c.op, value: c.op === "empty" || c.op === "present" ? null : c.value })),
        then_team_id: input.team,
        then_assignee_id: input.assignee,
        then_spread: input.spread,
        then_priority: input.priority,
        then_tag_id: input.tag,
      };
      if (input.position !== undefined) values["position"] = input.position;
      return ruleOf(id === null ? await create("routing_rules", values) : await update("routing_rules", id, values));
    },
    async reorderRules(ids) {
      const held = new Map((await rows("routing_rules", { order: "position,id" })).map((r) => [String(r["id"]), num(r["position"])]));
      for (const [i, id] of ids.entries()) if (held.get(id) !== i + 1) await update("routing_rules", id, { position: i + 1 });
    },
    async setRuleOn(id, on) {
      await update("routing_rules", id, { active: on });
    },
    async testRules(code) {
      const ticket = await ticketByCode(code);
      if (ticket === null) return null;
      const [ruleRows, inboxes] = await Promise.all([rows("routing_rules", { order: "position,id" }), rows("inboxes", { order: "id" })]);
      const inbox = inboxes.find((i) => String(i["id"]) === key(ticket["inbox_id"]));
      // Opened again as new: the inbox's team and priority, nobody assigned, the rules from the top.
      const routed = desk.routeTicket(ruleRows, {
        inbox: key(ticket["inbox_id"]),
        topic: key(ticket["topic_id"]),
        team: key(inbox?.["team_id"]),
        assignee: null,
        priority: text(inbox?.["priority"]) ?? text(ticket["priority"]),
        source: text(ticket["source"]),
        subject: text(ticket["subject"]),
        from: text(ticket["email"])?.toLowerCase() ?? null,
        columns: { serial: ticket["serial"], product_id: ticket["product_id"], order_ref: ticket["order_ref"] },
      });
      return { code: text(ticket["code"]) ?? code, team: routed.team, assignee: routed.assignee, spread: routed.spread, priority: routed.priority, tags: routed.tags, matched: routed.matched, skipped: routed.skipped };
    },

    async targets() {
      return (await rows("sla_targets", { order: "id" }))
        .map((r): TargetRow => ({ id: String(r["id"]), priority: isPriority(r["priority"]) ? r["priority"] : "normal", first: num(r["first_min"]), next: num(r["next_min"]), resolution: num(r["resolution_min"]) }))
        .sort((a, b) => PRIORITIES.indexOf(a.priority) - PRIORITIES.indexOf(b.priority));
    },
    async saveTargets(next) {
      const held = new Map((await rows("sla_targets", { order: "id" })).map((r) => [String(r["id"]), r]));
      for (const t of next) {
        const was = held.get(t.id);
        if (was !== undefined && num(was["first_min"]) === t.first && num(was["next_min"]) === t.next && num(was["resolution_min"]) === t.resolution) continue;
        await update("sla_targets", t.id, { first_min: t.first, next_min: t.next, resolution_min: t.resolution });
      }
    },

    async hoursSets() {
      const [sets, teams] = await Promise.all([rows("hours", { order: "id" }), rows("teams", { order: "name,id" })]);
      return sets
        .map((h) => ({ id: String(h["id"]), name: text(h["name"]) ?? "", zone: text(h["time_zone"]) ?? "UTC", teams: teams.filter((t) => key(t["hours_id"]) === String(h["id"])).map((t) => String(t["id"])) }))
        .sort((a, b) => Number(b.teams.length > 0) - Number(a.teams.length > 0));
    },
    async hours(id) {
      const { hours, spans } = await hoursRows(id);
      const week = Object.fromEntries(WEEKDAYS.map((d) => [d, [] as HoursView["week"][Weekday]])) as HoursView["week"];
      for (const s of spans) {
        const day = text(s["weekday"]) as Weekday | null;
        if (day !== null && WEEKDAYS.includes(day)) week[day].push({ id: String(s["id"]), starts: hm(s["starts"]), ends: hm(s["ends"]) });
      }
      for (const d of WEEKDAYS) week[d].sort((a, b) => a.starts.localeCompare(b.starts));
      return { id: String(hours["id"]), name: text(hours["name"]) ?? "", zone: text(hours["time_zone"]) ?? "UTC", week };
    },
    async saveDay(hoursId, day, spans) {
      const { hours, spans: held } = await hoursRows(hoursId);
      // The day's spans are replaced, one row each: the server bumps the hours' version, so a running clock counts the new week from now.
      for (const s of held.filter((x) => x["weekday"] === day)) await remove("hour_spans", String(s["id"]));
      for (const s of spans) await create("hour_spans", { hours_id: hours["id"], weekday: day, starts: s.starts, ends: s.ends });
    },
    async closedDays(hoursId) {
      const { hours } = await hoursRows(hoursId);
      const today = new Date(now()).toISOString().slice(0, 10);
      const found = await rows("closed_days", { where: where({ column: "hours_id", op: "eq", value: hours["id"] }, { column: "day", op: "gte", value: today }), order: "day,id", limit: 51 });
      return {
        lines: found.slice(0, 50).map((c): ClosedDay => ({ id: String(c["id"]), day: dayOf(c["day"]), name: text(c["name"]) ?? "", source: c["source"] === "holiday-calendars" ? "holiday-calendars" : "typed" })),
        more: found.length > 50,
      };
    },
    async addClosedDay(hoursId, day, name) {
      const { hours } = await hoursRows(hoursId);
      const c = await create("closed_days", { hours_id: hours["id"], day, name: name.trim(), source: "typed" });
      return { id: String(c["id"]), day: dayOf(c["day"]) || day, name: text(c["name"]) ?? name, source: "typed" };
    },
    async removeClosedDay(id) {
      await remove("closed_days", id);
    },
    async holidayCalendars() {
      const doc = record(await surface());
      return Object.keys(record(doc["addOns"])).includes("holiday-calendars");
    },
    async explainClock(code, clock) {
      const ticket = await ticketByCode(code);
      if (ticket === null) return null;
      const id = ticket["id"];
      const [clocks, events, topics, teams] = await Promise.all([
        rows("ticket_clocks", { where: where({ column: "ticket_id", op: "eq", value: id }, { column: "name", op: "eq", value: clock }), order: "round.desc,id.desc", limit: 1 }),
        all("ticket_events", { where: where({ column: "ticket_id", op: "eq", value: id }, { column: "kind", op: "eq", value: "state" }), order: "at,id" }, 1000),
        rows("topics", { order: "id" }).catch(() => [] as Row[]),
        rows("teams", { order: "id" }).catch(() => [] as Row[]),
      ]);
      const round = clocks[0];
      if (round === undefined) return null;
      // The round counts on the hours of the team it was started for.
      const team = teams.find((t) => String(t["id"]) === (key(round["team_id"]) ?? key(ticket["team_id"])));
      const cal = await hoursRows(key(team?.["hours_id"]));
      const startedAt = ms(round["started_at"]);
      if (startedAt === null) return null;
      const stoppedAt = ms(round["stopped_at"]);
      // A data-protection request runs on its calendar month: waiting never pauses it.
      const privacy = topics.some((t) => String(t["id"]) === key(ticket["topic_id"]) && t["kind"] === "privacy");
      const paused = privacy ? [] : clipSpans(pausedSpans(events.map((e) => ({ kind: text(e["kind"]) ?? "", from: text(e["from_state"]), to: text(e["to_state"]), at: ms(e["at"]) ?? 0 }))), startedAt, stoppedAt);
      const basis = round["basis"] === "calendar" ? "calendar" : "business";
      const { days, used } = explainDays(
        { zone: text(cal.hours["time_zone"]) ?? "UTC", spans: cal.spans.map((s) => ({ weekday: s["weekday"], starts: s["starts"], ends: s["ends"] })), closed: cal.closed.map((c) => ({ day: dayOf(c["day"]), name: text(c["name"]) ?? "" })) },
        { basis, startedAt, stoppedAt, paused },
        now(),
      );
      const outcome = text(round["outcome"]);
      return {
        code: text(ticket["code"]) ?? code,
        subject: text(ticket["subject"]) ?? "",
        clock,
        basis,
        target: num(round["target_min"]),
        days,
        used,
        outcome: outcome === "met" || outcome === "missed" || outcome === "void" ? outcome : round["running_since"] === null || round["running_since"] === undefined ? "paused" : "running",
        stoppedAt: stoppedAt === null ? null : new Date(stoppedAt).toISOString(),
        paused: paused.map(([a, b]) => ({ from: new Date(a).toISOString(), to: b === null ? null : new Date(b).toISOString() })),
      } satisfies ClockExplained;
    },

    async status() {
      const [settings, components, incidents] = await Promise.all([deskSettingsRow(), rows("status_components", { order: "position,id" }), rows("incidents", { order: "started_at.desc,id.desc", limit: 20 })]);
      const ids = incidents.map((i) => i["id"]);
      const updates = ids.length === 0 ? [] : await all("incident_updates", { where: where({ column: "incident_id", op: "in", value: ids }), order: "posted_at.desc,id.desc" }, 400);
      return {
        on: flag(settings["status_on"]),
        components: components.map(
          (c): StatusComponent => ({
            id: String(c["id"]),
            name: text(c["name"]) ?? "",
            blurb: text(c["blurb"]),
            state: COMPONENT_STATES.includes(c["state"] as ComponentState) ? (c["state"] as ComponentState) : "working",
            position: num(c["position"]),
            shown: c["shown"] === undefined || c["shown"] === null ? true : flag(c["shown"]),
          }),
        ),
        incidents: incidents.map(
          (i): Incident => ({
            id: String(i["id"]),
            title: text(i["title"]) ?? "",
            state: INCIDENT_STATES.includes(i["state"] as IncidentState) ? (i["state"] as IncidentState) : "investigating",
            impact: i["impact"] === "outage" || i["impact"] === "maintenance" ? i["impact"] : "degraded",
            componentId: key(i["component_id"]),
            startedAt: iso(i["started_at"]),
            resolvedAt: iso(i["resolved_at"]),
            published: flag(i["published"]),
            updates: updates
              .filter((u) => String(u["incident_id"]) === String(i["id"]))
              .map((u) => ({ id: String(u["id"]), body: text(u["body"]) ?? "", postedAt: iso(u["posted_at"]), published: flag(u["published"]) })),
          }),
        ),
      };
    },
    async setComponents(states) {
      for (const [id, state] of Object.entries(states)) await update("status_components", id, { state });
    },
    async postIncident(input) {
      const at = new Date(now()).toISOString();
      const i = await create("incidents", { title: input.title.trim(), component_id: input.componentId, impact: input.impact, state: "investigating", started_at: at, published: true });
      const u = await create("incident_updates", { incident_id: i["id"], body: input.body.trim(), posted_at: at, published: true });
      return {
        id: String(i["id"]),
        title: input.title.trim(),
        state: "investigating",
        impact: input.impact,
        componentId: input.componentId,
        startedAt: at,
        resolvedAt: null,
        published: true,
        updates: [{ id: String(u["id"]), body: input.body.trim(), postedAt: at, published: true }],
      };
    },
    async postUpdate(incidentId, input) {
      const at = new Date(now()).toISOString();
      await update("incidents", incidentId, { state: input.state, ...(input.state === "resolved" ? { resolved_at: at } : {}) });
      if (input.body.trim() !== "") await create("incident_updates", { incident_id: incidentId, body: input.body.trim(), posted_at: at, published: true });
    },

    async people() {
      const [agents, members, teams] = await Promise.all([all("agents", { order: "name,id" }), all("team_members", { order: "id" }), rows("teams", { order: "name,id" })]);
      return {
        people: agents.map((a) => ({
          agentId: String(a["id"]),
          userId: text(a["user_id"]),
          name: text(a["name"]) ?? "",
          active: a["active"] === undefined || a["active"] === null ? true : flag(a["active"]),
          teams: members.filter((m) => key(m["agent_id"]) === String(a["id"])).map((m) => ({ teamId: String(m["team_id"]), lead: flag(m["lead"]) })),
        })),
        teams: teams.map((t) => ({ id: String(t["id"]), name: text(t["name"]) ?? "", active: t["active"] === undefined || t["active"] === null ? true : flag(t["active"]), hoursId: key(t["hours_id"]) })),
      };
    },
    async setPerson(agentId, patch) {
      if (patch.active !== undefined) await update("agents", agentId, { active: patch.active });
      if (patch.teams === undefined) return;
      const held = await all("team_members", { where: where({ column: "agent_id", op: "eq", value: agentId }), order: "id" });
      for (const m of held) {
        const keep = patch.teams.find((t) => t.teamId === String(m["team_id"]));
        if (keep === undefined) await remove("team_members", String(m["id"]));
        else if (keep.lead !== flag(m["lead"])) await update("team_members", String(m["id"]), { lead: keep.lead });
      }
      for (const t of patch.teams) if (!held.some((m) => String(m["team_id"]) === t.teamId)) await create("team_members", { team_id: t.teamId, agent_id: agentId, lead: t.lead });
    },

    async settings() {
      return settingsOf(await deskSettingsRow());
    },
    async saveSettings(patch) {
      const row = await deskSettingsRow();
      const v: Row = {};
      if (patch.deskName !== undefined) v["desk_name"] = patch.deskName.trim();
      if (patch.businessName !== undefined) v["business_name"] = patch.businessName.trim() || null;
      if (patch.businessEmail !== undefined) v["business_email"] = patch.businessEmail?.trim() || null;
      if (patch.perPerson !== undefined) v["per_person"] = patch.perPerson;
      if (patch.closeAfterDays !== undefined) v["close_after_days"] = patch.closeAfterDays;
      if (patch.reopenDays !== undefined) v["reopen_days"] = patch.reopenDays;
      if (patch.unconfirmedDays !== undefined) v["unconfirmed_days"] = patch.unconfirmedDays;
      if (patch.atRiskShare !== undefined) v["at_risk_share"] = patch.atRiskShare;
      if (patch.ratingsOn !== undefined) v["ratings_on"] = patch.ratingsOn;
      if (patch.statusOn !== undefined) v["status_on"] = patch.statusOn;
      if (patch.kbOn !== undefined) v["kb_on"] = patch.kbOn;
      if (patch.webFormOn !== undefined) v["web_form_on"] = patch.webFormOn;
      if (patch.stateNames !== undefined) {
        const names = Object.fromEntries(Object.entries(patch.stateNames).flatMap(([st, name]) => (typeof name === "string" && name.trim() !== "" ? [[st, name.trim()]] : [])));
        v["state_names"] = Object.keys(names).length === 0 ? null : names;
      }
      if (patch.accessibility !== undefined) {
        v["accessibility"] = patch.accessibility?.trim() || null;
        v["accessibility_at"] = new Date(now()).toISOString();
      }
      const l = patch.look;
      if (l !== undefined) {
        if (l.look !== undefined) v["look"] = l.look === "hearth" ? null : l.look;
        if (l.accent !== undefined) v["accent"] = l.accent;
        if (l.accentDark !== undefined) v["accent_dark"] = l.accentDark;
        if (l.shape !== undefined) v["shape"] = l.shape;
        if (l.headingFace !== undefined) v["heading_face"] = l.headingFace;
        if (l.textFace !== undefined) v["text_face"] = l.textFace;
        if (l.logo !== undefined) v["logo"] = l.logo;
        if (l.announcement !== undefined) {
          v["announcement"] = l.announcement.text.trim() || null;
          v["announcement_link"] = l.announcement.link?.trim() || null;
          v["announcement_link_label"] = l.announcement.linkLabel?.trim() || null;
        }
        if (l.announcements !== undefined) {
          const kept = Object.fromEntries(Object.entries(l.announcements).filter(([, one]) => one.text.trim() !== "").map(([tag, one]) => [tag, { text: one.text.trim(), link: one.link?.trim() || null, linkLabel: one.linkLabel?.trim() || null }]));
          v["announcements"] = Object.keys(kept).length === 0 ? null : kept;
        }
      }
      return settingsOf(Object.keys(v).length === 0 ? row : { ...row, ...(await update("desk_settings", String(row["id"]), v)) });
    },
    async worn(): Promise<WornPackage> {
      const skin = record(record(await customer())["skin"]);
      if (text(skin["key"]) === null) return { state: "none", name: null, manage: false };
      // The staff config doesn't say who may manage skins: the banner names the place in words, never a link.
      return { state: skin["set"] === "server" ? "server" : "worn", name: text(skin["name"]) ?? text(skin["key"]), manage: false };
    },

    async legalNeeds() {
      const doc = await send("GET", "/legal/apps/helpdesk").catch((e: unknown) => {
        // Only a holder of the app's legal right reads them: anybody else sees no card.
        if (e instanceof DeskError && (e.status === 403 || e.status === 404)) return null;
        throw e;
      });
      if (doc === null) return null;
      const needs = record(record(record(doc)["data"])["needs"]);
      return { missing: list(needs["missing"]).map(String), identityMissing: needs["identityMissing"] === true, importFailed: needs["importFailed"] === true };
    },

    async report(from, to) {
      return reportOf(data(await send("GET", deskPath(`/reports?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`))));
    },
  };
}
