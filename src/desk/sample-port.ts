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
import { STAFF_MOVES } from "../desk-core/index.ts";
import sample from "./desk-sample.json" with { type: "json" };
import type { DeskSample, SampleTicket } from "./sample-data.ts";
import {
  DESK_RIGHTS,
  DONE_STATES,
  HAND_STATES,
  LostReply,
  type Band,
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
  let made = 0;

  const later = <T>(value: () => T): Promise<T> =>
    new Promise((resolve, reject) => {
      const run = () => {
        if (options.offline === true) reject(new LostReply());
        else resolve(value());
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
  const open = (t: SampleTicket) => t.mergedInto === null && !DONE_STATES.includes(t.state);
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
          .filter((t) => reaches(t) && (done ? t.mergedInto === null && t.state === view : open(t) && inView(view, t)) && narrows(filters, t))
          .sort(done ? (a, b) => b.updatedAt?.localeCompare(a.updatedAt ?? "") ?? 0 : order);
        const page = all.slice(offset, offset + PAGE);
        return { now: data.now, view, lines: page.map(lineOf), next: offset + PAGE < all.length ? String(offset + PAGE) : null, counts: counts() };
      }),
    bulk: (tickets, action) =>
      later<BulkOutcome[]>(() =>
        tickets.map((id): BulkOutcome => {
          const t = data.tickets.find((one) => one.id === id);
          if (t === undefined || !reaches(t)) return { ticket: id, outcome: "refused", code: "NOT_FOUND" };
          if (t.mergedInto !== null) return { ticket: id, outcome: "refused", code: "DESK_TICKET_MERGED" };
          const stamp = () => {
            t.updatedAt = new Date(now).toISOString();
            tell({ kind: "updated", id });
          };
          if (action.kind === "assign") {
            const to = action.assignee;
            const taking = to === agent.id;
            if (!role.rights.includes("assign") && !taking && to !== null) return { ticket: id, outcome: "refused", code: "DESK_ASSIGN_RIGHT" };
            if (to !== null) {
              const who = data.agents.find((a) => a.id === to);
              if (who === undefined || !who.active) return { ticket: id, outcome: "refused", code: "DESK_NOT_AN_AGENT" };
              if (t.teamId !== null && !who.teams.includes(t.teamId)) return { ticket: id, outcome: "refused", code: "DESK_NOT_IN_TEAM" };
            }
            t.assigneeId = to;
            stamp();
            return { ticket: id, outcome: "done", code: null };
          }
          if (action.kind === "state") {
            if (!HAND_STATES.includes(action.state)) return { ticket: id, outcome: "refused", code: "DESK_NOT_A_HAND_STATE" };
            if (t.state === action.state) return { ticket: id, outcome: "done", code: null };
            if (t.addressState === "pending" && action.state !== "solved") return { ticket: id, outcome: "refused", code: "DESK_ADDRESS_PENDING" };
            if (!(STAFF_MOVES[t.state] ?? []).includes(action.state)) return { ticket: id, outcome: "refused", code: "DESK_MOVE_REFUSED" };
            t.state = action.state;
            // A paused round runs again out of Waiting, and stops at a solve: the sample keeps the band as it was, and a solve leaves the queue.
            stamp();
            return { ticket: id, outcome: "done", code: null };
          }
          for (const tag of action.add) if (!t.tags.includes(tag)) t.tags.push(tag);
          stamp();
          return { ticket: id, outcome: "done", code: null };
        }),
      ),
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
    listen: (on) => {
      listeners.add(on);
      return () => listeners.delete(on);
    },
  };
  return port;
}
