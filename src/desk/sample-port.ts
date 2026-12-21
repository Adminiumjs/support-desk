/**
 * The desk on Hearth's sample, at the sample's clock: the demo build's port,
 * and the one the tests draw every state with.
 *
 * It answers as the server's queue answers (`/desk/…/queue`): the same views,
 * the same order (band, then due, then priority, then age), the same counts
 * (each tab's whole count, whatever filters narrow the page), and the same
 * refusals for a bulk change, by code. What a bulk change does lasts for the
 * page; nothing is sent anywhere.
 */
import { DESK_CC_MAX, STAFF_MOVES, fillPlaceholders, type DeskPlaceholder } from "../desk-core/index.ts";

/** How long after one ask to confirm the next is refused, as the server counts it. */
const CONFIRM_ASK_GAP_MS = 10 * 60_000;
import sample from "./desk-sample.json" with { type: "json" };
import type { DeskSample, DeskThreads, SampleTicket } from "./sample-data.ts";
import {
  DESK_RIGHTS,
  DONE_STATES,
  HAND_STATES,
  DeskError,
  LostReply,
  type Band,
  type ClockRead,
  type BulkAction,
  type DeskState,
  type TicketChange,
  type TicketEvent,
  type TicketView,
  type BulkOutcome,
  type Change,
  type DeskPort,
  type Filters,
  type Line,
  type Me,
  type QueueCounts,
  type QueuePage,
  type QueueView,
  type SavedView,
  type SearchHit,
  type Setup,
} from "./port.ts";
import { TICKET_PREFIX } from "../ticket-code.ts";

const PAGE = 50;
const RANK: Record<Band, number> = { missed: 0, at_risk: 1, ok: 2, paused: 3 };

export interface SampleOptions {
  /** Who the sample signs in as (a person of the world: `tunde`, `maya`, …). Tunde, a team lead, by default. */
  viewer?: string;
  /** The queue answers this late, in ms (the demo shows the skeleton for a moment). */
  delay?: number;
  /** The queue's reads and changes fail as if the server went away after the page started. */
  offline?: boolean;
}

const lineOf = (t: SampleTicket): Line => ({
  id: t.id,
  code: t.code,
  subject: t.subject,
  name: t.name,
  snippet: t.snippet,
  state: t.state,
  priority: t.priority,
  teamId: t.teamId,
  assigneeId: t.assigneeId,
  topicId: t.topicId,
  inboxId: t.inboxId,
  productId: t.productId,
  source: t.source,
  addressState: t.addressState,
  createdAt: t.createdAt,
  updatedAt: t.updatedAt,
  unconfirmedUntil: t.unconfirmedUntil,
  erased: t.linkStopped,
  band: t.band,
  clock: t.clock,
});

export function sampleDeskPort(options: SampleOptions = {}): DeskPort & { data: DeskSample } {
  // A copy: what the page changes stays on the page.
  const data = structuredClone(sample) as unknown as DeskSample;
  const agent = data.agents.find((a) => a.id === (options.viewer ?? "tunde")) ?? data.agents[0]!;
  const role = data.roles[agent.role] ?? { name: agent.role, rights: [], works: false };
  const now = Date.parse(data.now);
  const views: SavedView[] = [{ id: "view:doorbell", name: "Doorbell tickets", filters: { product: "doorbell" } }];
  const listeners = new Set<(change: Change) => void>();
  const mergedMoves = new Map<string, { into: string; messages: string[]; notes: string[]; clocks: ClockRead[]; clock: SampleTicket["clock"] }>();
  /** The clocks a spam mark stopped, run on again by Not spam: the customer was waiting all along. */
  const spamClocks = new Map<string, { clocks: ClockRead[]; clock: SampleTicket["clock"]; band: SampleTicket["band"] }>();
  /** Senders let always through, by address. */
  const allowed = new Set<string>();
  /** When each ticket's customer was last asked to confirm their address. */
  const askedAt = new Map<string, number>();
  let made = 0;

  const later = <T>(value: () => T): Promise<T> =>
    new Promise((resolve, reject) => {
      const run = () => {
        if (options.offline === true) reject(new LostReply());
        else {
          // A refusal the answer throws rejects it, as the server's would.
          try {
            resolve(value());
          } catch (error) {
            reject(error);
          }
        }
      };
      if ((options.delay ?? 0) > 0) setTimeout(run, options.delay);
      else queueMicrotask(run);
    });
  // Who signed in, the desk's setup and the saved views come with the page: they answer at once.
  const soon = <T>(value: () => T): Promise<T> => new Promise((resolve) => queueMicrotask(() => resolve(value())));

  // An agent reaches their teams' tickets and any handed to them; a desk admin reaches every ticket; somebody who does not work tickets, none.
  const reaches = (t: SampleTicket): boolean => {
    if (!role.works) return false;
    if (agent.role === "admin") return true;
    return (t.teamId !== null && agent.teams.includes(t.teamId)) || t.assigneeId === agent.id;
  };
  // A ticket marked as spam is out of every queue and count until it is let back in.
  const open = (t: SampleTicket) => t.mergedInto === null && !t.spamAt && !DONE_STATES.includes(t.state);
  const listed = (t: SampleTicket) => t.unconfirmedUntil === null;
  const inView = (view: QueueView, t: SampleTicket): boolean => {
    switch (view) {
      case "all":
        return listed(t);
      case "mine":
        return listed(t) && t.assigneeId === agent.id;
      case "unassigned":
        return listed(t) && t.assigneeId === null;
      case "at_risk":
        return listed(t) && t.band === "at_risk";
      case "missed":
        return listed(t) && t.band === "missed";
      case "unconfirmed":
        return t.unconfirmedUntil !== null;
      default:
        return listed(t) && t.state === view;
    }
  };
  const narrows = (filters: Filters, t: SampleTicket): boolean =>
    Object.entries(filters).every(([key, value]) => {
      if (value === undefined || value === "") return true;
      switch (key) {
        case "inbox":
          return t.inboxId === value;
        case "team":
          return t.teamId === value;
        case "assignee":
          return value === "none" ? t.assigneeId === null : t.assigneeId === value;
        case "state":
          return t.state === value;
        case "priority":
          return t.priority === value;
        case "topic":
          return t.topicId === value;
        case "product":
          return t.productId === value;
        case "tag":
          return t.tags.includes(value);
        default:
          return true;
      }
    });
  const order = (a: SampleTicket, b: SampleTicket): number =>
    RANK[a.band] - RANK[b.band] ||
    (a.dueAt === null ? 1 : 0) - (b.dueAt === null ? 1 : 0) ||
    (a.dueAt ?? "").localeCompare(b.dueAt ?? "") ||
    a.priorityRank - b.priorityRank ||
    a.createdAt.localeCompare(b.createdAt) ||
    a.id.localeCompare(b.id);

  const counts = (): QueueCounts => {
    const mine = data.tickets.filter((t) => reaches(t) && open(t));
    const count = (view: QueueView) => mine.filter((t) => inView(view, t)).length;
    return { all: count("all"), mine: count("mine"), unassigned: count("unassigned"), at_risk: count("at_risk"), missed: count("missed"), unconfirmed: count("unconfirmed") };
  };

  const tell = (change: Change) => {
    for (const on of listeners) on(change);
  };

  const stamp = (t: SampleTicket) => {
    t.updatedAt = new Date(now).toISOString();
    tell({ kind: "updated", id: t.id });
  };
  const threadOf = (t: SampleTicket): TicketView | undefined => threads?.tickets[t.code];
  const event = (t: SampleTicket, kind: string, extra: Partial<TicketEvent> = {}) => {
    const view = threadOf(t);
    if (view === undefined) return;
    made += 1;
    view.events.push({ id: `live-${String(made)}`, kind, byAgentId: agent.id, byCustomer: false, from: null, to: null, data: {}, at: new Date(now).toISOString(), ...extra });
  };

  /** Not spam: back in the queue, its stopped clocks running on; `always` lets its sender through from now on. */
  const letIn = (t: SampleTicket, always: boolean) => {
    const view = threadOf(t);
    const kept = spamClocks.get(t.id);
    t.spamAt = null;
    if (kept !== undefined) {
      t.clock = kept.clock;
      t.band = kept.band;
      if (view !== undefined) view.clocks = kept.clocks;
      spamClocks.delete(t.id);
    }
    if (view !== undefined) view.ticket.spamAt = null;
    if (always && t.email !== null) allowed.add(t.email.toLowerCase());
    event(t, "released", { data: { as: "ticket", reason: "spam", ...(always ? { allowed: true } : {}) } });
    stamp(t);
  };

  /** One ticket's change, as the server's verb answers it: done, or refused with its code. */
  const act = (id: string, action: BulkAction | TicketChange): BulkOutcome => {
    const t = data.tickets.find((one) => one.id === id);
    if (t === undefined || !reaches(t)) return { ticket: id, outcome: "refused", code: "NOT_FOUND" };
    if (t.mergedInto !== null) return { ticket: id, outcome: "refused", code: "DESK_TICKET_MERGED" };
    if (action.kind === "not_spam") {
      if (!role.rights.includes("release")) return { ticket: id, outcome: "refused", code: "NO_DESK_RELEASE_ACCESS" };
      if (!t.spamAt) return { ticket: id, outcome: "refused", code: "DESK_TICKET_NOT_SPAM" };
      letIn(t, action.always);
      return { ticket: id, outcome: "done", code: null };
    }
    if (t.spamAt) return { ticket: id, outcome: "refused", code: "DESK_TICKET_SPAM" };
    const done = (): BulkOutcome => {
      stamp(t);
      const view = threadOf(t);
      if (view !== undefined) Object.assign(view.ticket, { state: t.state, priority: t.priority, assigneeId: t.assigneeId, teamId: t.teamId });
      if (view !== undefined) view.tags = [...t.tags];
      return { ticket: id, outcome: "done", code: null };
    };
    if (action.kind === "assign" || action.kind === "take") {
      const to = action.kind === "take" ? agent.id : action.assignee;
      const taking = to === agent.id;
      if (!role.rights.includes("assign") && !taking && to !== null) return { ticket: id, outcome: "refused", code: "DESK_ASSIGN_RIGHT" };
      // A colleague's ticket is taken from them with the right alone.
      if (!role.rights.includes("assign") && taking && t.assigneeId !== null && t.assigneeId !== agent.id) return { ticket: id, outcome: "refused", code: "DESK_ASSIGN_RIGHT" };
      // Letting go of one's own is one's own to do.
      if (!role.rights.includes("assign") && to === null && t.assigneeId !== agent.id) return { ticket: id, outcome: "refused", code: "DESK_ASSIGN_RIGHT" };
      if (to !== null) {
        const who = data.agents.find((a) => a.id === to);
        if (who === undefined || !who.active) return { ticket: id, outcome: "refused", code: "DESK_NOT_AN_AGENT" };
        if (t.teamId !== null && !who.teams.includes(t.teamId)) return { ticket: id, outcome: "refused", code: "DESK_NOT_IN_TEAM" };
      }
      if (t.assigneeId !== to) event(t, "assigned", { data: { from: t.assigneeId, to } });
      t.assigneeId = to;
      return done();
    }
    if (action.kind === "state") {
      if (!HAND_STATES.includes(action.state)) return { ticket: id, outcome: "refused", code: "DESK_NOT_A_HAND_STATE" };
      if (t.state === action.state) return { ticket: id, outcome: "done", code: null };
      if (t.addressState === "pending" && action.state !== "solved") return { ticket: id, outcome: "refused", code: "DESK_ADDRESS_PENDING" };
      if (!(STAFF_MOVES[t.state] ?? []).includes(action.state)) return { ticket: id, outcome: "refused", code: "DESK_MOVE_REFUSED" };
      event(t, "state", { from: t.state, to: action.state });
      t.state = action.state;
      return done();
    }
    if (action.kind === "spam") {
      // Out of the queue, under held mail; its running clocks stop as void, and nobody is told.
      const view = threadOf(t);
      spamClocks.set(t.id, { clocks: structuredClone(view?.clocks ?? []), clock: t.clock, band: t.band });
      t.spamAt = new Date(now).toISOString();
      t.clock = null;
      t.band = "paused";
      if (view !== undefined) {
        view.ticket.spamAt = t.spamAt;
        for (const c of view.clocks) if (c.state === "ok" || c.state === "at_risk" || c.state === "paused") Object.assign(c, { state: "not_running", left: null, dueAt: null });
      }
      allowed.delete((t.email ?? "").toLowerCase());
      event(t, "held", { data: { reason: "spam", by: "agent" } });
      return done();
    }
    if (action.kind === "priority") {
      if (t.priority !== action.priority) event(t, "priority", { data: { from: t.priority, to: action.priority } });
      t.priority = action.priority;
      t.priorityRank = { urgent: 0, high: 1, normal: 2, low: 3 }[action.priority];
      return done();
    }
    if (action.kind === "team") {
      // A move can put the ticket out of reach of whoever works it now: the assign right's.
      if (!role.rights.includes("assign")) return { ticket: id, outcome: "refused", code: "DESK_ASSIGN_RIGHT" };
      if (action.team !== null && !data.teams.some((team) => team.id === action.team)) return { ticket: id, outcome: "refused", code: "DESK_NO_SUCH_TEAM" };
      if (t.teamId !== action.team) event(t, "team", { data: { from: t.teamId, to: action.team } });
      t.teamId = action.team;
      // A person outside the new team lets the ticket go.
      if (t.assigneeId !== null && action.team !== null && !(data.agents.find((a) => a.id === t.assigneeId)?.teams.includes(action.team) ?? false)) t.assigneeId = null;
      return done();
    }
    const remove = "remove" in action ? action.remove : [];
    for (const tag of action.add) if (!data.tags.some((one) => one.id === tag)) return { ticket: id, outcome: "refused", code: "DESK_NO_SUCH_TAG" };
    for (const tag of action.add) if (!t.tags.includes(tag)) t.tags.push(tag);
    t.tags = t.tags.filter((tag) => !remove.includes(tag));
    if (action.add.length + remove.length > 0) event(t, "tagged", { data: { add: action.add, remove } });
    return done();
  };

  /** The sample's threads, loaded the first time a ticket opens (they are most of the sample's weight). */
  let threads: DeskThreads | null = null;
  const loadThreads = async (): Promise<DeskThreads> => {
    threads ??= structuredClone((await import("./desk-threads.json")).default as unknown as DeskThreads);
    return threads;
  };
  const ticketByCode = (code: string): SampleTicket | undefined => data.tickets.find((t) => t.code === code);
  const ticketById = (id: string): SampleTicket => {
    const t = data.tickets.find((one) => one.id === id);
    if (t === undefined || !reaches(t)) throw new DeskError(404, "NOT_FOUND");
    return t;
  };
  const refuse = (outcome: BulkOutcome) => {
    if (outcome.outcome !== "done") throw new DeskError(outcome.code === "NOT_FOUND" ? 404 : 409, outcome.code ?? "REFUSED");
  };
  let lastCode = data.tickets.reduce((most, t) => Math.max(most, Number(t.code.replace(/\D/g, ""))), 0);
  const nextCode = () => `${TICKET_PREFIX}${String(++lastCode)}`;
  const newTicket = (from: SampleTicket, view: TicketView, subject: string, state: DeskState): { t: SampleTicket; view: TicketView } => {
    const code = nextCode();
    const at = new Date(now).toISOString();
    const t: SampleTicket = { ...from, id: code, code, subject, state, createdAt: at, updatedAt: at, mergedInto: null, band: "paused", clock: null, tags: [], unconfirmedUntil: null };
    const head = { ...view.ticket, id: code, code, subject, state, threadVersion: 0, mergedInto: null, followUpOf: null, createdAt: at };
    made += 1;
    const created: TicketEvent = { id: `live-${String(made)}`, kind: "created", byAgentId: agent.id, byCustomer: false, from: null, to: state, data: {}, at };
    const fresh: TicketView = { ...structuredClone(view), ticket: head, messages: [], notes: [], events: [created], people: [], tags: [], chat: [], clocks: view.clocks.map((c) => ({ ...c, state: "not_running", left: null, dueAt: null })), past: [] };
    data.tickets.push(t);
    threads!.tickets[code] = fresh;
    tell({ kind: "created", id: code });
    return { t, view: fresh };
  };

  const port: DeskPort & { data: DeskSample } = {
    kind: "sample",
    data,
    now: () => now,
    zone: () => data.zone,
    me: () =>
      soon<Me>(() => ({
        agentId: agent.id,
        name: agent.name,
        role: role.name,
        teams: agent.teams,
        rights: Object.fromEntries(DESK_RIGHTS.map((right) => [right, role.rights.includes(right)])) as Me["rights"],
        works: role.works,
      })),
    setup: () =>
      soon<Setup>(() => ({
        business: data.business,
        inboxes: data.inboxes,
        teams: data.teams,
        agents: data.agents.map(({ person: _p, role: _r, ...rest }) => rest),
        topics: data.topics,
        tags: data.tags,
        products: data.products,
      })),
    queue: (view, filters, cursor) =>
      later<QueuePage>(() => {
        const done = DONE_STATES.includes(view as never);
        const offset = cursor === undefined || cursor === null ? 0 : Number(cursor);
        const all = data.tickets
          .filter((t) => reaches(t) && (done ? t.mergedInto === null && !t.spamAt && t.state === view : open(t) && inView(view, t)) && narrows(filters, t))
          .sort(done ? (a, b) => b.updatedAt?.localeCompare(a.updatedAt ?? "") ?? 0 : order);
        const page = all.slice(offset, offset + PAGE);
        return { now: data.now, view, lines: page.map(lineOf), next: offset + PAGE < all.length ? String(offset + PAGE) : null, counts: counts() };
      }),
    bulk: (tickets, action) => later<BulkOutcome[]>(() => tickets.map((id) => act(id, action))),
    savedViews: () => soon(() => views.slice()),
    saveView: (name, filters) =>
      later(() => {
        made += 1;
        const view = { id: `view:${String(made)}`, name, filters };
        views.push(view);
        return view;
      }),
    removeView: (id) =>
      later(() => {
        const at = views.findIndex((v) => v.id === id);
        if (at !== -1) views.splice(at, 1);
      }),
    search: (q) =>
      later<SearchHit[]>(() => {
        const words = q.trim().toLowerCase();
        if (words.length < 2) return [];
        const tickets = data.tickets
          .filter((t) => t.mergedInto === null && reaches(t) && `${t.subject} ${t.code} ${t.name ?? ""}`.toLowerCase().includes(words))
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          .slice(0, 6)
          .map((t): SearchHit => ({ kind: "ticket", id: t.id, title: t.subject, meta: t.code, sub: `${t.name ?? ""}` }));
        const customers = role.works
          ? data.customers
              .filter((c) => c.name.toLowerCase().includes(words))
              .slice(0, 4)
              .map((c): SearchHit => ({ kind: "customer", id: c.id, title: c.name, meta: "", sub: "" }))
          : [];
        return [...tickets, ...customers];
      }),
    ticket: async (code) => {
      const all = await loadThreads();
      const t = ticketByCode(code);
      const view = all.tickets[code];
      if (t === undefined || view === undefined || !reaches(t)) throw new DeskError(404, "NOT_FOUND");
      // The customer's other tickets: those the viewer reaches by name, the rest counted.
      const seen = view.past.filter((p) => {
        const other = data.tickets.find((one) => one.id === p.id);
        return other !== undefined && reaches(other);
      });
      return later(() => structuredClone({ ...view, past: seen.slice(0, 5), pastHidden: view.past.length - seen.length }));
    },
    reply: async (id, input) => {
      const t = ticketById(id);
      const view = (await loadThreads()).tickets[t.code]!;
      if (view.ticket.mergedInto !== null) throw new DeskError(409, "DESK_TICKET_MERGED");
      if (t.spamAt) throw new DeskError(409, "DESK_TICKET_SPAM");
      if (t.addressState === "pending") throw new DeskError(409, "DESK_ADDRESS_PENDING");
      // A chat's address is only what was typed: nothing goes to it until it is confirmed.
      if (view.ticket.source === "chat" && view.ticket.addressState !== "confirmed") throw new DeskError(409, "DESK_ADDRESS_UNCONFIRMED");
      if (t.state === "closed") throw new DeskError(409, "DESK_TICKET_CLOSED");
      if (input.version !== view.ticket.threadVersion) throw new DeskError(409, "DESK_NEW_MESSAGE");
      return later(() => {
        made += 1;
        const message = `sent-${String(made)}`;
        view.messages.push({ id: message, side: "agent", authorId: agent.id, body: input.body, fullText: null, source: "email", delivery: "accepted", thenState: input.then, createdAt: new Date(now).toISOString(), mergedFrom: null, files: [] });
        // A reply meets the reply round that was running; a missed one stays missed.
        for (const c of view.clocks) {
          if ((c.name === "first" || c.name === "next") && (c.state === "ok" || c.state === "at_risk")) Object.assign(c, { state: "met", dueAt: null });
        }
        if (t.clock !== null && (t.clock.name === "first" || t.clock.name === "next") && t.clock.band !== "missed") {
          const resolution = view.clocks.find((c) => c.name === "resolution" && (c.state === "ok" || c.state === "at_risk" || c.state === "missed"));
          t.clock = resolution === undefined || resolution.target === null ? null : { name: "resolution", basis: resolution.basis, band: resolution.state as "ok", target: resolution.target, left: resolution.left ?? 0, dueAt: resolution.dueAt, noHours: resolution.noHours };
        }
        if (input.then !== null && input.then !== t.state && (STAFF_MOVES[t.state] ?? []).includes(input.then)) {
          event(t, "state", { from: t.state, to: input.then });
          t.state = input.then;
          view.ticket.state = input.then;
        }
        stamp(t);
        return { message, delivery: "accepted" };
      });
    },
    note: async (id, body) => {
      const t = ticketById(id);
      const view = (await loadThreads()).tickets[t.code]!;
      if (t.mergedInto !== null) throw new DeskError(409, "DESK_TICKET_MERGED");
      if (t.spamAt) throw new DeskError(409, "DESK_TICKET_SPAM");
      return later(() => {
        made += 1;
        view.notes.push({ id: `note-${String(made)}`, authorId: agent.id, body, createdAt: new Date(now).toISOString(), mergedFrom: null, files: [] });
        stamp(t);
      });
    },
    change: async (id, change) => {
      await loadThreads();
      return later(() => refuse(act(id, change)));
    },
    resend: async (id, message) => {
      const t = ticketById(id);
      const view = (await loadThreads()).tickets[t.code]!;
      const m = view.messages.find((one) => one.id === message);
      if (m === undefined || (m.delivery !== "failed" && m.delivery !== "bounced")) throw new DeskError(409, "DESK_NOT_UNDELIVERED");
      return later(() => {
        m.delivery = "queued";
        stamp(t);
      });
    },
    savedReplies: () => soon(() => data.savedReplies.filter((r) => r.scope === "shared" || r.owner === agent.userId).map(({ owner: _o, ...r }) => r)),
    fillReply: async (id, reply) => {
      const t = ticketById(id);
      const r = data.savedReplies.find((one) => one.id === reply);
      if (r === undefined) throw new DeskError(404, "NOT_FOUND");
      // The same words the server fills, by the same names (`fillPlaceholders`).
      const values: Partial<Record<DeskPlaceholder, string | null>> = {
        "customer.name": t.name,
        "ticket.code": t.code,
        "ticket.subject": t.subject,
        "agent.name": agent.name,
        business: data.business,
      };
      const { text, missing, unknown } = fillPlaceholders(r.body, values);
      return later(() => ({ text, missing, unknown }));
    },
    upload: (file) =>
      later(() => {
        made += 1;
        return { id: `upload-${String(made)}`, name: file.name, size: file.size };
      }),
    mergeCandidates: async (id) => {
      const t = ticketById(id);
      return later(() =>
        data.tickets
          .filter((o) => o.id !== t.id && o.mergedInto === null && !o.spamAt && reaches(o) && o.state !== "closed" && (t.customerId !== null ? o.customerId === t.customerId : o.email !== null && o.email === t.email))
          .map((o) => ({ id: o.id, code: o.code, subject: o.subject, state: o.state, createdAt: o.createdAt })),
      );
    },
    merge: async (id, into) => {
      if (!role.rights.includes("merge")) throw new DeskError(403, "NO_DESK_MERGE_ACCESS");
      const all = await loadThreads();
      const t = ticketById(id);
      const target = ticketById(into);
      if (t.id === target.id) throw new DeskError(409, "DESK_MERGE_SELF");
      if (t.mergedInto !== null || target.mergedInto !== null) throw new DeskError(409, "DESK_TICKET_MERGED");
      if (t.spamAt || target.spamAt) throw new DeskError(409, "DESK_TICKET_SPAM");
      if (target.state === "closed") throw new DeskError(409, "DESK_TICKET_CLOSED");
      if (t.addressState === "pending" || target.addressState === "pending") throw new DeskError(409, "DESK_ADDRESS_PENDING");
      if (t.customerId !== null && target.customerId !== null ? t.customerId !== target.customerId : t.email !== target.email) throw new DeskError(409, "DESK_TWO_CUSTOMERS");
      return later(() => {
        const from = all.tickets[t.code]!;
        const to = all.tickets[target.code]!;
        const moved = from.messages.map((m) => ({ ...m, mergedFrom: m.mergedFrom ?? t.code }));
        to.messages.push(...moved);
        to.messages.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
        to.notes.push(...from.notes.map((n) => ({ ...n, mergedFrom: n.mergedFrom ?? t.code })));
        from.messages = [];
        from.notes = [];
        mergedMoves.set(t.code, { into: target.code, messages: moved.map((m) => m.id), notes: [], clocks: from.clocks, clock: t.clock });
        from.ticket.mergedInto = { id: target.id, code: target.code };
        // The merged ticket's rounds stop void; the undo starts each again with the minutes it had.
        from.clocks = [];
        t.clock = null;
        t.mergedInto = target.id;
        from.ticket.threadVersion += 1;
        to.ticket.threadVersion += 1;
        event(t, "merged", { data: { from: null, to: target.code } });
        event(target, "merged", { data: { from: t.code, to: null } });
        stamp(t);
        stamp(target);
      });
    },
    unmerge: async (id) => {
      if (!role.rights.includes("merge")) throw new DeskError(403, "NO_DESK_MERGE_ACCESS");
      const all = await loadThreads();
      const t = ticketById(id);
      const moves = mergedMoves.get(t.code);
      if (t.mergedInto === null) throw new DeskError(409, "DESK_NOT_MERGED");
      const into = data.tickets.find((o) => o.id === t.mergedInto)!;
      return later(() => {
        const from = all.tickets[t.code]!;
        const to = all.tickets[into.code]!;
        const going = new Set(moves?.messages ?? to.messages.filter((m) => m.mergedFrom === t.code).map((m) => m.id));
        from.messages = to.messages.filter((m) => going.has(m.id)).map((m) => ({ ...m, mergedFrom: m.mergedFrom === t.code ? null : m.mergedFrom }));
        to.messages = to.messages.filter((m) => !going.has(m.id));
        from.notes = to.notes.filter((n) => n.mergedFrom === t.code).map((n) => ({ ...n, mergedFrom: null }));
        to.notes = to.notes.filter((n) => n.mergedFrom !== t.code);
        const stayed = to.messages.filter((m) => m.createdAt > (all.tickets[t.code]!.events.find((e) => e.kind === "merged")?.at ?? "")).length;
        from.ticket.mergedInto = null;
        t.mergedInto = null;
        if (moves !== undefined) {
          from.clocks = moves.clocks;
          t.clock = moves.clock;
        }
        mergedMoves.delete(t.code);
        event(t, "unmerged", { data: { from: into.code, to: null } });
        event(into, "unmerged", { data: { from: null, to: t.code } });
        stamp(t);
        stamp(into);
        return { stayed };
      });
    },
    split: async (id, messages, subject) => {
      if (!role.rights.includes("merge")) throw new DeskError(403, "NO_DESK_MERGE_ACCESS");
      const all = await loadThreads();
      const t = ticketById(id);
      const view = all.tickets[t.code]!;
      if (t.spamAt) throw new DeskError(409, "DESK_TICKET_SPAM");
      if (messages.some((m) => !view.messages.some((one) => one.id === m))) throw new DeskError(409, "DESK_NOT_ON_TICKET");
      if (view.messages.filter((m) => m.side !== "system").every((m) => messages.includes(m.id))) throw new DeskError(409, "DESK_SPLIT_ALL");
      return later(() => {
        const first = view.messages.find((m) => m.id === messages[0]);
        const made = newTicket(t, view, subject ?? first?.body.split("\n")[0]?.slice(0, 80) ?? t.subject, "new");
        made.view.messages = view.messages.filter((m) => messages.includes(m.id));
        view.messages = view.messages.filter((m) => !messages.includes(m.id));
        event(t, "split", { data: { from: null, to: made.t.code } });
        made.view.events.push({ id: `live-split-${made.t.code}`, kind: "split", byAgentId: agent.id, byCustomer: false, from: null, to: null, data: { from: t.code, to: null }, at: new Date(now).toISOString() });
        stamp(t);
        return { code: made.t.code };
      });
    },
    followUp: async (id) => {
      const all = await loadThreads();
      const t = ticketById(id);
      if (t.spamAt) throw new DeskError(409, "DESK_TICKET_SPAM");
      if (t.state !== "closed") throw new DeskError(409, "DESK_NOT_CLOSED");
      const open = data.tickets.find((o) => all.tickets[o.code]?.ticket.followUpOf?.id === t.id && !DONE_STATES.includes(o.state));
      if (open !== undefined) return later(() => ({ code: open.code, created: false }));
      return later(() => {
        const made = newTicket(t, all.tickets[t.code]!, t.subject, "open");
        made.view.ticket.followUpOf = { id: t.id, code: t.code };
        made.t.assigneeId = agent.teams.includes(t.teamId ?? "") ? agent.id : null;
        made.view.ticket.assigneeId = made.t.assigneeId;
        event(t, "follow_up", { data: { from: null, to: made.t.code } });
        return { code: made.t.code, created: true };
      });
    },
    spam: async (id) => {
      await loadThreads();
      return later(() => refuse(act(id, { kind: "spam" })));
    },
    notSpam: async (id, always) => {
      await loadThreads();
      if (!role.rights.includes("release")) throw new DeskError(403, "NO_DESK_RELEASE_ACCESS");
      const t = ticketById(id);
      if (!t.spamAt) throw new DeskError(409, "DESK_TICKET_NOT_SPAM");
      return later(() => letIn(t, always));
    },
    cc: async (id, change) => {
      const t = ticketById(id);
      const view = (await loadThreads()).tickets[t.code]!;
      if (t.mergedInto !== null) throw new DeskError(409, "DESK_TICKET_MERGED");
      if (t.spamAt) throw new DeskError(409, "DESK_TICKET_SPAM");
      for (const one of change.add) {
        const address = one.address.trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) throw new DeskError(422, "DESK_CC_ADDRESS");
        // The desk's own addresses, in any +tag spelling: mail to them would come back into a ticket.
        if (/@hearth\.example$/.test(address) && /^(help|returns)(\+[^@]*)?@/.test(address)) throw new DeskError(422, "DESK_CC_OWN_ADDRESS");
        if (address === (t.email ?? "").toLowerCase()) throw new DeskError(422, "DESK_CC_TICKET_ADDRESS");
      }
      const at = new Date(now).toISOString();
      let people = view.people.filter((p) => !change.remove.includes(p.id)).map((p) => (change.keep.includes(p.id) ? { ...p, state: "kept" as const } : p));
      for (const one of change.add) {
        const address = one.address.trim();
        if (people.some((p) => p.address.toLowerCase() === address.toLowerCase())) continue;
        made += 1;
        people = [...people, { id: `cc-${String(made)}`, address, name: one.name, state: "kept", addedAt: at }];
      }
      if (people.length > DESK_CC_MAX) throw new DeskError(422, "DESK_CC_FULL");
      return later(() => {
        const added = change.add.length;
        const removed = view.people.filter((p) => change.remove.includes(p.id)).length;
        view.people = people;
        if (added + change.keep.length + removed > 0) event(t, "cc", { data: { added, kept: change.keep.length, removed } });
        stamp(t);
        return structuredClone(people);
      });
    },
    confirmAsk: async (id) => {
      const t = ticketById(id);
      const view = (await loadThreads()).tickets[t.code]!;
      if (t.mergedInto !== null) throw new DeskError(409, "DESK_TICKET_MERGED");
      if (t.spamAt) throw new DeskError(409, "DESK_TICKET_SPAM");
      if (t.state === "closed") throw new DeskError(409, "DESK_TICKET_CLOSED");
      if (t.email === null) throw new DeskError(409, "DESK_NO_ADDRESS");
      if (view.ticket.addressState === "confirmed") throw new DeskError(409, "DESK_ADDRESS_CONFIRMED");
      const last = askedAt.get(t.id);
      if (last !== undefined && now - last < CONFIRM_ASK_GAP_MS) throw new DeskError(409, "DESK_ASKED_JUST_NOW");
      return later(() => {
        askedAt.set(t.id, now);
        event(t, "link", { data: { by: "confirm-ask" } });
        stamp(t);
        return { againAt: now + CONFIRM_ASK_GAP_MS };
      });
    },
    listen: (on) => {
      listeners.add(on);
      return () => listeners.delete(on);
    },
  };
  return port;
}
