/**
 * Hearth's sample: the one source of `seeds/helpdesk.sample.json`.
 *
 * The world is `hearth-world.json`, the rows of the plan's sample generator
 * (every figure the designs quote is worked from them, none typed again).
 * This module only turns its neutral rows into the sample format, with the
 * few rows the desk's designs add (`desk-extras.ts`).
 *
 * Dates are literal. Hearth's story is told as it stood on Tuesday 17
 * November 2026 at 10:40 in Bristol: every wall time below is that day's
 * London time, written as the instant it was.
 *
 * What a sample row may and may not carry:
 *  - The ticket and the tables kept with it go in by import, the one writer
 *    besides the desk door the engine lets through. They carry what a person
 *    typed and the moments the door would have stamped.
 *  - Nothing secret: no personal-link code, and no address or Message-ID key,
 *    which are keyed with the install's own secret. The desk door fills them.
 *  - The target clocks as the door would have counted them (`clocks.ts`):
 *    each round with the minutes it counted, and the ticket's stamps from its
 *    live rounds, so the queue and Reports read the story as told.
 *  - No attachment rows on tickets: a sample has no stored files to point
 *    them at. The one file it ships is the thermostat's manual, on the
 *    pairing article (`manual.ts`), which the add keeps in the Files library.
 *  - The starting rows stay the install's: the seeded inbox is Hearth's
 *    "Support" inbox and the seeded reply targets are Hearth's targets, so
 *    removing the sample never takes them away.
 */
import { readFileSync } from "node:fs";

import { sampleClocks } from "./clocks.ts";
import { withDeskExtras } from "./desk-extras.ts";
import { MANUAL_FILE, manualPdf, manualSha256 } from "./manual.ts";
import { TICKET_PREFIX } from "../ticket-code.ts";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type Row = Record<string, unknown>;
export interface SampleTable {
  ref: string;
  rows: Row[];
}

/** The generator's world, with the rows the desk's designs add (`desk-extras.ts`). */
export const WORLD = withDeskExtras(JSON.parse(readFileSync(new URL("./hearth-world.json", import.meta.url), "utf8"))) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const ref = (label: string) => ({ "@ref": label });
const person = (key: string | null | undefined) => (key ? { "@person": key } : null);
const agent = (key: string | null | undefined) => (key ? ref(`agent:${key}`) : null);
const ticket = (code: string | null | undefined) => (code ? ref(`ticket:${code}`) : null);
const customer = (id: number | null | undefined) => (id ? ref(`customer:${String(id)}`) : null);

function lastSunday(year: number, month: number): number {
  const last = new Date(Date.UTC(year, month + 1, 0));
  return last.getUTCDate() - last.getUTCDay();
}

/** A Bristol wall time as the instant it was. British Summer Time runs between 01:00 UTC on two last Sundays. */
export function londonToUtc(wall: string): string {
  const [day = "", time = "00:00"] = wall.split("T");
  const [y = 0, m = 1, d = 1] = day.split("-").map(Number);
  const [hour = 0, minute = 0] = time.split(":").map(Number);
  const asUtc = Date.UTC(y, m - 1, d, hour, minute);
  const inSummer = asUtc - 3_600_000;
  const summer = inSummer >= Date.UTC(y, 2, lastSunday(y, 2), 1) && inSummer < Date.UTC(y, 9, lastSunday(y, 9), 1);
  return new Date(summer ? inSummer : asUtc).toISOString();
}
const moment = (wall: string | null | undefined) => (wall ? londonToUtc(wall.length === 10 ? `${wall}T09:00` : wall) : null);
/** One of the world's wall times, or days, as the instant it was. */
export const instantOf = (wall: string) => Date.parse(moment(wall)!);
const plusDays = (wall: string, days: number) => new Date(Date.parse(londonToUtc(wall)) + days * 86_400_000).toISOString();

/** The people of Hearth's desk, made as staff members when the sample goes in, each with one of the app's roles. */
const ROLE_OF: Record<string, string> = { agent: "agent", lead: "lead", editor: "knowledge", admin: "admin" };
export const SAMPLE_PEOPLE = (WORLD["STAFF"] as Doc[]).map((s) => ({ key: s["id"] as string, name: s["name"] as string, email: s["signIn"] as string, role: ROLE_OF[s["role"] as string]! }));

const RANK: Record<string, number> = { urgent: 0, high: 1, normal: 2, low: 3 };
const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
const hhmm = (minutes: number) => `${String(Math.floor(minutes / 60) % 24).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
/** The seeded inbox is Hearth's "Support" inbox: the sample adds only the others. */
const inbox = (id: string | null | undefined) => (id ? ref(id === "support" ? "inbox" : `inbox:${id}`) : null);
/** A rule's condition as the desk reads it: a topic, an inbox or a team named by its row's key, never its word. */
function keyed(condition: Doc): Doc {
  const field = condition["field"];
  const one = field === "topic" ? (v: string) => ref(`topic:${v}`) : field === "inbox" ? inbox : field === "team" ? (v: string) => ref(`team:${v}`) : null;
  const value = condition["value"];
  if (one === null || value === undefined || value === null) return condition;
  return { ...condition, value: Array.isArray(value) ? (value as string[]).map(one) : one(value as string) };
}

/** The moments a ticket reached Solved and Closed, from its history. */
function moved(code: string, to: string): string | null {
  const events = (WORLD["EVENTS"] as Doc[]).filter((e) => e["ticket"] === code && e["kind"] === "state" && e["to"] === to);
  return events.length === 0 ? null : moment(events[events.length - 1]!["at"] as string);
}

// A mail that failed the sender check (spam among them) is held for that check.
const HELD_REASON: Record<string, string> = { different_sender: "different-sender", cc_reply: "from-cc", dmarc_fail: "sender-check", spam: "sender-check" };
/**
 * Why a state moved, in the words the server writes into the event's `data.why`
 * (`desk/state.ts`): a person's own move, a customer's reply reopening it, the
 * desk closing a solved request, or an agent's reply that did not arrive.
 */
function whyMoved(e: Doc): string {
  if (STAFF_KEYS.has(e["by"] as string)) return "agent";
  if (e["by"] === "customer") return "customer-reply";
  if (e["to"] === "closed") return "closed-after";
  if (e["from"] === "waiting" && e["to"] === "open") return "reply-undelivered";
  return "desk";
}

const EVENT_KIND: Record<string, string> = {
  created: "created",
  state: "state",
  assign: "assigned",
  cc_added: "cc",
  merged_in: "merged",
  merged_into: "merged",
  split_from: "split",
  split_to: "split",
  follow_up: "follow_up",
  released: "released",
  bounced: "bounced",
  confirmed: "confirmed",
  chat: "chat",
  transcript: "transcript",
  survey: "rating",
};
/** How far each ticket's address is proven, in the desk's words. */
const ADDRESS_STATE: Record<string, string> = { confirmed: "confirmed", pending: "pending", not_confirmed: "unverified" };
const STAFF_KEYS = new Set(SAMPLE_PEOPLE.map((p) => p.key));

/** Tickets in an order where one that names another (merged into it, a follow-up of it) comes after it. */
function earlierFirst(tickets: Doc[]): Doc[] {
  const byCode = new Map(tickets.map((t) => [t["code"] as string, t]));
  const out: Doc[] = [];
  const placed = new Set<string>();
  const place = (t: Doc) => {
    if (placed.has(t["code"] as string)) return;
    placed.add(t["code"] as string);
    for (const other of [t["mergedInto"], t["followUpOf"]]) if (typeof other === "string" && byCode.has(other)) place(byCode.get(other)!);
    out.push(t);
  };
  tickets.forEach(place);
  return out;
}

export function sampleTables(): SampleTable[] {
  const w = WORLD;
  const tickets = w["TICKETS"] as Doc[];
  const byCode = new Map(tickets.map((t) => [t["code"] as string, t]));
  const chatLine = (m: Doc) => m["chat"] !== null && m["chat"] !== undefined;
  const messages = (w["MESSAGES"] as Doc[]).filter((m) => !chatLine(m));
  // An agent's last reply on a ticket that waits, is on hold or was solved by it carries that state, as the composer's
  // "Send and set" does (taken once the mail was accepted).
  const stateOf = new Map(tickets.map((t) => [t["code"] as string, t["state"] as string]));
  const lastReply = new Map<string, Doc>();
  for (const m of messages) if (m["side"] === "agent") lastReply.set(m["ticket"] as string, m);
  const thenState = (m: Doc): string | null => {
    if (lastReply.get(m["ticket"] as string) !== m) return null;
    const state = stateOf.get(m["ticket"] as string);
    return state === "waiting" || state === "on_hold" || state === "solved" ? state : state === "closed" ? "solved" : null;
  };
  const lead = new Map((w["TEAMS"] as Doc[]).map((t) => [t["id"] as string, t["lead"] as string]));
  const custLang = new Map((w["CUSTOMERS"] as Doc[]).map((c) => [c["id"] as number, c["lang"] as string]));
  const clocks = sampleClocks(w, instantOf);
  const iso = (at: number | null) => (at === null ? null : new Date(at).toISOString());

  const hours = WEEKDAYS.flatMap((day) => ((w["HOURS"] as Record<string, number[][]>)[day] ?? []).map(([from, to]) => ({ hours_id: ref("hours:hearth"), weekday: day, starts: hhmm(from!), ends: hhmm(to!) })));

  return [
    { ref: "hours", rows: [{ "@label": "hours:hearth", name: "Hearth hours", time_zone: "Europe/London", version: 1 }] },
    { ref: "hour_spans", rows: hours },
    {
      ref: "closed_days",
      rows: (w["CLOSED_DAYS"] as Doc[]).map((d) => ({ hours_id: ref("hours:hearth"), day: d["day"], name: d["name"], source: d["source"] === "holiday-calendars" ? "holiday-calendars" : "typed" })),
    },
    { ref: "teams", rows: (w["TEAMS"] as Doc[]).map((t) => ({ "@label": `team:${t["id"] as string}`, name: t["name"], hours_id: ref("hours:hearth") })) },
    {
      ref: "agents",
      rows: (w["STAFF"] as Doc[]).map((s) => ({ "@label": `agent:${s["id"] as string}`, user_id: person(s["id"] as string), name: s["display"], signature: s["signature"], active: s["active"] })),
    },
    {
      ref: "team_members",
      rows: (w["TEAM_MEMBERS"] as Doc[]).map((m) => ({ team_id: ref(`team:${m["team"] as string}`), agent_id: agent(m["agent"] as string), lead: lead.get(m["team"] as string) === m["agent"] })),
    },
    {
      ref: "inboxes",
      rows: (w["INBOXES"] as Doc[]).filter((b) => b["id"] !== "support").map((b) => ({ "@label": `inbox:${b["id"] as string}`, name: b["name"], address: b["address"], team_id: ref(`team:${b["team"] as string}`), priority: b["priority"], greeting: b["greeting"] })),
    },
    {
      ref: "topics",
      rows: (w["TOPICS"] as Doc[]).map((t, i) => {
        const fields = t["fields"] as string[];
        return { "@label": `topic:${t["id"] as string}`, name: t["name"], kind: t["id"] === "dataprotection" ? "privacy" : "general", asks_product: fields.includes("product"), asks_order: fields.includes("orderRef"), asks_serial: fields.includes("serial"), team_id: ref(`team:${t["team"] as string}`), position: 10 + i };
      }),
    },
    { ref: "products", rows: (w["PRODUCTS"] as Doc[]).map((p, i) => ({ "@label": `product:${p["id"] as string}`, name: p["name"], model: p["model"], icon: p["icon"], position: i + 1 })) },
    { ref: "tags", rows: (w["TAGS"] as string[]).map((tag) => ({ "@label": `tag:${tag}`, name: tag })) },
    {
      ref: "macros",
      rows: (w["MACROS"] as Doc[]).map((m) => ({
        name: m["name"],
        body: m["body"],
        scope: m["scope"],
        owner_user_id: person(m["owner"] as string | null),
        set_state: m["setState"] ?? null,
        // "team:<id>" passes the ticket to a team rather than to a person.
        set_assignee_id: typeof m["setAssignee"] === "string" && !(m["setAssignee"] as string).startsWith("team:") ? agent(m["setAssignee"] as string) : null,
        set_team_id: typeof m["setAssignee"] === "string" && (m["setAssignee"] as string).startsWith("team:") ? ref(`team:${(m["setAssignee"] as string).slice(5)}`) : null,
        add_tag_id: m["addTag"] ? ref(`tag:${m["addTag"] as string}`) : null,
      })),
    },
    {
      ref: "routing_rules",
      rows: (w["ROUTING_RULES"] as Doc[]).map((r) => {
        const then = new Map((r["then"] as Doc[]).map((t) => [t["set"] as string, t["value"] as string]));
        return {
          name: r["name"],
          position: r["position"],
          active: r["active"],
          when_match: (r["when"] as Doc[]).map(keyed),
          then_team_id: then.has("team") ? ref(`team:${then.get("team")!}`) : null,
          then_assignee_id: then.get("assignee") === "next_person" ? null : agent(then.get("assignee")),
          then_spread: then.get("assignee") === "next_person",
          then_priority: then.get("priority") ?? null,
          then_tag_id: then.has("tag") ? ref(`tag:${then.get("tag")!}`) : null,
        };
      }),
    },
    {
      ref: "customers",
      rows: (w["CUSTOMERS"] as Doc[]).map((c) => {
        const primary = (w["CUSTOMER_EMAILS"] as Doc[]).find((e) => e["customer"] === c["id"] && e["primary"] && e["confirmed"]);
        return { "@label": `customer:${String(c["id"])}`, name: c["name"], email: primary?.["email"] ?? null, language: c["lang"], phone: c["erasedAt"] ? null : (c["phone"] ?? null), created_at: moment(c["since"] as string), erased_at: moment(c["erasedAt"] as string | null) };
      }),
    },
    {
      ref: "customer_emails",
      rows: (w["CUSTOMER_EMAILS"] as Doc[]).map((e) => ({ customer_id: customer(e["customer"] as number), address: e["email"], state: e["confirmed"] ? "confirmed" : "unverified" })),
    },
    {
      ref: "tickets",
      rows: earlierFirst(tickets).map((t) => ({
        "@label": `ticket:${t["code"] as string}`,
        code: t["code"],
        code_seq: Number(String(t["code"]).slice(TICKET_PREFIX.length)),
        subject: t["subject"],
        body: t["body"],
        name: t["name"],
        email: t["email"],
        customer_id: customer(t["customer"] as number | null),
        inbox_id: inbox(t["inbox"] as string | null),
        team_id: t["team"] ? ref(`team:${t["team"] as string}`) : null,
        assignee_id: agent(t["assignee"] as string | null),
        topic_id: t["topic"] ? ref(`topic:${t["topic"] as string}`) : null,
        product_id: t["product"] ? ref(`product:${t["product"] as string}`) : null,
        order_ref: t["orderRef"],
        serial: t["serial"],
        state: t["state"],
        customer_state: t["state"] === "on_hold" ? "open" : t["state"],
        // In the customer's own requests only once their address is proved, and never as a merged-away ticket.
        portal_open: t["address"] === "confirmed" && t["mergedInto"] === null,
        address_state: ADDRESS_STATE[t["address"] as string],
        priority: t["priority"],
        priority_rank: RANK[t["priority"] as string],
        source: t["source"],
        language: custLang.get(t["customer"] as number) ?? "en-US",
        thread_version: t["version"],
        merged_into: ticket(t["mergedInto"] as string | null),
        follow_up_of: ticket(t["followUpOf"] as string | null),
        // A guest who has not confirmed: the desk closes the request 14 days after it came in.
        unconfirmed_until: t["awaitingConfirmation"] ? plusDays(t["createdAt"] as string, 14) : null,
        sla_risk_at: iso(clocks.stamps.get(t["code"] as string)?.riskAt ?? null),
        sla_miss_at: iso(clocks.stamps.get(t["code"] as string)?.missAt ?? null),
        sla_due_at: iso(clocks.stamps.get(t["code"] as string)?.dueAt ?? null),
        sla_running: clocks.stamps.get(t["code"] as string)?.running ?? false,
        created_at: moment(t["createdAt"] as string),
        solved_at: ["solved", "closed"].includes(t["state"] as string) ? moved(t["code"] as string, "solved") : null,
        closed_at: t["state"] === "closed" ? moved(t["code"] as string, "closed") : null,
        updated_at: moment(t["updatedAt"] as string),
      })),
    },
    {
      ref: "ticket_messages",
      rows: messages.map((m) => {
        const side = m["side"] as string;
        const mail = m["source"] === "email" || m["source"] === "auto";
        return {
          "@label": `message:${String(m["id"])}`,
          ticket_id: ticket(m["ticket"] as string),
          side,
          author_id: side === "agent" ? agent(m["author"] as string) : null,
          customer_id: side === "customer" ? customer(m["author"] as number) : null,
          body: m["text"],
          source: m["source"] === "auto" ? "email" : m["source"],
          message_id: m["messageId"],
          inbound_event: m["inbound"],
          delivery: side !== "customer" && mail ? (m["delivery"] ?? "sent") : null,
          then_state: side === "agent" ? thenState(m) : null,
          received_at: side === "customer" && mail ? moment(m["at"] as string) : null,
          created_at: moment(m["at"] as string),
          merged_from: ticket(m["mergedFrom"] as string | null),
        };
      }),
    },
    {
      ref: "ticket_chat_lines",
      rows: (w["MESSAGES"] as Doc[]).filter(chatLine).map((m) => ({
        ticket_id: ticket(m["ticket"] as string),
        chat_message_id: String(m["id"]),
        side: m["side"] === "customer" ? "visitor" : m["side"],
        body: m["text"],
        at: moment(m["at"] as string),
      })),
    },
    { ref: "ticket_notes", rows: (w["NOTES"] as Doc[]).map((n) => ({ ticket_id: ticket(n["ticket"] as string), author_id: agent(n["author"] as string), body: n["text"], created_at: moment(n["at"] as string) })) },
    {
      ref: "ticket_events",
      rows: (w["EVENTS"] as Doc[]).map((e) => {
        const state = e["kind"] === "state" || e["kind"] === "created";
        return {
          ticket_id: ticket(e["ticket"] as string),
          kind: EVENT_KIND[e["kind"] as string],
          by_user_id: STAFF_KEYS.has(e["by"] as string) ? person(e["by"] as string) : null,
          from_state: state ? (e["from"] ?? null) : null,
          to_state: state ? (e["to"] ?? null) : null,
          data: e["kind"] === "state" ? { why: whyMoved(e) } : state ? null : (e["data"] ?? { from: e["from"] ?? null, to: e["to"] ?? null }),
          at: moment(e["at"] as string),
        };
      }),
    },
    {
      ref: "ticket_clocks",
      rows: clocks.rounds.map((r) => ({
        ticket_id: ticket(r.ticket),
        team_id: r.team ? ref(`team:${r.team}`) : null,
        topic_id: r.topic ? ref(`topic:${r.topic}`) : null,
        name: r.name,
        round: r.round,
        basis: r.state.basis,
        target_min: r.state.target,
        used_min: r.state.used,
        started_at: iso(r.startedAt),
        running_since: iso(r.state.runningSince),
        miss_at: iso(r.state.missAt),
        stopped_at: iso(r.state.stoppedAt),
        outcome: r.state.outcome ?? "running",
        calendar_version: 1,
      })),
    },
    { ref: "ticket_people", rows: (w["TICKET_PEOPLE"] as Doc[]).map((p) => ({ ticket_id: ticket(p["ticket"] as string), address: p["email"], name: p["name"], state: "kept", added_at: moment(p["addedAt"] as string) })) },
    { ref: "ticket_tags", rows: (w["TICKET_TAGS"] as Doc[]).map((t) => ({ ticket_id: ticket(t["ticket"] as string), tag_id: ref(`tag:${t["tag"] as string}`) })) },
    {
      ref: "ticket_merge_moves",
      rows: (w["MERGES"] as Doc[]).flatMap((g) => (g["messages"] as number[]).map((m) => ({ merge_id: g["id"], table_key: "messages", row_id: ref(`message:${String(m)}`), from_ticket: ticket(g["from"] as string), at: moment(g["at"] as string) }))),
    },
    {
      ref: "held_mail",
      rows: (w["HELD_MAIL"] as Doc[]).map((h) => {
        const inbound = (w["INBOUND"] as Doc[]).find((i) => i["id"] === h["inbound"]);
        const mailbox = (w["MAILBOXES"] as Doc[]).find((b) => b["id"] === inbound?.["mailbox"]);
        return {
          inbox_id: inbox((mailbox?.["inbox"] as string | undefined) ?? "support"),
          ticket_id: ticket(h["ticket"] as string | null),
          inbound_event: h["inbound"],
          reason: HELD_REASON[h["reason"] as string],
          address: h["from"],
          subject: h["subject"],
          sender_trust: inbound?.["dmarc"] === "pass" ? "pass" : inbound?.["dmarc"] === "fail" ? "fail" : "unknown",
          received_at: moment(h["receivedAt"] as string),
          state: h["state"],
          decided_by: person(h["decidedBy"] as string | null),
          decided_at: moment(h["decidedAt"] as string | null),
        };
      }),
    },
    {
      ref: "ticket_ratings",
      rows: (w["RATINGS"] as Doc[]).map((r) => {
        const t = byCode.get(r["ticket"] as string);
        return { ticket_id: ticket(r["ticket"] as string), score: r["score"] === 1 ? "good" : "bad", comment: r["comment"], team_id: t?.["team"] ? ref(`team:${t["team"] as string}`) : null, answered_at: moment(r["at"] as string) };
      }),
    },
    { ref: "kb_categories", rows: (w["KB_CATEGORIES"] as Doc[]).map((c) => ({ "@label": `category:${c["id"] as string}`, name: c["name"], slug: (c["id"] as string).replace(/_/g, "-"), blurb: c["blurb"], icon: c["icon"], position: c["position"] })) },
    {
      ref: "kb_articles",
      rows: (w["KB_ARTICLES"] as Doc[]).map((a) => ({
        "@label": `article:${String(a["id"])}`,
        category_id: ref(`category:${a["category"] as string}`),
        title: a["title"],
        slug: (a["slug"] as string).replace(/_/g, "-"),
        summary: a["snippet"],
        body: a["body"],
        visibility: a["state"] === "draft" ? "draft" : a["visibility"],
        position: a["position"],
        published_at: a["state"] === "draft" ? null : moment(a["updated"] as string),
        updated_at: moment(a["updated"] as string),
      })),
    },
    {
      ref: "kb_article_files",
      rows: [{ article_id: ref(`article:${String(MANUAL_ARTICLE)}`), file: { "@asset": MANUAL_ASSET }, name: "hearth-thermostat-manual.pdf", type: "application/pdf", size: manualPdf().length, position: 1 }],
    },
    { ref: "kb_votes", rows: (w["KB_VOTES"] as Doc[]).map((v) => ({ article_id: ref(`article:${String(v["article"])}`), visitor_key: v["visitor"], helpful: v["helpful"] === 1 })) },
    { ref: "kb_misses", rows: (w["KB_MISSES"] as Doc[]).map((m) => ({ query: m["query"], language: m["language"], count: m["count"], last_at: moment(m["lastAt"] as string) })) },
    {
      ref: "status_components",
      rows: (w["STATUS_COMPONENTS"] as Doc[]).map((c) => ({ "@label": `component:${c["id"] as string}`, name: c["name"], state: c["state"] === "operational" ? "working" : c["state"], position: c["position"] })),
    },
    {
      ref: "incidents",
      rows: (w["INCIDENTS"] as Doc[]).map((i) => ({
        "@label": `incident:${i["id"] as string}`,
        title: i["title"],
        state: i["state"],
        impact: i["impact"],
        component_id: (i["components"] as string[])[0] ? ref(`component:${(i["components"] as string[])[0]!}`) : null,
        started_at: moment(i["startedAt"] as string),
        resolved_at: moment(i["resolvedAt"] as string | null),
        published: i["published"],
      })),
    },
    { ref: "incident_updates", rows: (w["INCIDENT_UPDATES"] as Doc[]).map((u) => ({ incident_id: ref(`incident:${u["incident"] as string}`), body: u["text"], posted_at: moment(u["at"] as string), published: true })) },
  ];
}

/** The help centre's article the manual is offered on: "Pairing the thermostat with the app". */
const MANUAL_ARTICLE = 2;
const MANUAL_ASSET = "manual:thermostat";

export function sampleBundle(): { format: string; app: string; assets: Record<string, { file: string; sha256: string }>; tables: SampleTable[] } {
  return { format: "adminium.sample/1", app: "helpdesk", assets: { [MANUAL_ASSET]: { file: MANUAL_FILE, sha256: manualSha256() } }, tables: sampleTables().filter((table) => table.rows.length > 0) };
}
