/**
 * THE DESK'S SAMPLE: the part of Hearth's sample the staff queue reads.
 *
 * Cut from the sample bundle (`seeds/helpdesk.sample.json`) and the world it
 * is made from (`src/sample/hearth-world.json`, for the people's full names,
 * tiles and roles) by one pure function, and written beside the screens as
 * `desk-sample.json` by `npm run sample`; a test holds the file to the bundle.
 *
 * Each ticket carries its band and its deciding clock read at the sample's
 * clock, the way the server reads them: the band from the ticket's stamps, the
 * clock from its live rounds on Hearth's working calendar, with the engine's
 * own clock (`../desk-core/`).
 */
import * as desk from "../desk-core/index.ts";
import { initialsOf, tintOf } from "./tiles.ts";
import type { Agent, Band, DeskRight, DeskState, LineClock, Named, Priority, SavedReply, TicketEvent, TicketView } from "./port.ts";
import { readClocks, waitsForAddress, type ClockRow } from "./ticket-read.ts";

type Doc = Record<string, unknown>;
interface Bundle {
  tables: { ref: string; rows: Doc[] }[];
}

/** The sample's clock: Tuesday 17 November 2026, 10:40 in Bristol (GMT). */
export const DESK_SAMPLE_NOW = "2026-11-17T10:40:00.000Z";

/** The most of a ticket's first words a line carries, as the server cuts them. */
export const SNIPPET_CHARS = 160;

export interface SampleRole {
  name: string;
  rights: DeskRight[];
  /** Whether the role works tickets (reply, note, take). */
  works: boolean;
}

export interface SampleAgent extends Agent {
  /** The person the sample signs in as. */
  person: string;
  role: string;
}

export interface SampleTicket {
  id: string;
  code: string;
  subject: string;
  name: string | null;
  email: string | null;
  snippet: string;
  state: DeskState;
  priority: Priority;
  priorityRank: number;
  teamId: string | null;
  assigneeId: string | null;
  topicId: string | null;
  inboxId: string | null;
  productId: string | null;
  customerId: string | null;
  source: string | null;
  addressState: string | null;
  createdAt: string;
  updatedAt: string | null;
  dueAt: string | null;
  unconfirmedUntil: string | null;
  mergedInto: string | null;
  linkStopped: boolean;
  /** When a person marked it as spam on this page (the sample ships none). */
  spamAt?: string | null;
  band: Band;
  clock: LineClock | null;
  tags: string[];
}

export interface DeskSample {
  now: string;
  zone: string;
  business: string;
  roles: Record<string, SampleRole>;
  agents: SampleAgent[];
  teams: Named[];
  inboxes: Named[];
  topics: Named[];
  tags: Named[];
  products: Named[];
  customers: Named[];
  tickets: SampleTicket[];
  savedReplies: (SavedReply & { owner: string | null })[];
}

/** Each ticket's whole thread, read at the sample's clock: `desk-threads.json`, loaded when a ticket opens. */
export interface DeskThreads {
  /** By ticket code. `past` lists every other ticket of the customer; the port keeps those the viewer reaches. */
  tickets: Record<string, TicketView>;
}

const refOf = (v: unknown): string | null => (v !== null && typeof v === "object" && "@ref" in v ? String((v as { "@ref": unknown })["@ref"]) : null);
/** A row's id in the sample: its label without the table (`team:care` → `care`); a ticket is known by its code. */
const idOf = (label: unknown): string => {
  const text = String(label ?? "");
  const at = text.indexOf(":");
  return at === -1 ? text : text.slice(at + 1);
};
const refId = (v: unknown): string | null => {
  const ref = refOf(v);
  return ref === null ? null : idOf(ref);
};
const text = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);
const ms = (v: unknown): number | null => (typeof v === "string" ? Date.parse(v) : null);

/** What each of the world's roles holds on the desk, as `src/manifest/roles.ts` grants it. */
const ROLES: Record<string, SampleRole> = {
  agent: { name: "Agent", rights: [], works: true },
  lead: { name: "Team lead", rights: ["assign", "merge", "release", "macros", "reports"], works: true },
  editor: { name: "Knowledge editor", rights: [], works: false },
  admin: { name: "Desk admin", rights: ["assign", "merge", "release", "macros", "reports", "settings"], works: true },
};

const URGENCY: Record<Band, number> = { missed: 0, at_risk: 1, ok: 2, paused: 3 };

export function deskSampleOf(bundle: Bundle, world: Doc): DeskSample {
  const rows = (ref: string): Doc[] => bundle.tables.find((t) => t.ref === ref)?.rows ?? [];
  const now = Date.parse(DESK_SAMPLE_NOW);
  const hours = rows("hours")[0] ?? {};
  const zone = text(hours["time_zone"]) ?? "Europe/London";
  const calendar = desk.workingCalendar({
    zone,
    week: desk.weekFromSpans(rows("hour_spans").map((s) => ({ weekday: s["weekday"], starts: s["starts"], ends: s["ends"] }))),
    closed: rows("closed_days").map((d) => String(d["day"])),
  });

  const staff = new Map(((world["STAFF"] as Doc[]) ?? []).map((s) => [String(s["id"]), s]));
  const members = rows("team_members");
  const agents: SampleAgent[] = rows("agents").map((a, index) => {
    const id = idOf(a["@label"]);
    const s = staff.get(id) ?? {};
    return {
      id,
      name: text(s["name"]) ?? String(a["name"]),
      initials: text(s["initials"]) ?? initialsOf(String(a["name"])),
      tint: tintOf(index),
      active: a["active"] === true,
      teams: members.filter((m) => refId(m["agent_id"]) === id).map((m) => refId(m["team_id"])!),
      person: String((a["user_id"] as Doc | undefined)?.["@person"] ?? id),
      userId: String((a["user_id"] as Doc | undefined)?.["@person"] ?? id),
      role: text(s["role"]) ?? "agent",
    };
  });
  const named = (ref: string): Named[] => rows(ref).map((r) => ({ id: idOf(r["@label"]), name: String(r["name"]) }));

  // Each ticket's live rounds, read at the sample's clock.
  const rounds = new Map<string, LineClock[]>();
  for (const c of rows("ticket_clocks")) {
    if (c["stopped_at"] !== null && c["stopped_at"] !== undefined) continue;
    const round: desk.DeskClockRound = {
      basis: c["basis"] === "calendar" ? "calendar" : "business",
      target: Number(c["target_min"]),
      used: Number(c["used_min"]),
      runningSince: ms(c["running_since"]),
      missAt: ms(c["miss_at"]),
      stoppedAt: null,
      outcome: null,
    };
    const reading = desk.readRound(calendar, round, now);
    if (reading.band !== "missed" && reading.band !== "at_risk" && reading.band !== "ok" && reading.band !== "paused") continue;
    const ticket = refId(c["ticket_id"])!;
    const list = rounds.get(ticket) ?? [];
    list.push({
      name: c["name"] as LineClock["name"],
      basis: round.basis,
      band: reading.band,
      target: round.target,
      left: reading.left,
      dueAt: reading.dueAt === null ? null : new Date(reading.dueAt).toISOString(),
      noHours: reading.noHours,
    });
    rounds.set(ticket, list);
  }
  const deciding = (ticket: string): LineClock | null =>
    (rounds.get(ticket) ?? []).reduce<LineClock | null>((held, clock) => (held === null || URGENCY[clock.band] < URGENCY[held.band] || (URGENCY[clock.band] === URGENCY[held.band] && clock.left < held.left) ? clock : held), null);

  const tagsOf = new Map<string, string[]>();
  for (const tt of rows("ticket_tags")) {
    const ticket = refId(tt["ticket_id"])!;
    tagsOf.set(ticket, [...(tagsOf.get(ticket) ?? []), refId(tt["tag_id"])!]);
  }

  const tickets: SampleTicket[] = rows("tickets").map((t) => {
    const id = idOf(t["@label"]);
    const body = String(t["body"] ?? "");
    const miss = ms(t["sla_miss_at"]);
    const risk = ms(t["sla_risk_at"]);
    // The band as the server's queue reads it from the stamps; a chat's ticket nobody has asked to confirm sorts with the running ones.
    const band: Band =
      miss !== null && miss <= now ? "missed" : risk !== null && risk <= now ? "at_risk" : t["sla_running"] === true || (t["source"] === "chat" && t["address_state"] === "unverified") ? "ok" : "paused";
    return {
      id,
      code: String(t["code"]),
      subject: String(t["subject"] ?? ""),
      name: text(t["name"]),
      email: text(t["email"]),
      snippet: body.length > SNIPPET_CHARS ? `${body.slice(0, SNIPPET_CHARS).trimEnd()}…` : body,
      state: t["state"] as DeskState,
      priority: t["priority"] as Priority,
      priorityRank: Number(t["priority_rank"] ?? 2),
      teamId: refId(t["team_id"]),
      assigneeId: refId(t["assignee_id"]),
      topicId: refId(t["topic_id"]),
      // The desk's own first inbox is made at install (`@ref: inbox`): the world names it Support.
      inboxId: refOf(t["inbox_id"]) === "inbox" ? "support" : refId(t["inbox_id"]),
      productId: refId(t["product_id"]),
      customerId: refId(t["customer_id"]),
      source: text(t["source"]),
      addressState: text(t["address_state"]),
      createdAt: String(t["created_at"]),
      updatedAt: text(t["updated_at"]),
      dueAt: text(t["sla_due_at"]),
      unconfirmedUntil: text(t["unconfirmed_until"]),
      mergedInto: refId(t["merged_into"]),
      linkStopped: t["link_stopped"] === true,
      band,
      clock: deciding(id),
      tags: tagsOf.get(id) ?? [],
    };
  });

  return {
    now: DESK_SAMPLE_NOW,
    zone,
    business: text((world["COMPANY"] as Doc | undefined)?.["name"]) ?? "Hearth",
    roles: ROLES,
    agents,
    // The install seeds a "Support" team for its first inbox; the server lists it beside the sample's own.
    teams: [...named("teams"), { id: "support", name: "Support" }],
    inboxes: ((world["INBOXES"] as Doc[]) ?? []).map((i) => ({ id: String(i["id"]), name: String(i["name"]) })),
    topics: named("topics"),
    tags: named("tags"),
    products: named("products"),
    customers: rows("customers").map((c) => ({ id: idOf(c["@label"]), name: String(c["name"]) })),
    tickets,
    savedReplies: rows("macros").map((m, index) => ({
      id: idOf(m["@label"] ?? `macro:${String(index + 1)}`),
      name: String(m["name"]),
      scope: m["scope"] === "personal" ? "personal" : "shared",
      body: String(m["body"] ?? ""),
      owner: personOf(m["owner_user_id"]),
      actions: { state: text(m["set_state"]), priority: text(m["set_priority"]), assignee: refId(m["set_assignee_id"]), team: refId(m["set_team_id"]), tag: refId(m["add_tag_id"]) },
    })),
  };
}

const personOf = (v: unknown): string | null => (v !== null && typeof v === "object" && "@person" in v ? String((v as { "@person": unknown })["@person"]) : null);

export function deskThreadsOf(bundle: Bundle): DeskThreads {
  const rows = (ref: string): Doc[] => bundle.tables.find((t) => t.ref === ref)?.rows ?? [];
  const now = Date.parse(DESK_SAMPLE_NOW);
  const hours = rows("hours")[0] ?? {};
  const calendar = desk.workingCalendar({
    zone: text(hours["time_zone"]) ?? "Europe/London",
    week: desk.weekFromSpans(rows("hour_spans").map((s) => ({ weekday: s["weekday"], starts: s["starts"], ends: s["ends"] }))),
    closed: rows("closed_days").map((d) => String(d["day"])),
  });
  // A person of the world is known on the desk by their agent row.
  const agentOfPerson = new Map(rows("agents").map((a) => [personOf(a["user_id"]) ?? idOf(a["@label"]), idOf(a["@label"])]));
  const group = (ref: string): Map<string, Doc[]> => {
    const map = new Map<string, Doc[]>();
    for (const r of rows(ref)) {
      const ticket = refId(r["ticket_id"]);
      if (ticket === null) continue;
      map.set(ticket, [...(map.get(ticket) ?? []), r]);
    }
    return map;
  };
  const messages = group("ticket_messages");
  const notes = group("ticket_notes");
  const events = group("ticket_events");
  const clocks = group("ticket_clocks");
  const people = group("ticket_people");
  const tags = group("ticket_tags");
  const chat = group("ticket_chat_lines");
  const customers = new Map(rows("customers").map((c) => [idOf(c["@label"]), c]));
  const emails = new Map<string, Doc[]>();
  for (const e of rows("customer_emails")) {
    const c = refId(e["customer_id"])!;
    emails.set(c, [...(emails.get(c) ?? []), e]);
  }
  const tickets = rows("tickets");
  const byCustomer = new Map<string, Doc[]>();
  for (const t of tickets) {
    const c = refId(t["customer_id"]);
    if (c !== null) byCustomer.set(c, [...(byCustomer.get(c) ?? []), t]);
  }

  const out: Record<string, TicketView> = {};
  for (const t of tickets) {
    const id = idOf(t["@label"]);
    const customerId = refId(t["customer_id"]);
    const customer = customerId === null ? undefined : customers.get(customerId);
    const head = {
      id,
      code: String(t["code"]),
      subject: String(t["subject"] ?? ""),
      name: text(t["name"]),
      email: text(t["email"]),
      state: t["state"] as DeskState,
      priority: t["priority"] as Priority,
      teamId: refId(t["team_id"]),
      assigneeId: refId(t["assignee_id"]),
      inboxId: refOf(t["inbox_id"]) === "inbox" ? "support" : refId(t["inbox_id"]),
      topicId: refId(t["topic_id"]),
      productId: refId(t["product_id"]),
      orderRef: text(t["order_ref"]),
      serial: text(t["serial"]),
      source: text(t["source"]),
      addressState: text(t["address_state"]),
      customerId,
      threadVersion: Number(t["thread_version"] ?? 0),
      mergedInto: refId(t["merged_into"]) === null ? null : { id: refId(t["merged_into"])!, code: refId(t["merged_into"])! },
      spamAt: null,
      followUpOf: refId(t["follow_up_of"]) === null ? null : { id: refId(t["follow_up_of"])!, code: refId(t["follow_up_of"])! },
      createdAt: String(t["created_at"]),
      linkStopped: t["link_stopped"] === true,
    };
    const clockRows: ClockRow[] = (clocks.get(id) ?? []).map((c) => ({
      name: c["name"] as ClockRow["name"],
      round: Number(c["round"] ?? 1),
      basis: c["basis"] === "calendar" ? "calendar" : "business",
      target: Number(c["target_min"]),
      used: Number(c["used_min"] ?? 0),
      runningSince: text(c["running_since"]),
      missAt: text(c["miss_at"]),
      stoppedAt: text(c["stopped_at"]),
      outcome: (text(c["outcome"]) as ClockRow["outcome"]) ?? null,
    }));
    out[head.code] = {
      ticket: head,
      messages: (messages.get(id) ?? []).map((m) => ({
        id: idOf(m["@label"]),
        side: m["side"] as TicketView["messages"][number]["side"],
        authorId: refId(m["author_id"]),
        body: String(m["body"] ?? ""),
        fullText: text(m["full_text"]),
        source: text(m["source"]),
        delivery: (text(m["delivery"]) as TicketView["messages"][number]["delivery"]) ?? null,
        thenState: (text(m["then_state"]) as DeskState | null) ?? null,
        createdAt: String(m["created_at"]),
        mergedFrom: refId(m["merged_from"]),
        files: [],
      })),
      notes: (notes.get(id) ?? []).map((n, index) => ({ id: `${id}-n${String(index + 1)}`, authorId: refId(n["author_id"]), body: String(n["body"] ?? ""), createdAt: String(n["created_at"]), mergedFrom: refId(n["merged_from"]), files: [] })),
      events: (events.get(id) ?? []).map((e, index): TicketEvent => {
        const data = (e["data"] as Doc | null) ?? {};
        const person = personOf(e["by_user_id"]);
        return {
          id: `${id}-e${String(index + 1)}`,
          kind: String(e["kind"]),
          byAgentId: person === null ? null : (agentOfPerson.get(person) ?? person),
          byCustomer: e["kind"] === "state" && data["why"] === "customer-reply",
          from: (text(e["from_state"]) as DeskState | null) ?? null,
          to: (text(e["to_state"]) as DeskState | null) ?? null,
          data: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, typeof v === "string" && agentOfPerson.has(v) ? agentOfPerson.get(v) : v])),
          at: String(e["at"]),
        };
      }),
      people: (people.get(id) ?? []).map((p, index) => ({ id: `${id}-p${String(index + 1)}`, address: String(p["address"]), name: text(p["name"]), state: p["state"] === "pending" ? "pending" : "kept", addedAt: String(p["added_at"]) })),
      tags: (tags.get(id) ?? []).map((g) => refId(g["tag_id"])!),
      chat: (chat.get(id) ?? []).map((c) => ({ id: String(c["chat_message_id"]), side: c["side"] === "agent" ? "agent" : c["side"] === "system" ? "system" : "visitor", body: String(c["body"] ?? ""), at: String(c["at"]) })),
      clocks: head.mergedInto === null ? readClocks(clockRows, calendar, now, waitsForAddress(head)) : [],
      customer:
        customer === undefined || customerId === null
          ? null
          : {
              id: customerId,
              name: String(customer["name"]),
              since: text(customer["created_at"]),
              language: text(customer["language"]),
              erased: text(customer["erased_at"]) !== null,
              emails: (emails.get(customerId) ?? []).map((e) => ({ address: String(e["address"]), confirmed: e["state"] === "confirmed" })),
            },
      past: (customerId === null ? [] : (byCustomer.get(customerId) ?? []))
        .filter((o) => o !== t)
        .sort((a, b) => String(b["created_at"]).localeCompare(String(a["created_at"])))
        .map((o) => ({ id: idOf(o["@label"]), code: String(o["code"]), subject: String(o["subject"] ?? ""), state: o["state"] as DeskState, createdAt: String(o["created_at"]) })),
      pastHidden: 0,
    };
  }
  return { tickets: out };
}
