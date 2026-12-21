/**
 * The desk's setup and reports in the sample: Hearth's setup rows at the
 * sample's clock, changed on this page only (nothing is sent). It holds to
 * the server's rules: held mail only for the release right, a spam hold the
 * only one that takes "Always allow", the setup only for the desk admin, the
 * reports counted by the server's own code (`desk-core`) and the workload
 * only while its switch is on.
 */
import * as desk from "../desk-core/index.ts";
import { clipSpans, explainDays, pausedSpans } from "./clock-explain.ts";
import sample from "./desk-sample.json" with { type: "json" };
import { DeskError, LostReply, isPriority, type DeskRight, type Priority } from "./port.ts";
import type { DeskSetupData } from "./setup-data.ts";
import type {
  AllowedLine,
  ClockExplained,
  ComponentState,
  DeskSettings,
  HeldPage,
  HoursView,
  Incident,
  InboxRow,
  Report,
  RuleRow,
  SetupPort,
  StatusComponent,
  Weekday,
} from "./setup-port.ts";
import { TICKET_PREFIX } from "../ticket-code.ts";

const WEEKDAYS: readonly Weekday[] = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const PRIORITIES: readonly Priority[] = ["urgent", "high", "normal", "low"];
const OPEN = ["new", "open", "waiting", "on_hold"];
const DAY = 86_400_000;

export interface SetupSampleOptions {
  viewer?: string;
  offline?: boolean;
  /** Holiday calendars isn't installed: its closed days are left out. */
  noAddon?: boolean;
  /** A skin package is worn: by the help centre's own choice, or set by the server. */
  worn?: "worn" | "server";
}

/** The setup rows, read when a setup screen first opens. */
let loaded: Promise<DeskSetupData> | null = null;
const setupData = (): Promise<DeskSetupData> => (loaded ??= import("./desk-setup.json").then((m) => m.default as unknown as DeskSetupData));

export function sampleSetupPort(options: SetupSampleOptions = {}): SetupPort {
  const agent = sample.agents.find((a) => a.id === (options.viewer ?? "tunde")) ?? sample.agents[0]!;
  const role = (sample.roles as Record<string, { rights: string[] }>)[agent.role] ?? { rights: [] };
  const can = (right: DeskRight): boolean => role.rights.includes(right);
  const now = Date.parse(sample.now);
  let copy: DeskSetupData | null = null;
  let made = 0;
  const settings: DeskSettings = {
    id: "1",
    deskName: "Support",
    businessName: sample.business,
    businessEmail: "help@hearth.example",
    perPerson: false,
    closeAfterDays: 7,
    reopenDays: 7,
    unconfirmedDays: 14,
    atRiskShare: 25,
    ratingsOn: true,
    // Hearth's own choice; a new install starts with it off.
    statusOn: true,
    kbOn: true,
    webFormOn: true,
    stateNames: {},
    accessibility: null,
    accessibilityAt: null,
    look: { look: "hearth", accent: null, accentDark: null, shape: null, headingFace: null, textFace: null, logo: null, announcement: { text: "", link: null, linkLabel: null }, announcements: {} },
  };

  const data = async (): Promise<DeskSetupData> => {
    if (options.offline === true) throw new LostReply();
    copy ??= structuredClone(await setupData());
    return copy;
  };
  const need = (right: DeskRight): void => {
    if (!can(right)) throw new DeskError(403, right === "release" ? "NO_DESK_RELEASE_ACCESS" : right === "reports" ? "NO_DESK_REPORTS_ACCESS" : "FORBIDDEN");
  };
  const ticketOf = (code: string) => sample.tickets.find((t) => t.code === code.trim().toUpperCase()) ?? null;
  // The server's reach: an agent their teams' tickets and any handed to them, a desk admin every one, somebody who works none no ticket.
  const works = (role as { works?: boolean }).works !== false;
  const reaches = (t: { teamId: string | null; assigneeId: string | null }): boolean => works && (agent.role === "admin" || (t.teamId !== null && agent.teams.includes(t.teamId)) || t.assigneeId === agent.id);
  const nextId = (prefix: string): string => `${prefix}-live-${String(++made)}`;
  // Held mail as the server shows it: a mail on a ticket to whoever reaches the ticket, one on none to whoever reaches its inbox.
  const seesAll = agent.role === "admin";
  const reachesHeld = (h: { ticket: string | null; inbox: string | null }): boolean => {
    if (seesAll) return true;
    if (h.ticket !== null) {
      const t = ticketOf(h.ticket);
      return t !== null && reaches(t);
    }
    return h.inbox !== null && sample.tickets.some((t) => t.inboxId === h.inbox && reaches(t));
  };
  /** Whether a held mail's sender is somebody other than the ticket's own address. */
  const notTheirs = (h: { ticket: string | null; address: string | null; reason: string }): boolean => {
    const t = h.ticket === null ? null : ticketOf(h.ticket);
    if (t === null) return false;
    return h.reason === "different-sender" || h.reason === "from-cc" || (h.address ?? "").toLowerCase() !== (t.email ?? "").toLowerCase();
  };
  const hoursOf = (d: DeskSetupData, id: string): HoursView => {
    const set = d.hours.find((h) => h.id === id);
    if (set === undefined) throw new DeskError(404, "NOT_FOUND");
    const week = Object.fromEntries(WEEKDAYS.map((w) => [w, d.spans.filter((s) => s.hoursId === id && s.weekday === w).map((s) => ({ id: s.id, starts: s.starts, ends: s.ends })).sort((a, b) => a.starts.localeCompare(b.starts))])) as HoursView["week"];
    return { id, name: set.name, zone: set.zone, week };
  };
  const closedOf = (d: DeskSetupData, hoursId: string) => d.closed.filter((c) => c.hoursId === hoursId && (options.noAddon !== true || c.source !== "holiday-calendars"));
  const ruleOf = (r: DeskSetupData["rules"][number]): RuleRow => ({ ...r, when: r.when.map((c) => ({ field: c.field, op: c.op as RuleRow["when"][number]["op"], value: c.value })), priority: isPriority(r.priority) ? r.priority : null });

  return {
    async inboxes() {
      return (await data()).inboxes.map((i): InboxRow => ({ ...i, priority: isPriority(i.priority) ? i.priority : "normal" }));
    },
    async held(): Promise<HeldPage> {
      need("release");
      const d = await data();
      const waiting = d.held.filter((h) => h.state === "held" && reachesHeld(h));
      return {
        count: waiting.length,
        lines: waiting.map((h) => ({
          id: h.id,
          reason: h.reason,
          ticketId: h.ticket,
          ticketCode: h.ticket,
          subject: h.subject,
          address: h.address,
          body: h.body,
          senderTrust: h.senderTrust === "pass" || h.senderTrust === "unknown" || h.senderTrust === "fail" ? h.senderTrust : null,
          receivedAt: h.receivedAt,
          marked: false,
        })),
        decided: can("settings")
          ? d.held
              .filter((h) => h.state !== "held")
              .map((h) => ({ id: h.id, subject: h.subject, address: h.address, state: h.state as "released" | "blocked" | "allowed", decidedBy: h.decidedBy, decidedAt: h.decidedAt }))
              .sort((a, b) => (b.decidedAt ?? "").localeCompare(a.decidedAt ?? ""))
          : [],
      };
    },
    async release(id, input) {
      need("release");
      const d = await data();
      const h = d.held.find((x) => x.id === id && x.state === "held");
      if (h === undefined || !reachesHeld(h)) throw new DeskError(404, "NOT_FOUND");
      if (input.always === true && h.reason !== "spam") throw new DeskError(422, "DESK_ALLOW_SPAM_ONLY");
      // A mail whose sender isn't the ticket's is the customer's only when the person says so, whatever it was held for.
      const different = notTheirs(h);
      if (input.as === "message" && different && input.confirm !== true) throw new DeskError(409, "DESK_HELD_CONFIRM");
      const as = input.as;
      h.state = input.always === true ? "allowed" : "released";
      h.decidedBy = agent.userId;
      h.decidedAt = new Date(now).toISOString();
      const created = as === "new" || h.ticket === null;
      return { ticketId: created ? `${TICKET_PREFIX}${String(3600 + made++)}` : h.ticket!, created, as, allowed: input.always === true };
    },
    async block(id) {
      need("release");
      const h = (await data()).held.find((x) => x.id === id && x.state === "held");
      if (h === undefined || !reachesHeld(h)) throw new DeskError(404, "NOT_FOUND");
      h.state = "blocked";
      h.decidedBy = agent.userId;
      h.decidedAt = new Date(now).toISOString();
    },
    async allowed() {
      need("release");
      return (await data()).held.filter((h) => h.state === "allowed").map((h): AllowedLine => ({ id: h.id, address: h.address, ticketId: h.ticket, decidedBy: h.decidedBy, decidedAt: h.decidedAt }));
    },
    async stopAllowing(id) {
      need("release");
      const h = (await data()).held.find((x) => x.id === id && x.state === "allowed");
      if (h !== undefined) h.state = "released";
    },

    async rules() {
      return (await data()).rules.map(ruleOf).sort((a, b) => a.position - b.position);
    },
    async saveRule(id, input) {
      need("settings");
      const d = await data();
      if (id === null) {
        const row = { ...input, id: nextId("rule"), position: input.position ?? d.rules.length + 1 };
        d.rules.push(row);
        return ruleOf(row);
      }
      const row = d.rules.find((r) => r.id === id);
      if (row === undefined) throw new DeskError(404, "NOT_FOUND");
      Object.assign(row, input);
      return ruleOf(row);
    },
    async reorderRules(ids) {
      need("settings");
      const d = await data();
      for (const [i, id] of ids.entries()) {
        const row = d.rules.find((r) => r.id === id);
        if (row !== undefined) row.position = i + 1;
      }
    },
    async setRuleOn(id, on) {
      need("settings");
      const row = (await data()).rules.find((r) => r.id === id);
      if (row !== undefined) row.active = on;
    },
    async testRules(code) {
      const d = await data();
      const t = ticketOf(code);
      if (t === null) return null;
      const inbox = d.inboxes.find((i) => i.id === t.inboxId);
      const routed = desk.routeTicket(
        d.rules.map((r) => ({ id: r.id, position: r.position, active: r.active, when_match: r.when, then_team_id: r.team, then_assignee_id: r.assignee, then_spread: r.spread, then_priority: r.priority, then_tag_id: r.tag })),
        { inbox: t.inboxId, topic: t.topicId, team: inbox?.teamId ?? null, assignee: null, priority: inbox?.priority ?? t.priority, source: t.source, subject: t.subject, from: t.email?.toLowerCase() ?? null, columns: { product_id: t.productId } },
      );
      return { code: t.code, team: routed.team, assignee: routed.assignee, spread: routed.spread, priority: routed.priority, tags: routed.tags, matched: routed.matched, skipped: routed.skipped };
    },

    async targets() {
      return (await data()).targets.map((t) => ({ ...t, priority: isPriority(t.priority) ? t.priority : "normal" })).sort((a, b) => PRIORITIES.indexOf(a.priority) - PRIORITIES.indexOf(b.priority));
    },
    async saveTargets(next) {
      need("settings");
      const d = await data();
      for (const t of next) {
        const row = d.targets.find((x) => x.id === t.id);
        if (row !== undefined) Object.assign(row, { first: t.first, next: t.next, resolution: t.resolution });
      }
    },
    async hoursSets() {
      const d = await data();
      return d.hours
        .map((h) => ({ ...h, teams: Object.entries(d.teamHours).filter(([team, id]) => id === h.id && team !== "support").map(([team]) => team) }))
        .sort((a, b) => Number(b.teams.length > 0) - Number(a.teams.length > 0));
    },
    async hours(id) {
      return hoursOf(await data(), id);
    },
    async saveDay(hoursId, day, spans) {
      need("settings");
      const d = await data();
      d.spans = d.spans.filter((s) => !(s.hoursId === hoursId && s.weekday === day));
      for (const s of spans) d.spans.push({ id: nextId("span"), hoursId, weekday: day, starts: s.starts, ends: s.ends });
    },
    async closedDays(hoursId) {
      const today = new Date(now).toISOString().slice(0, 10);
      const all = closedOf(await data(), hoursId)
        .filter((c) => c.day >= today)
        .sort((a, b) => a.day.localeCompare(b.day));
      return { lines: all.slice(0, 50).map((c) => ({ id: c.id, day: c.day, name: c.name, source: c.source === "holiday-calendars" ? "holiday-calendars" : "typed" })), more: all.length > 50 };
    },
    async addClosedDay(hoursId, day, name) {
      need("settings");
      const row = { id: nextId("closed"), hoursId, day, name: name.trim(), source: "typed" };
      (await data()).closed.push(row);
      return { id: row.id, day, name: row.name, source: "typed" };
    },
    async removeClosedDay(id) {
      need("settings");
      const d = await data();
      d.closed = d.closed.filter((c) => c.id !== id);
    },
    async holidayCalendars() {
      return options.noAddon !== true;
    },
    async explainClock(code, clock): Promise<ClockExplained | null> {
      const d = await data();
      const t = ticketOf(code);
      if (t === null || !reaches(t)) return null;
      const round = d.rounds.filter((r) => r[0] === t.code && r[2] === clock).sort((a, b) => b[10] - a[10])[0];
      if (round === undefined) return null;
      const hoursId = d.teamHours[round[1] ?? t.teamId ?? "support"] ?? "hours";
      // A data-protection request runs on its calendar month: waiting never pauses it.
      const privacy = round[3] === "calendar" && clock === "resolution";
      const waits = privacy ? [] : pausedSpans(d.moves.filter((m) => m[0] === t.code).map((m) => ({ kind: "state", from: m[1], to: m[2], at: Date.parse(m[3]) })));
      const startedAt = Date.parse(round[6]);
      const stoppedAt = round[7] === null ? null : Date.parse(round[7]);
      const paused = clipSpans(waits, startedAt, stoppedAt);
      const { days, used } = explainDays(
        { zone: d.hours.find((h) => h.id === hoursId)?.zone ?? "UTC", spans: d.spans.filter((s) => s.hoursId === hoursId), closed: closedOf(d, hoursId).map((c) => ({ day: c.day, name: c.name })) },
        { basis: round[3], startedAt, stoppedAt, paused },
        now,
      );
      const outcome = round[9];
      return {
        code: t.code,
        subject: t.subject,
        clock,
        basis: round[3],
        target: round[4],
        days,
        used,
        outcome: outcome === "met" || outcome === "missed" || outcome === "void" ? outcome : round[8] === null ? "paused" : "running",
        stoppedAt: round[7],
        paused: paused.map(([a, b]) => ({ from: new Date(a).toISOString(), to: b === null ? null : new Date(b).toISOString() })),
      };
    },

    async status() {
      const d = await data();
      return {
        on: settings.statusOn,
        components: d.components.map((c): StatusComponent => ({ ...c, state: c.state as ComponentState })).sort((a, b) => a.position - b.position),
        incidents: d.incidents
          .map((i): Incident => ({ ...i, state: i.state as Incident["state"], impact: i.impact as Incident["impact"], updates: d.updates.filter((u) => u.incidentId === i.id).sort((a, b) => (b.postedAt ?? "").localeCompare(a.postedAt ?? "")) }))
          .sort((a, b) => (b.startedAt ?? "").localeCompare(a.startedAt ?? "")),
      };
    },
    async setComponents(states) {
      need("settings");
      const d = await data();
      for (const [id, state] of Object.entries(states)) {
        const c = d.components.find((x) => x.id === id);
        if (c !== undefined) c.state = state;
      }
    },
    async postIncident(input) {
      need("settings");
      const d = await data();
      const at = new Date(now).toISOString();
      const row = { id: nextId("incident"), title: input.title.trim(), state: "investigating", impact: input.impact, componentId: input.componentId, startedAt: at, resolvedAt: null, published: true };
      d.incidents.push(row);
      const update = { id: nextId("update"), incidentId: row.id, body: input.body.trim(), postedAt: at, published: true };
      d.updates.push(update);
      return { ...row, state: "investigating", updates: [update] };
    },
    async postUpdate(incidentId, input) {
      need("settings");
      const d = await data();
      const i = d.incidents.find((x) => x.id === incidentId);
      if (i === undefined) throw new DeskError(404, "NOT_FOUND");
      const at = new Date(now).toISOString();
      i.state = input.state;
      if (input.state === "resolved") i.resolvedAt = at;
      if (input.body.trim() !== "") d.updates.push({ id: nextId("update"), incidentId, body: input.body.trim(), postedAt: at, published: true });
    },

    async people() {
      const d = await data();
      return {
        people: [...sample.agents]
          .sort((a, b) => a.name.localeCompare(b.name))
          .map((a) => ({ agentId: a.id, userId: a.userId, name: a.name, active: a.active, teams: d.members.filter((m) => m.agentId === a.id).map((m) => ({ teamId: m.teamId, lead: m.lead })) })),
        teams: sample.teams.map((t) => ({ id: t.id, name: t.name, active: true, hoursId: d.teamHours[t.id] ?? null })),
      };
    },
    async setPerson(agentId, patch) {
      need("settings");
      const d = await data();
      if (patch.teams !== undefined) d.members = [...d.members.filter((m) => m.agentId !== agentId), ...patch.teams.map((t) => ({ agentId, teamId: t.teamId, lead: t.lead }))];
    },

    async settings() {
      await data();
      return structuredClone(settings);
    },
    async saveSettings(patch) {
      need("settings");
      await data();
      const { look, ...rest } = patch;
      Object.assign(settings, rest);
      if (patch.accessibility !== undefined) settings.accessibilityAt = new Date(now).toISOString();
      if (look !== undefined) Object.assign(settings.look, look);
      return structuredClone(settings);
    },
    async worn() {
      return options.worn === undefined ? { state: "none", name: null, manage: false } : { state: options.worn, name: "Northwind", manage: can("settings") };
    },

    async legalNeeds() {
      // Hearth wrote its privacy notice and not yet its legal notice: the card shows one line.
      return can("settings") ? { missing: ["legal_notice"] } : null;
    },

    async report(fromIso, toIso): Promise<Report> {
      need("reports");
      const d = await data();
      const from = Date.parse(fromIso);
      const to = Date.parse(toIso);
      // As the server counts: a request still waiting to be confirmed is in no figure.
      const tickets = sample.tickets.filter((t) => t.mergedInto === null && (t.unconfirmedUntil ?? null) === null).map((t) => ({ id: t.code, team: t.teamId, topic: t.topicId, createdAt: Date.parse(t.createdAt) }));
      const rounds = d.rounds.map((r) => ({ ticket: r[0], team: r[1], name: r[2], basis: r[3], target: r[4], used: r[5], stoppedAt: r[7] === null ? null : Date.parse(r[7]), outcome: (r[9] ?? "running") as "running" | "met" | "missed" | "void" }));
      const ratings = d.ratings.map((r) => ({ ticket: r[0], score: r[1], at: Date.parse(r[2]) }));
      const facts = { tickets, rounds, ratings };
      const window = { from, to };
      const weeks = desk.windowsBack(to, 8, 7);
      const teams = sample.teams.map((t) => ({ id: t.id, name: t.name, active: sample.agents.filter((a) => a.active && a.teams.includes(t.id)).length }));
      const byTeam = desk.byTeam(facts, teams, window);
      const topicName = new Map(sample.topics.map((x) => [x.id, x.name]));
      const iso = (at: number) => new Date(at).toISOString();
      return {
        from: iso(from),
        to: iso(to),
        figures: desk.reportPart(facts, window),
        weeks: desk.createdAndSolved(facts, weeks).map((w) => ({ ...w, from: iso(w.from), to: iso(w.to) })),
        byTopic: desk.byTopic(tickets, window, (x) => topicName.get(x) ?? x).map((x) => ({ topic: x.topic, name: topicName.get(x.topic) ?? x.topic, count: x.count })),
        byTeam,
        teamsWithheld: teams.length - byTeam.length,
        describesIndividuals: desk.describesIndividuals(sample.agents.filter((a) => a.active).length),
        workload: settings.perPerson
          ? [...sample.agents]
              .filter((a) => a.active && a.teams.length > 0)
              .sort((a, b) => a.name.localeCompare(b.name))
              .map((a) => ({ agent: a.id, name: a.name, open: sample.tickets.filter((t) => t.assigneeId === a.id && OPEN.includes(t.state) && t.mergedInto === null).length }))
          : null,
      };
    },
  };
}

/** The window a report tab reads: the last 7, 30 or 90 days up to now. */
export const windowOf = (now: number, days: number): { from: string; to: string } => ({ from: new Date(now - days * DAY).toISOString(), to: new Date(now).toISOString() });
