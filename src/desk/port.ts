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
  /** Its customer was erased: its link stopped, and its name and address are gone. */
  erased: boolean;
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
  /** Their account: who a ticket's history names by its user id. */
  userId: string | null;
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
  | { kind: "tags"; add: string[] }
  | { kind: "spam" }
  /** Let back in, for a person with the release right; `always` lets the sender through from now on. */
  | { kind: "not_spam"; always: boolean };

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

/** One file of a message or a note: a picture is drawn only once it is scanned clean. */
export interface TicketFile {
  id: string;
  fileId: string;
  name: string;
  type: string;
  size: number;
  /** Only a file scanned clean draws as a picture; an infected one is never offered. */
  scan: "clean" | "not_scanned" | "infected" | "failed";
  /**
   * How the server serves a mail's file: `preview` only for a picture it read
   * and wrote again, else `download`. Absent for a file that is not a mail's
   * (an agent's upload), which goes by its type and scan.
   */
  served?: "preview" | "download";
}

export type MessageSide = "customer" | "agent" | "system";
export type Delivery = "queued" | "sent" | "accepted" | "failed" | "bounced" | "suppressed";

export interface TicketMessage {
  id: string;
  side: MessageSide;
  /** An agent's message: who wrote it (an agent id). */
  authorId: string | null;
  body: string;
  /** The untrimmed plain text of a mail, quotes and all: "Show full original". */
  fullText: string | null;
  source: string | null;
  delivery: Delivery | null;
  thenState: DeskState | null;
  createdAt: string;
  /** The code of the ticket it was merged from, if it came in a merge. */
  mergedFrom: string | null;
  files: TicketFile[];
}

export interface TicketNote {
  id: string;
  authorId: string | null;
  body: string;
  createdAt: string;
  mergedFrom: string | null;
  files: TicketFile[];
}

export interface TicketEvent {
  id: string;
  kind: string;
  /** Who did it: an agent id, or null for the customer or the desk itself. */
  byAgentId: string | null;
  /** A state the customer's own reply moved: the server says so in the event's `data.why`. */
  byCustomer: boolean;
  from: DeskState | null;
  to: DeskState | null;
  data: Record<string, unknown>;
  at: string;
}

export interface TicketPerson {
  id: string;
  address: string;
  name: string | null;
  state: "kept" | "pending";
  addedAt: string;
}

/** A clock as the rail reads it: running (its band), finished (met or missed), not running, or not started. */
export interface ClockRead {
  name: ClockName;
  basis: "business" | "calendar";
  state: "missed" | "at_risk" | "ok" | "paused" | "met" | "not_running" | "not_started";
  target: number | null;
  left: number | null;
  dueAt: string | null;
  noHours: boolean;
}

/** One line of the chat a ticket was made from or had added, copied from Live chat. */
export interface ChatLine {
  id: string;
  side: "visitor" | "agent" | "system";
  body: string;
  at: string;
}

export interface TicketCustomer {
  id: string;
  name: string;
  since: string | null;
  language: string | null;
  erased: boolean;
  emails: { address: string; confirmed: boolean }[];
}

export interface PastTicket {
  id: string;
  code: string;
  subject: string;
  state: DeskState;
  createdAt: string;
}

export interface TicketHead {
  id: string;
  code: string;
  subject: string;
  name: string | null;
  email: string | null;
  state: DeskState;
  priority: Priority;
  teamId: string | null;
  assigneeId: string | null;
  inboxId: string | null;
  topicId: string | null;
  productId: string | null;
  orderRef: string | null;
  serial: string | null;
  source: string | null;
  addressState: string | null;
  customerId: string | null;
  threadVersion: number;
  mergedInto: { id: string; code: string } | null;
  /** When a person marked it as spam: out of every queue until someone who may release mail lets it back in. */
  spamAt: string | null;
  followUpOf: { id: string; code: string } | null;
  createdAt: string;
  linkStopped: boolean;
}

/** One ticket as the workspace reads it: its head, its timeline, its people and clocks, its customer. */
export interface TicketView {
  ticket: TicketHead;
  messages: TicketMessage[];
  notes: TicketNote[];
  events: TicketEvent[];
  people: TicketPerson[];
  tags: string[];
  chat: ChatLine[];
  clocks: ClockRead[];
  customer: TicketCustomer | null;
  past: PastTicket[];
  /** The customer's other tickets out of the reader's reach: counted, never named. */
  pastHidden: number;
}

export interface SavedReply {
  id: string;
  name: string;
  scope: "shared" | "personal";
  body: string;
  actions: { state: string | null; priority: string | null; assignee: string | null; team: string | null; tag: string | null };
}

export interface FilledReply {
  text: string;
  missing: string[];
  unknown: string[];
}

export interface ReplyInput {
  body: string;
  /** The thread version the draft was written against: the server refuses a send when a customer wrote since. */
  version: number;
  then: DeskState | null;
  files: string[];
  retryKey: string;
}

export interface Uploaded {
  id: string;
  name: string;
  size: number;
}

/** A change to a ticket's Cc's. */
export interface CcChange {
  add: { address: string; name: string | null }[];
  keep: string[];
  remove: string[];
}

/** A single ticket's change, by verb. */
export type TicketChange =
  | { kind: "state"; state: DeskState }
  | { kind: "priority"; priority: Priority }
  | { kind: "assign"; assignee: string | null }
  | { kind: "take" }
  | { kind: "team"; team: string | null }
  | { kind: "tags"; add: string[]; remove: string[] };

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
  /** One ticket by its code, as the reader reaches it; a DeskError 404 when it is not theirs. */
  ticket(code: string): Promise<TicketView>;
  reply(ticket: string, input: ReplyInput): Promise<{ message: string; delivery: string }>;
  note(ticket: string, body: string, files: string[]): Promise<void>;
  change(ticket: string, change: TicketChange): Promise<void>;
  resend(ticket: string, message: string): Promise<void>;
  savedReplies(): Promise<SavedReply[]>;
  fillReply(ticket: string, reply: string): Promise<FilledReply>;
  upload(file: File): Promise<Uploaded>;
  /** The customer's other open tickets the reader reaches: what a merge may go into. */
  mergeCandidates(ticket: string): Promise<PastTicket[]>;
  merge(ticket: string, into: string): Promise<void>;
  unmerge(ticket: string): Promise<{ stayed: number }>;
  split(ticket: string, messages: string[], subject: string | null): Promise<{ code: string }>;
  followUp(ticket: string): Promise<{ code: string; created: boolean }>;
  /** Marked as spam: out of the queue, under held mail, nothing sent to anybody. */
  spam(ticket: string): Promise<void>;
  /** Let back in (the release right); with `always`, its sender is always let through from now on. */
  notSpam(ticket: string, always: boolean): Promise<void>;
  /** The ticket's Cc's: people added, a waiting one kept, people taken off. Answers who is on it now. */
  cc(ticket: string, change: CcChange): Promise<TicketPerson[]>;
  /** The confirm mail sent to the ticket's address; answers when it may be sent again. */
  confirmAsk(ticket: string): Promise<{ againAt: number }>;
  /** Hear changes; `back` runs when the stream returns after a drop. Answers the stop. */
  listen(on: (change: Change) => void, back: () => void): () => void;
}

/** A refusal the server answered: the screens word it by its code. */
export class DeskError extends Error {
  readonly status: number;
  readonly code: string;
  /** The refusal's details as the server gave them (a cap's `per`, say); empty when it gave none. */
  readonly details: Readonly<Record<string, unknown>>;
  constructor(status: number, code: string, message = code, details: Readonly<Record<string, unknown>> = {}) {
    super(message);
    this.name = "DeskError";
    this.status = status;
    this.code = code;
    this.details = details;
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
