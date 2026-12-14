/**
 * THE HELP CENTRE ON A REAL ADMINIUM.
 *
 * Two browser keys, as Adminium serves them in the customer config:
 *
 *   the main key   the help centre's rows (anyone), and a customer's own
 *                  requests once they proved their mailbox by the emailed
 *                  link or code (`client.desk`, `requestLink`, …);
 *   `ticket`       a ticket's own link from its mail: it opens that one
 *                  request and nothing else (`openShared`, then the same
 *                  desk routes, which answer a link asker only its ticket).
 *
 * Every write goes through the desk's customer routes, which decide who is
 * asking from the session and never from anything this page sends. A link's
 * session is short (the server's), so its token is kept in memory and a
 * refused write reopens it once and tries again with the same retry key.
 */
import { PublicApiError, type PublicClient, type Row } from "@adminiumjs/public-client";
import { publicRefOf } from "../manifest/public-refs.ts";

import {
  asCustomerState,
  LEGAL_KINDS,
  NO_LEGAL,
  RequestRefused,
  type Announcement,
  type LegalTexts,
  type Article,
  type ArticleFile,
  type ArticleLine,
  type Category,
  type ComponentState,
  type ConfirmOutcome,
  type DeskSettings,
  type FormInput,
  type FormOutcome,
  type HelpPort,
  type HoursLine,
  type Incident,
  type Product,
  type Reader,
  type RequestLine,
  type StatusComponent,
  type Thread,
  type ThreadFile,
  type Topic,
  type UploadOutcome,
  type UploadRefusal,
  type RateResult,
  type Score,
} from "./port.ts";

/** A request a confirm press opened: a short session on the app's key of purpose `key`. */
interface WireOpened {
  code: string;
  key: string;
  session: string;
  expiresAt: number;
}

/** A downloaded file, as the public client hands it. */
interface WireFile {
  blob: Blob;
  filename: string | null;
  inline: boolean;
}

/** The desk calls, as the public client carries them from Adminium 0.4.0-rc.4. */
interface DeskCalls {
  requests(): Promise<WireRequest[]>;
  request(code: string): Promise<{ request: WireRequest; messages: WireMessage[] } | null>;
  reply(code: string, input: { body: string; retryKey: string; files?: string[] }): Promise<{ code: string | null; followsUp: string | null; created: boolean }>;
  solve(code: string): Promise<{ state: string }>;
  reopen(code: string): Promise<{ state: string }>;
  send(form: Record<string, unknown>): Promise<{ ok: true; code: string | null; created: boolean; waitsForConfirm: boolean } | { ok: false; reason: string }>;
  confirmAgain(retryKey: string): Promise<void>;
  withdraw(retryKey: string): Promise<boolean>;
  search(query: string, options?: { language?: string }): Promise<ArticleLine[]>;
  popular(options?: { language?: string }): Promise<ArticleLine[]>;
  peekConfirm(token: string): Promise<boolean>;
  confirm(token: string): Promise<boolean>;
  renewLink(code: string): Promise<void>;
  /** From Adminium 0.4.0-rc.4: the customer's files, the confirm that opens, and a help article's file. */
  confirmAndOpen?(token: string): Promise<{ request: WireOpened | null } | null>;
  uploadFile?(file: Blob, options?: { name?: string }): Promise<{ id: string; name: string; size: number; kind: string }>;
  file?(code: string, id: string): Promise<WireFile>;
  helpFile?(id: string): Promise<WireFile>;
}

interface WireRequest {
  code: string | null;
  subject: string;
  state: string;
  topicId: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  solvedAt: string | null;
  closedAt: string | null;
  followsUp: string | null;
  reopenUntil: string | null;
  canSolve: boolean;
  replyFollowsUp: boolean;
  /** Absent from servers before Adminium 0.4.0-rc.4. */
  productId?: string | null;
}

interface WireMessage {
  id: string;
  side: "customer" | "agent";
  author: string | null;
  body: string;
  at: string | null;
  files: ThreadFile[];
}

/** The desk calls of a client, or a clear refusal naming the Adminium they need. */
export function deskOf(client: PublicClient): DeskCalls {
  const desk = (client as unknown as { desk?: DeskCalls }).desk;
  if (desk === undefined) throw new Error("This help centre needs Adminium 0.4.0-rc.4 or later (the desk's customer calls).");
  return desk;
}

const str = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : v === null || v === undefined ? null : String(v));
const id = (v: unknown): string => String(v);
const bool = (v: unknown): boolean => v === true || v === 1 || v === "1" || v === "true";
const num = (v: unknown): number | null => (typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : null);

const WEEKDAY_NUMBER: Record<string, number> = { mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6, sun: 7 };

/** Spans as the footer prints them: consecutive days with the same times run together. */
export function hoursLines(spans: { weekday: string; starts: string; ends: string }[]): HoursLine[] {
  const days = spans
    .map((s) => ({ day: WEEKDAY_NUMBER[s.weekday.slice(0, 3).toLowerCase()] ?? 0, open: s.starts, close: s.ends }))
    .filter((s) => s.day > 0)
    .sort((a, b) => a.day - b.day);
  const out: HoursLine[] = [];
  for (const d of days) {
    const last = out[out.length - 1];
    if (last !== undefined && last.to === d.day - 1 && last.open === d.open && last.close === d.close) last.to = d.day;
    else out.push({ from: d.day, to: d.day, open: d.open, close: d.close });
  }
  return out;
}

const request = (w: WireRequest): RequestLine => ({
  code: w.code ?? "",
  subject: w.subject,
  state: asCustomerState(w.state),
  topicId: w.topicId,
  productId: w.productId ?? null,
  createdAt: w.createdAt,
  updatedAt: w.updatedAt,
  solvedAt: w.solvedAt,
  closedAt: w.closedAt,
  followsUp: w.followsUp,
  reopenUntil: w.reopenUntil,
  canSolve: w.canSolve,
  replyFollowsUp: w.replyFollowsUp,
});

/** One owner's line from its words and link, or null while it is empty. Its link is kept only as a route or a checked https: or mailto: address. */
function lineOf(textIn: unknown, toIn: unknown, labelIn: unknown): Announcement | null {
  const text = (str(textIn) ?? "").trim();
  if (text === "") return null;
  const to = (str(toIn) ?? "").trim();
  const label = (str(labelIn) ?? "").trim();
  const safe = /^(https:\/\/|mailto:)/i.test(to) || /^[a-z][a-z-]{0,40}$/.test(to);
  return { text, link: to === "" || label === "" || !safe ? null : { label, to } };
}

/** The owner's one line, or null while it is empty. */
export function announcementOf(row: Row | undefined): Announcement | null {
  return lineOf(row?.["announcement"], row?.["announcement_link"], row?.["announcement_link_label"]);
}

/** The owner's line in other languages, by tag (`desk_settings.announcements`): an empty one is left out, and so is a tag that isn't one. */
export function announcementsOf(row: Row | undefined): Partial<Record<string, Announcement>> {
  let doc: unknown = row?.["announcements"];
  if (typeof doc === "string") {
    try {
      doc = JSON.parse(doc);
    } catch {
      return {};
    }
  }
  const out: Partial<Record<string, Announcement>> = {};
  if (doc === null || typeof doc !== "object" || Array.isArray(doc)) return out;
  for (const [tag, value] of Object.entries(doc as Record<string, unknown>)) {
    if (!/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(tag) || value === null || typeof value !== "object") continue;
    const one = value as Record<string, unknown>;
    const line = lineOf(one["text"], one["link"], one["linkLabel"]);
    if (line !== null) out[tag] = line;
  }
  return out;
}

const VISITOR_KEY = "helpdesk-visitor";

/** This browser's own random key for its article votes: no person, no address, just "one vote each". */
function visitorKey(): string {
  try {
    const held = localStorage.getItem(VISITOR_KEY);
    if (held !== null && /^[A-Za-z0-9_-]{16,64}$/.test(held)) return held;
    const fresh = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
    localStorage.setItem(VISITOR_KEY, fresh);
    return fresh;
  } catch {
    return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
  }
}

const COMPONENT_STATES: readonly ComponentState[] = ["working", "degraded", "outage", "maintenance"];

const UPLOAD_REFUSALS: readonly UploadRefusal[] = ["kind", "too-big", "found", "cap", "quota"];

/** Why the desk didn't take a file, from the error its route answered. */
export function uploadRefusalOf(error: unknown): UploadRefusal {
  if (!(error instanceof PublicApiError)) return "unreachable";
  const reason = error.params["reason"];
  if (error.code === "PUBLIC_UPLOAD_REFUSED" && typeof reason === "string" && (UPLOAD_REFUSALS as readonly string[]).includes(reason)) return reason as UploadRefusal;
  if (error.code === "PUBLIC_NETWORK_UNAVAILABLE" || error.status >= 500) return error.status === 507 ? "quota" : "unreachable";
  if (error.status === 413) return "too-big";
  if (error.status === 415) return "kind";
  return "off";
}

export interface PublicPortOptions {
  /** The main key's client. */
  client: PublicClient;
  /** A client on the `ticket` key, for a ticket's own link; null when the server serves none. */
  linkClient: PublicClient | null;
  /** Short table names to the install's real ones. */
  tables: Record<string, string>;
}

/** The most rows one public read gives, and how many pages a list reads at most. */
export const PAGE = 200;
const PAGES = 10;

/** Rows by a column, numbers as numbers, an empty value last; equal rows keep the order they came in. */
export function sortBy(rows: readonly Row[], column: string): Row[] {
  const key = (row: Row): number | string | null => {
    const v = row[column];
    if (v === null || v === undefined || v === "") return null;
    return typeof v === "number" ? v : Number.isFinite(Number(v)) ? Number(v) : String(v);
  };
  return rows
    .map((row, i) => ({ row, i, k: key(row) }))
    .sort((a, b) => {
      if (a.k === null || b.k === null) return a.k === b.k ? a.i - b.i : a.k === null ? 1 : -1;
      if (a.k < b.k) return -1;
      if (a.k > b.k) return 1;
      return a.i - b.i;
    })
    .map((x) => x.row);
}

export function publicHelpPort({ client, linkClient, tables }: PublicPortOptions): HelpPort {
  const ref = (short: string): string => tables[short] ?? short;
  /**
   * Every row a public entry lists, a page at a time. The public read takes no `order` from a caller and gives at most
   * PAGE rows a page, so the rows are fetched page by page (up to PAGES) and sorted here by `order`, empty last.
   */
  const list = async (short: string, order?: string): Promise<Row[]> => {
    const rows: Row[] = [];
    for (let page = 0; page < PAGES; page += 1) {
      const got = (await client.list(ref(short), { limit: PAGE, offset: page * PAGE })).data;
      rows.push(...got);
      if (got.length < PAGE) break;
    }
    return order === undefined ? rows : sortBy(rows, order);
  };
  let reader: Reader = client.isClaimed() ? { kind: "customer", name: null, email: null } : { kind: "guest" };
  /** The open link: its code (for reopening its short session) and the request it opened. */
  let link: { token: string; code: string | null } | null = null;
  const asker = (): PublicClient => (reader.kind === "link" && linkClient !== null ? linkClient : client);
  const desk = (): DeskCalls => deskOf(asker());

  /** Where the reader reads and writes a table: a request's own link through its key, a signed-in customer through theirs. */
  const throughReader = (table: string): string => publicRefOf(tables, reader.kind === "link" ? "ticket" : "customer", table) ?? ref(table);

  /**
   * Every row of the reader's own a claimed entry gives, page by page: such an
   * entry takes no filter from a caller, and holds only the reader's rows (a
   * link's one request, a customer's own).
   */
  async function readersRows(table: string): Promise<Row[]> {
    const rows: Row[] = [];
    for (let page = 0; page < PAGES; page += 1) {
      const got = (await asker().list(throughReader(table), { limit: PAGE, offset: page * PAGE })).data;
      rows.push(...got);
      if (got.length < PAGE) break;
    }
    return rows;
  }

  /** A request's own id, as the reader's tickets entry shows it: the desk's request route names only its code. */
  async function ticketIdOf(code: string): Promise<string | null> {
    const row = (await readersRows("tickets")).find((r) => r["code"] === code);
    const found = row?.["id"];
    return found === undefined || found === null ? null : String(found);
  }

  /** A desk call under the reader's session; a link's ended session is reopened once from its token. */
  async function asReader<T>(call: () => Promise<T>): Promise<T> {
    try {
      return await call();
    } catch (error) {
      if (error instanceof PublicApiError && error.code === "PUBLIC_CLAIM_LEVEL") {
        if (reader.kind === "link" && link !== null && linkClient !== null && (await linkClient.openShared(link.token)) === "opened") return call();
        throw new RequestRefused("signin");
      }
      if (error instanceof PublicApiError && error.code === "PUBLIC_REF_NOT_FOUND") throw new RequestRefused("gone");
      if (error instanceof PublicApiError && error.code === "PUBLIC_WRITE_REFUSED") throw new RequestRefused("state");
      throw error;
    }
  }

  return {
    kind: "public",

    async settings(): Promise<DeskSettings> {
      const [row] = await list("desk_settings");
      let hours: HoursLine[] | null = null;
      try {
        const spans = await list("hour_spans");
        // One calendar is the desk's hours; with several (a team's own), no one line is true for everybody, so none shows.
        const calendars = new Set(spans.map((s) => String(s["hours_id"] ?? "")));
        const lines = calendars.size !== 1 ? [] : hoursLines(spans.map((s) => ({ weekday: String(s["weekday"] ?? ""), starts: String(s["starts"] ?? ""), ends: String(s["ends"] ?? "") })));
        hours = lines.length === 0 ? null : lines;
      } catch {
        hours = null;
      }
      return {
        name: str(row?.["desk_name"]) ?? "",
        kbOn: row === undefined ? false : bool(row["kb_on"]),
        statusOn: row === undefined ? false : bool(row["status_on"]),
        webFormOn: row === undefined ? false : bool(row["web_form_on"]),
        ratingsOn: row === undefined ? false : bool(row["ratings_on"]),
        reopenDays: num(row?.["reopen_days"]) ?? 7,
        hours,
        look: {
          look: str(row?.["look"]),
          logo: str(row?.["logo"]),
          accent: str(row?.["accent"]),
          accentDark: str(row?.["accent_dark"]),
          shape: str(row?.["shape"]),
          headingFace: str(row?.["heading_face"]),
          textFace: str(row?.["text_face"]),
        },
        announcement: announcementOf(row),
        announcements: announcementsOf(row),
        accessibility: (str(row?.["accessibility"]) ?? "").trim() === "" ? null : { body: String(row?.["accessibility"]), updatedAt: str(row?.["accessibility_at"]) },
      };
    },
    async topics(): Promise<Topic[]> {
      return (await list("topics", "position")).map((r) => ({
        id: id(r["id"]),
        name: String(r["name"] ?? ""),
        kind: String(r["kind"] ?? "general"),
        asksProduct: bool(r["asks_product"]),
        asksOrder: bool(r["asks_order"]),
        asksSerial: bool(r["asks_serial"]),
      }));
    },
    async products(): Promise<Product[]> {
      return (await list("products", "position")).map((r) => ({ id: id(r["id"]), name: String(r["name"] ?? ""), icon: str(r["icon"]) }));
    },
    async categories(): Promise<Category[]> {
      return (await list("kb_categories", "position")).map((r) => ({ id: id(r["id"]), slug: String(r["slug"] ?? r["id"]), name: String(r["name"] ?? ""), blurb: str(r["blurb"]), icon: str(r["icon"]) }));
    },
    async articles(): Promise<Article[]> {
      return (await list("kb_articles", "position")).map((r) => ({
        id: id(r["id"]),
        categoryId: str(r["category_id"]),
        slug: String(r["slug"] ?? r["id"]),
        title: String(r["title"] ?? ""),
        summary: str(r["summary"]),
        body: String(r["body"] ?? ""),
        language: str(r["language"]),
        publishedAt: str(r["published_at"]),
        updatedAt: str(r["updated_at"]),
      }));
    },
    // An article's files are read through the desk's own route (a public, published article only); an Adminium
    // without it lists none rather than a download that fails.
    async articleFiles(articleId: string): Promise<ArticleFile[]> {
      if (deskOf(client).helpFile === undefined) return [];
      try {
        return (await list("kb_article_files", "position"))
          .filter((r) => id(r["article_id"]) === articleId && r["file"] !== null && r["file"] !== undefined)
          .map((r) => ({ id: id(r["id"]), articleId, name: String(r["name"] ?? "file"), type: str(r["type"]), size: num(r["size"]) }));
      } catch {
        return [];
      }
    },
    async articleFileUrl(file: ArticleFile): Promise<string | null> {
      const helpFile = deskOf(client).helpFile;
      if (helpFile === undefined) return null;
      return URL.createObjectURL((await helpFile(file.id)).blob);
    },
    async search(query: string, language: string): Promise<ArticleLine[]> {
      return deskOf(client).search(query, { language });
    },
    async popular(language: string): Promise<ArticleLine[]> {
      return deskOf(client).popular({ language });
    },
    async vote(articleId: string, helpful: boolean): Promise<void> {
      try {
        await client.create(ref("kb_votes"), { article_id: articleId, visitor_key: visitorKey(), helpful });
      } catch (error) {
        // The visitor answered this article before: the first answer stands.
        if (error instanceof PublicApiError && error.status === 409) return;
        throw error;
      }
    },
    async legal(): Promise<LegalTexts> {
      try {
        const read = await client.legal();
        const texts: LegalTexts["texts"] = {};
        const languages: LegalTexts["languages"] = {};
        for (const kind of LEGAL_KINDS) {
          const text = read.texts[kind] as { body?: string; language?: unknown } | undefined;
          const body = text?.body ?? "";
          if (body.trim() === "") continue;
          texts[kind] = body;
          if (typeof text?.language === "string" && text.language !== "") languages[kind] = text.language;
        }
        return { version: read.version, publishedAt: read.publishedAt, texts, languages, identity: read.identity };
      } catch {
        // An install on an older Adminium, or one that keeps no texts: no band, no page.
        return NO_LEGAL;
      }
    },
    async components(): Promise<StatusComponent[]> {
      return (await list("status_components", "position")).map((r) => {
        const state = String(r["state"] ?? "working");
        return { id: id(r["id"]), name: String(r["name"] ?? ""), blurb: str(r["blurb"]), state: (COMPONENT_STATES as readonly string[]).includes(state) ? (state as ComponentState) : "working" };
      });
    },
    async incidents(): Promise<Incident[]> {
      const [incidents, updates] = await Promise.all([list("incidents"), list("incident_updates")]);
      return incidents.map((r) => ({
        id: id(r["id"]),
        title: String(r["title"] ?? ""),
        state: String(r["state"] ?? ""),
        impact: String(r["impact"] ?? ""),
        componentId: str(r["component_id"]),
        startedAt: str(r["started_at"]),
        resolvedAt: str(r["resolved_at"]),
        updates: updates
          .filter((u) => id(u["incident_id"]) === id(r["id"]))
          .map((u) => ({ id: id(u["id"]), body: String(u["body"] ?? ""), postedAt: str(u["posted_at"]) }))
          .sort((a, b) => (b.postedAt ?? "").localeCompare(a.postedAt ?? "")),
      }));
    },

    reader: () => reader,
    async requestSignIn(email: string, language: string): Promise<void> {
      await client.requestLink({ email, lang: language });
    },
    async verifyCode(email: string, code: string) {
      const out = await client.verifyLinkCode({ email, code });
      if (!out.ok) return { ok: false as const, triesLeft: "triesLeft" in out ? out.triesLeft : 0 };
      reader = { kind: "customer", name: null, email };
      link = null;
      return { ok: true as const };
    },
    async openSignInLink(token: string): Promise<boolean> {
      const opened = await client.openLink(token);
      if (opened === false) return false;
      reader = { kind: "customer", name: null, email: null };
      link = null;
      return true;
    },
    async openRequestLink(linkCode: string) {
      if (linkClient === null) return { ok: false as const, reason: "unknown" as const };
      const opened = await linkClient.openShared(linkCode);
      if (opened !== "opened") return { ok: false as const, reason: opened === "closed" ? ("closed" as const) : ("unknown" as const) };
      reader = { kind: "link", code: null };
      link = { token: linkCode, code: null };
      // The one request this link opens: the desk answers a link asker only its own.
      const [only] = await deskOf(linkClient).requests();
      const code = only?.code ?? null;
      reader = { kind: "link", code };
      link = { token: linkCode, code };
      return { ok: true as const, code };
    },
    async renewRequestLink(linkCode: string): Promise<void> {
      await deskOf(linkClient ?? client).renewLink(linkCode);
    },
    async signOut(): Promise<void> {
      if (reader.kind === "customer") await client.signOut();
      if (reader.kind === "link" && linkClient !== null) await linkClient.signOut();
      reader = { kind: "guest" };
      link = null;
    },

    async requests(): Promise<RequestLine[]> {
      return (await asReader(() => desk().requests())).map(request);
    },
    async thread(code: string): Promise<Thread | null> {
      let got: Awaited<ReturnType<DeskCalls["request"]>>;
      try {
        got = await asReader(() => desk().request(code));
      } catch (error) {
        if (error instanceof RequestRefused && error.reason === "gone") return null;
        throw error;
      }
      if (got === null) return null;
      return { request: request(got.request), messages: got.messages.map((m) => ({ ...m, files: m.files })) };
    },
    async threadFileUrl(code: string, file: ThreadFile): Promise<string | null> {
      // The desk's own route serves a file of a message the thread shows to whoever reads the request.
      const got = await asReader(() => {
        const calls = desk();
        return calls.file === undefined ? asker().file(ref("ticket_files"), file.id, "file_id") : calls.file(code, file.id);
      });
      return URL.createObjectURL(got.blob);
    },
    async reply(code: string, body: string, retryKey: string, files: string[]) {
      const out = await asReader(() => desk().reply(code, { body, retryKey, ...(files.length === 0 ? {} : { files }) }));
      return { code: out.code, followsUp: out.followsUp };
    },
    async solve(code: string): Promise<void> {
      await asReader(() => desk().solve(code));
    },
    async rating(code: string): Promise<Score | null> {
      return asReader(async () => {
        const ticket = await ticketIdOf(code);
        if (ticket === null) return null;
        const row = (await readersRows("ticket_ratings")).find((r) => String(r["ticket_id"]) === ticket);
        return row === undefined ? null : row["score"] === "bad" ? "bad" : "good";
      });
    },
    async rate(code: string, score: Score, comment: string | null): Promise<RateResult> {
      return asReader(async () => {
        const ticket = await ticketIdOf(code);
        if (ticket === null) throw new RequestRefused("gone");
        const words = comment?.trim() ?? "";
        try {
          await asker().create(throughReader("ticket_ratings"), { ticket_id: ticket, score, ...(words === "" ? {} : { comment: words }) });
          return "done";
        } catch (error) {
          if (!(error instanceof PublicApiError) || error.code !== "PUBLIC_WRITE_REFUSED") throw error;
          // The desk says why: a request is rated once it is solved, and once.
          const reason = error.params["reason"];
          if (reason === "DESK_RATING_ANSWERED") return "answered";
          if (reason === "DESK_RATING_NOT_SOLVED") return "unsolved";
          // Two presses racing: the table's unique ticket refuses the second with no reason. An answer there now is that.
          if (reason === undefined && (await readersRows("ticket_ratings")).some((r) => String(r["ticket_id"]) === ticket)) return "answered";
          throw error;
        }
      });
    },
    async reopen(code: string): Promise<void> {
      await asReader(() => desk().reopen(code));
    },

    async send(input: FormInput): Promise<FormOutcome> {
      const columns: Record<string, string | null> = {};
      if (input.productId !== null) columns["product_id"] = input.productId;
      if (input.orderRef !== null && input.orderRef !== "") columns["order_ref"] = input.orderRef;
      if (input.serial !== null && input.serial !== "") columns["serial"] = input.serial;
      try {
        const out = await deskOf(client).send({
          subject: input.subject,
          body: input.body,
          ...(reader.kind === "customer" ? {} : { name: input.name, email: input.email }),
          topicId: input.topicId,
          columns,
          language: input.language,
          ...(input.files.length === 0 ? {} : { files: input.files }),
          retryKey: input.retryKey,
        });
        if (!out.ok) return { ok: false, reason: out.reason as Exclude<FormOutcome, { ok: true }>["reason"] };
        return { ok: true, code: out.code, waitsForConfirm: out.waitsForConfirm };
      } catch (error) {
        if (error instanceof PublicApiError && (error.code === "PUBLIC_NETWORK_UNAVAILABLE" || error.status >= 500)) return { ok: false, reason: "unreachable" };
        throw error;
      }
    },
    async uploadFile(file: File): Promise<UploadOutcome> {
      const calls = desk();
      if (calls.uploadFile === undefined) return { ok: false, reason: "off" };
      try {
        // Under the reader's session; a link's ended one only means the human check is owed, which the client solves.
        return { ok: true, file: await calls.uploadFile(file, { name: file.name }) };
      } catch (error) {
        return { ok: false, reason: uploadRefusalOf(error) };
      }
    },
    confirmAgain: (retryKey: string) => deskOf(client).confirmAgain(retryKey),
    withdraw: (retryKey: string) => deskOf(client).withdraw(retryKey),
    peekConfirm: (token: string) => deskOf(client).peekConfirm(token),
    async confirm(token: string): Promise<ConfirmOutcome> {
      const calls = deskOf(client);
      if (calls.confirmAndOpen === undefined) return (await calls.confirm(token)) ? { ok: true, code: null } : { ok: false };
      const out = await calls.confirmAndOpen(token);
      if (out === null) return { ok: false };
      const opened = out.request;
      // The session is the ticket key's (its own link's): read the request there, as that link would open it.
      if (opened === null || opened.key !== "ticket" || linkClient === null) return { ok: true, code: null };
      linkClient.adoptSession({ token: opened.session, expiresAt: opened.expiresAt, level: "verified" });
      reader = { kind: "link", code: opened.code };
      link = null;
      return { ok: true, code: opened.code };
    },
  };
}
