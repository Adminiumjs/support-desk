/**
 * WHAT THE HELP CENTRE READS AND DOES, AS ONE SEAM.
 *
 * The customer side never talks to a table or a route directly: every screen
 * goes through a `HelpPort`. Two ports exist and nothing else may write one:
 *
 *   public   a real Adminium, through the public client: the help centre's
 *            rows by the browser key, a customer's requests by the desk's
 *            customer routes, sign-in by the emailed link or code, a
 *            ticket's own link by the second key (`publicKeys.ticket`).
 *   sample   Hearth's sample rows at the sample's clock, for the demo build
 *            and for drawing every state without a server. Nothing it holds
 *            is ever sent anywhere.
 *
 * What a port never hands a screen: a ticket's staff state, an internal note,
 * the words a chat or form first handed in, a Cc, held mail. The types below
 * have no field for any of them.
 */

/** The state a customer sees (On hold reads Open). */
export type CustomerState = "new" | "open" | "waiting" | "solved" | "closed";

export const CUSTOMER_STATES: readonly CustomerState[] = ["new", "open", "waiting", "solved", "closed"];

export const asCustomerState = (value: string): CustomerState =>
  (CUSTOMER_STATES as readonly string[]).includes(value) ? (value as CustomerState) : "open";

/** Which parts of the customer side the desk has switched on, and its own words. */
export interface DeskSettings {
  /** The business's name as the help centre shows it (the per-install identity when set). */
  name: string;
  kbOn: boolean;
  statusOn: boolean;
  webFormOn: boolean;
  ratingsOn: boolean;
  /** Days after a solve that a reply still reopens it. */
  reopenDays: number;
  /** The support hours line, already in words ("Mon–Fri 09:00–17:00"), or null while none is set. */
  hours: HoursLine[] | null;
  /** How the owner set the help centre's look (each null: the look's own). */
  look: OwnerLook;
  /** The owner's one line above the header; null while it is empty. */
  announcement: Announcement | null;
  /** The accessibility statement, the app's own page; null while it is empty (not linked, not shown). */
  accessibility: { body: string; updatedAt: string | null } | null;
}

/** The owner's choices for the look, as `desk_settings` keeps them. */
export interface OwnerLook {
  /** `hearth` (Front Desk), `editorial` or `lantern`; null is Front Desk. */
  look: string | null;
  logo: string | null;
  accent: string | null;
  accentDark: string | null;
  shape: string | null;
  headingFace: string | null;
  textFace: string | null;
}

export const NO_OWNER_LOOK: OwnerLook = { look: null, logo: null, accent: null, accentDark: null, shape: null, headingFace: null, textFace: null };

/** The announcement: its words, and an optional link to a help centre route or a checked https: or mailto: address. */
export interface Announcement {
  text: string;
  link: { label: string; to: string } | null;
}

/** One run of working days and their times, as the footer prints it. */
export interface HoursLine {
  /** First and last weekday, 1 = Monday … 7 = Sunday. */
  from: number;
  to: number;
  open: string;
  close: string;
}

export interface Topic {
  id: string;
  name: string;
  kind: string;
  asksProduct: boolean;
  asksOrder: boolean;
  asksSerial: boolean;
}

export interface Product {
  id: string;
  name: string;
  icon: string | null;
}

export interface Category {
  id: string;
  slug: string;
  name: string;
  blurb: string | null;
  icon: string | null;
}

export interface Article {
  id: string;
  categoryId: string | null;
  slug: string;
  title: string;
  summary: string | null;
  /** Markdown, never HTML. */
  body: string;
  language: string | null;
  publishedAt: string | null;
  updatedAt: string | null;
}

export interface ArticleFile {
  id: string;
  articleId: string;
  name: string;
  type: string | null;
  size: number | null;
}

/** What search and "Popular" list. */
export interface ArticleLine {
  id: string;
  title: string;
  summary: string | null;
  slug: string | null;
}

export type ComponentState = "working" | "degraded" | "outage" | "maintenance";

export interface StatusComponent {
  id: string;
  name: string;
  blurb: string | null;
  state: ComponentState;
}

export interface Incident {
  id: string;
  title: string;
  state: string;
  impact: string;
  componentId: string | null;
  startedAt: string | null;
  resolvedAt: string | null;
  updates: { id: string; body: string; postedAt: string | null }[];
}

export interface RequestLine {
  code: string;
  subject: string;
  state: CustomerState;
  topicId: string | null;
  /** The product it is about, where the desk tells the customer (the sample does; the request routes don't yet). */
  productId: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  solvedAt: string | null;
  closedAt: string | null;
  followsUp: string | null;
  reopenUntil: string | null;
  canSolve: boolean;
  replyFollowsUp: boolean;
}

export interface ThreadFile {
  id: string;
  name: string | null;
  type: string | null;
  size: number | null;
  /** `clean`, `not-scanned`, … as the server says; only a checked image previews. */
  scanned: string | null;
}

export interface ThreadMessage {
  id: string;
  side: "customer" | "agent";
  /** The agent's shown name; null for the customer's own words. */
  author: string | null;
  body: string;
  at: string | null;
  files: ThreadFile[];
}

export interface Thread {
  request: RequestLine;
  messages: ThreadMessage[];
}

/** Who is reading: nobody, a signed-in customer, or a ticket's own link (one request only). */
export type Reader =
  | { kind: "guest" }
  | { kind: "customer"; name: string | null; email: string | null }
  | { kind: "link"; code: string | null };

export interface FormInput {
  topicId: string;
  subject: string;
  body: string;
  name: string;
  email: string;
  productId: string | null;
  orderRef: string | null;
  serial: string | null;
  language: string;
  retryKey: string;
}

export type FormOutcome =
  | { ok: true; code: string | null; waitsForConfirm: boolean }
  | { ok: false; reason: "off" | "mail" | "topic" | "column" | "language" | "address" | "unreachable" };

/** A write the server refused because the request can't move that way now, or isn't theirs. */
export class RequestRefused extends Error {
  readonly reason: "state" | "gone" | "signin";
  constructor(reason: "state" | "gone" | "signin") {
    super(reason);
    this.reason = reason;
  }
}

/** The kinds of legal text the help centre shows (nothing is sold: no terms, no withdrawal). */
export const LEGAL_KINDS = ["legal_notice", "privacy"] as const;
export type LegalKind = (typeof LEGAL_KINDS)[number];

/** The business the texts name, as Adminium serves it (every field optional). */
export interface LegalIdentity {
  name?: string;
  address?: string;
  email?: string;
  phone?: string;
  representative?: string;
  vatId?: string;
  register?: string;
}

export interface LegalTexts {
  /** The newest published version's number; null while nothing is published. */
  version: number | null;
  /** When that version was published (ISO); null with none. */
  publishedAt: string | null;
  /** Each text the owner wrote, by kind (an empty one is not there). */
  texts: Partial<Record<LegalKind, string>>;
  /** The language each text is written in, a language tag (`de-DE`); absent from servers before Adminium 0.4.0-rc.4. */
  languages: Partial<Record<LegalKind, string>>;
  identity: LegalIdentity | null;
}

export const NO_LEGAL: LegalTexts = { version: null, publishedAt: null, texts: {}, languages: {}, identity: null };

export interface HelpPort {
  /** `sample` draws Hearth's made-up rows; `public` is a real help centre. */
  readonly kind: "sample" | "public";
  settings(): Promise<DeskSettings>;
  topics(): Promise<Topic[]>;
  products(): Promise<Product[]>;
  categories(): Promise<Category[]>;
  articles(): Promise<Article[]>;
  articleFiles(articleId: string): Promise<ArticleFile[]>;
  /** The address an article's file downloads from (a private file read through its row). */
  articleFileUrl(file: ArticleFile): Promise<string | null>;
  search(query: string, language: string): Promise<ArticleLine[]>;
  popular(language: string): Promise<ArticleLine[]>;
  /** "Was this helpful?": one answer per visitor and article; a second answer keeps the first. */
  vote(articleId: string, helpful: boolean): Promise<void>;
  components(): Promise<StatusComponent[]>;
  incidents(): Promise<Incident[]>;
  /** The install's legal texts as Adminium keeps them (written in Studio › Legal texts); none for any failure. */
  legal(): Promise<LegalTexts>;

  reader(): Reader;
  /** Ask for the emailed sign-in link and code. Always answered the same, whoever the address belongs to. */
  requestSignIn(email: string, language: string): Promise<void>;
  /** The 6-digit code from that mail. */
  verifyCode(email: string, code: string): Promise<{ ok: true } | { ok: false; triesLeft: number }>;
  /** The emailed link (`/c#<token>`): true when it opened a session. */
  openSignInLink(token: string): Promise<boolean>;
  /** A ticket's own link (`/request#<code>`): the request's code when it opened, else why not. */
  openRequestLink(linkCode: string): Promise<{ ok: true; code: string | null } | { ok: false; reason: "closed" | "unknown" }>;
  /** A new personal link to the address on the request, asked for with an ended one's code. */
  renewRequestLink(linkCode: string): Promise<void>;
  signOut(): Promise<void>;

  requests(): Promise<RequestLine[]>;
  thread(code: string): Promise<Thread | null>;
  threadFileUrl(code: string, file: ThreadFile): Promise<string | null>;
  reply(code: string, body: string, retryKey: string): Promise<{ code: string | null; followsUp: string | null }>;
  solve(code: string): Promise<void>;
  reopen(code: string): Promise<void>;

  send(input: FormInput): Promise<FormOutcome>;
  confirmAgain(retryKey: string): Promise<void>;
  withdraw(retryKey: string): Promise<boolean>;
  peekConfirm(token: string): Promise<boolean>;
  confirm(token: string): Promise<boolean>;
}
