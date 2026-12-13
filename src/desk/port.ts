/**
 * WHAT THE DESK READS AND DOES, AS ONE SEAM.
 *
 * The staff side never talks to a table or a route directly: every screen goes
 * through a `DeskPort`. Two ports exist:
 *
 *   staff    a real Adminium, through the operator's own session (the hosted
 *            staff surface): the desk's queue and verbs under `/desk/…`, the
 *            setup tables and saved views under `/data/…`, and the change
 *            stream for live updates.
 *   sample   Hearth's sample at the sample's clock, for the demo build and for
 *            drawing every state without a server. Nothing it holds is sent
 *            anywhere, and what it changes lasts for the page.
 *
 * The server sends codes; the screens choose the words (a refusal's `code`, a
 * clock's band and minutes, never a sentence of the server's).
 */

export const DESK_STATES = ["new", "open", "waiting", "on_hold", "solved", "closed"] as const;
export type DeskState = (typeof DESK_STATES)[number];
export const DONE_STATES: readonly DeskState[] = ["solved", "closed"];
/** The states a person sets by hand: New is the desk's, Closed comes after a solve. */
export const HAND_STATES: readonly DeskState[] = ["open", "waiting", "on_hold", "solved"];
export const isDeskState = (value: unknown): value is DeskState => typeof value === "string" && (DESK_STATES as readonly string[]).includes(value);

export const PRIORITIES = ["urgent", "high", "normal", "low"] as const;
export type Priority = (typeof PRIORITIES)[number];
export const isPriority = (value: unknown): value is Priority => typeof value === "string" && (PRIORITIES as readonly string[]).includes(value);

export type Band = "missed" | "at_risk" | "ok" | "paused";
export type ClockName = "first" | "next" | "resolution";

/** The tabs of the queue, each with its count. `unconfirmed` shows only while somebody waits to confirm. */
export const QUEUE_TABS = ["all", "mine", "unassigned", "at_risk", "missed", "unconfirmed"] as const;
export type QueueTab = (typeof QUEUE_TABS)[number];
export const isQueueTab = (value: unknown): value is QueueTab => typeof value === "string" && (QUEUE_TABS as readonly string[]).includes(value);

/** What the server asks for: a tab, or a done state's own list (Solved and Closed leave the tabs). */
export type QueueView = QueueTab | "solved" | "closed";

export const FILTER_KEYS = ["inbox", "team", "assignee", "state", "priority", "topic", "tag", "product"] as const;
export type FilterKey = (typeof FILTER_KEYS)[number];
/** `assignee: none` is a ticket nobody has. */
export type Filters = Partial<Record<FilterKey, string>>;

export const DESK_RIGHTS = ["assign", "merge", "release", "macros", "reports", "settings"] as const;
export type DeskRight = (typeof DESK_RIGHTS)[number];

/** The clock that decides a line: the most urgent live round, as the server read it. */
export interface LineClock {
  name: ClockName;
  basis: "business" | "calendar";
  band: Band;
  /** Minutes. */
  target: number;
  /** Minutes left (below 0 once missed). */
  left: number;
  dueAt: string | null;
  /** A business round on hours with no working time: it never moves. */
  noHours: boolean;
}

/** One ticket as the queue lists it. */
export interface Line {
  id: string;
  code: string;
  subject: string;
  name: string | null;
  /** The first words of the ticket's first message (masked as the reader's role reads it). */
  snippet: string;
  state: DeskState;
  priority: Priority;
  teamId: string | null;
  assigneeId: string | null;
  topicId: string | null;
  inboxId: string | null;
  productId: string | null;
  source: string | null;
  addressState: string | null;
  createdAt: string;
  updatedAt: string | null;
  unconfirmedUntil: string | null;
  band: Band;
  clock: LineClock | null;
}

export type QueueCounts = Record<QueueTab, number>;

export interface QueuePage {
  now: string;
  view: QueueView;
  lines: Line[];
  /** The next page's place; null on the last. */
  next: string | null;
  counts: QueueCounts;
}

/** Who the reader is on the desk. */
export interface Me {
  /** Their agent row; null for somebody who reads the desk without working it. */
  agentId: string | null;
  name: string;
  role: string;
  teams: string[];
  rights: Record<DeskRight, boolean>;
  /** Whether their role may write the tickets of their teams at all (reply, note, take). */
  works: boolean;
}

export interface Named {
  id: string;
  name: string;
}

export interface Agent extends Named {
  active: boolean;
  teams: string[];
  initials: string;
  /** Their tile's colour, from the palette (`tiles.ts`). */
  tint: number;
}

/** The desk's own lists, as its setup tables hold them. */
export interface Setup {
  business: string;
  inboxes: Named[];
  teams: Named[];
  agents: Agent[];
  topics: Named[];
  tags: Named[];
  products: Named[];
}

export interface SavedView {
  id: string;
  name: string;
  filters: Filters;
}

export type BulkAction =
  | { kind: "assign"; assignee: string | null }
  | { kind: "state"; state: DeskState }
  | { kind: "tags"; add: string[] };

/** How each ticket of a bulk change went: done, refused (with the server's code), or not run (the batch stopped). */
export interface BulkOutcome {
  ticket: string;
  outcome: "done" | "refused" | "not_run";
  code: string | null;
}

export interface SearchHit {
  kind: "ticket" | "customer";
  id: string;
  title: string;
  meta: string;
  sub: string;
}

/** What the change stream says happened: a ticket made, or one changed. */
export type Change = { kind: "created" | "updated"; id: string | null };

export interface DeskPort {
  kind: "sample" | "staff";
  /** The desk's clock: the sample's pinned instant, or the browser's. */
  now(): number;
  /** The zone dates and times are shown in. */
  zone(): string;
  me(): Promise<Me>;
  setup(): Promise<Setup>;
  queue(view: QueueView, filters: Filters, cursor?: string | null): Promise<QueuePage>;
  bulk(tickets: string[], action: BulkAction): Promise<BulkOutcome[]>;
  savedViews(): Promise<SavedView[]>;
  saveView(name: string, filters: Filters): Promise<SavedView>;
  removeView(id: string): Promise<void>;
  search(q: string): Promise<SearchHit[]>;
  /** Hear changes; `back` runs when the stream returns after a drop. Answers the stop. */
  listen(on: (change: Change) => void, back: () => void): () => void;
}

/** A refusal the server answered: the screens word it by its code. */
export class DeskError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message = code) {
    super(message);
    this.name = "DeskError";
    this.status = status;
    this.code = code;
  }
}

/** The reply never came (offline, or the server failed): nobody knows whether it happened. */
export class LostReply extends Error {
  constructor(cause?: unknown) {
    super("The reply was lost.", { cause });
    this.name = "LostReply";
  }
}

/** The filters as the server takes them: a done state is its own view, an open one narrows the tab. */
export function askFor(tab: QueueTab, filters: Filters): { view: QueueView; filters: Filters } {
  const state = filters.state;
  if (state === "solved" || state === "closed") {
    const { state: _done, ...rest } = filters;
    return { view: state, filters: rest };
  }
  return { view: tab, filters };
}
