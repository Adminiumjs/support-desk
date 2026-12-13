/**
 * The desk on a real Adminium, through the operator's own session.
 *
 * Served by Adminium at `/apps/helpdesk/staff/`, same origin: it rides the
 * session cookie and sends the session's CSRF token on every write, both read
 * from `surface-config.json` beside the bundle (the connection, the real table
 * names, who is signed in, what their role holds). The desk's own routes
 * (`/desk/:connection/:tickets/…`) answer the queue, who the reader is and
 * the verbs; the setup tables, saved views and a ticket's own rows are plain
 * rows (`/data/…`), each read with this person's grants.
 *
 * A reply that never comes (offline, or the server failed) is a `LostReply`:
 * the queue says it can't reach Support and keeps trying. A refusal is a
 * `DeskError` with the server's code, worded by the screen.
 */
import * as deskCore from "../desk-core/index.ts";
import { configBase } from "../help/config.ts";
import {
  DESK_RIGHTS,
  DeskError,
  LostReply,
  isDeskState,
  isPriority,
  type Agent,
  type Band,
  type BulkAction,
  type BulkOutcome,
  type Change,
  type DeskPort,
  type Filters,
  type Line,
  type LineClock,
  type Me,
  type Named,
  type QueuePage,
  type SavedView,
  type SearchHit,
  type DeskState,
  type Priority,
  type SavedReply,
  type TicketChange,
  type TicketEvent,
  type TicketFile,
  type TicketHead,
  type TicketPerson,
  type TicketMessage,
  type TicketView,
} from "./port.ts";
import { readClocks, waitsForAddress, type ClockRow } from "./ticket-read.ts";
import { initialsOf, tintOf } from "./tiles.ts";

const API = "/api/v1";
const CSRF_HEADER = "x-adminium-csrf";

type Row = Record<string, unknown>;

export interface StaffDeskConfig {
  connectionId: string;
  /** The app's tables, short name → real name. */
  tables: Record<string, string>;
  user: { id: string; name: string } | null;
  csrfToken: string;
  roles: { slug: string; name: string }[];
  timezone: string | null;
  appName: string | null;
  /** The language the signed-in person chose in Adminium. */
  locale: string | null;
}

const text = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);
const record = (v: unknown): Row => (v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Row) : {});
const safeJson = (raw: string): unknown => {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
};
const key = (v: unknown): string | null => (v === null || v === undefined || v === "" ? null : String(v));

/** The staff config served beside the bundle; null when none answers (an older server, or not hosted). */
export async function loadStaffDeskConfig(fetchImpl: typeof fetch = fetch, pathname = window.location.pathname): Promise<StaffDeskConfig | null> {
  try {
    const res = await fetchImpl(`${configBase(import.meta.env.BASE_URL, pathname)}surface-config.json`, { cache: "no-store" });
    if (!res.ok) return null;
    const doc = record(await res.json());
    const connectionId = text(doc["connectionId"]);
    if (connectionId === null) return null;
    const user = record(doc["user"]);
    const access = record(doc["access"]);
    return {
      connectionId,
      tables: Object.fromEntries(Object.entries(record(doc["tables"])).filter((e): e is [string, string] => typeof e[1] === "string" && e[1] !== "")),
      user: text(user["id"]) === null ? null : { id: String(user["id"]), name: text(user["name"]) ?? "" },
      csrfToken: text(doc["csrfToken"]) ?? "",
      roles: (Array.isArray(access["roles"]) ? access["roles"] : []).flatMap((r) => {
        const role = record(r);
        const slug = text(role["slug"]);
        return slug === null ? [] : [{ slug, name: text(role["name"]) ?? slug }];
      }),
      timezone: text(doc["timezone"]),
      appName: text(doc["appName"]),
      locale: text(doc["locale"]),
    };
  } catch {
    // An older server answers this path with the app's index (HTML).
    return null;
  }
}

const BANDS: readonly Band[] = ["missed", "at_risk", "ok", "paused"];
const band = (v: unknown): Band => (BANDS.includes(v as Band) ? (v as Band) : "paused");

function clockOf(v: unknown): LineClock | null {
  if (v === null || typeof v !== "object") return null;
  const c = v as Row;
  const name = c["name"];
  if (name !== "first" && name !== "next" && name !== "resolution") return null;
  return {
    name,
    basis: c["basis"] === "calendar" ? "calendar" : "business",
    band: band(c["band"]),
    target: Number(c["target"] ?? 0),
    left: Number(c["left"] ?? 0),
    dueAt: text(c["dueAt"]),
    noHours: c["noHours"] === true,
  };
}

/** A line as the server sent it; what this reader's role does not show comes as null. */
export function lineOf(v: unknown): Line {
  const l = record(v);
  const row = record(l["row"]);
  const state = row["state"];
  const priority = row["priority"];
  return {
    id: String(row["id"]),
    code: text(row["code"]) ?? String(row["id"]),
    subject: text(row["subject"]) ?? "",
    name: text(row["name"]),
    snippet: text(row["body"]) ?? "",
    state: isDeskState(state) ? state : "open",
    priority: isPriority(priority) ? priority : "normal",
    teamId: key(row["team_id"]),
    assigneeId: key(row["assignee_id"]),
    topicId: key(row["topic_id"]),
    inboxId: key(row["inbox_id"]),
    productId: key(row["product_id"]),
    source: text(row["source"]),
    addressState: text(row["address_state"]),
    createdAt: text(row["created_at"]) ?? "",
    updatedAt: text(row["updated_at"]),
    unconfirmedUntil: text(row["unconfirmed_until"]),
    erased: [true, 1, "1", "true"].includes(row["link_stopped"] as never),
    band: band(l["band"]),
    clock: clockOf(l["clock"]),
  };
}

export function staffDeskPort(
  config: StaffDeskConfig,
  fetchImpl: typeof fetch = (...args) => fetch(...args),
  /** The config read again, for a fresh CSRF token after a new sign-in. */
  reload: () => Promise<StaffDeskConfig | null> = () => loadStaffDeskConfig(fetchImpl),
): DeskPort {
  const conn = encodeURIComponent(config.connectionId);
  const real = (ref: string): string => config.tables[ref] ?? ref;
  const desk = (rest: string) => `/desk/${conn}/${encodeURIComponent(real("tickets"))}${rest}`;
  const data = (ref: string, rest = "") => `/data/${conn}/${encodeURIComponent(real(ref))}${rest}`;
  let csrf = config.csrfToken;
  let skew = 0;

  /**
   * How the server serves each of these files (`POST /files/resolve`): a mail's
   * file says `preview` or `download`; any other says nothing. A lost answer
   * leaves every file to its type and scan, never a picture the server refuses.
   */
  async function servedOf(ids: readonly string[]): Promise<Map<string, "preview" | "download">> {
    const out = new Map<string, "preview" | "download">();
    for (let i = 0; i < ids.length; i += 200) {
      try {
        const reply = (await send("POST", "/files/resolve", { refs: ids.slice(i, i + 200) })) as { data: Record<string, { served?: unknown } | null> };
        for (const [id, view] of Object.entries(reply.data)) {
          if (view?.served === "preview" || view?.served === "download") out.set(id, view.served);
        }
      } catch {
        // Not known: the screen's own rule stands.
      }
    }
    return out;
  }

  async function send(method: string, path: string, body?: unknown, again = true): Promise<unknown> {
    const headers: Record<string, string> = { accept: "application/json" };
    if (method !== "GET") headers[CSRF_HEADER] = csrf;
    if (body !== undefined) headers["content-type"] = "application/json";
    let res: Response;
    try {
      res = await fetchImpl(`${API}${path}`, { method, credentials: "same-origin", headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    } catch (cause) {
      throw new LostReply(cause);
    }
    if (res.status >= 500) throw new LostReply(res.status);
    if (res.status === 204) return null;
    let doc: unknown = null;
    try {
      doc = await res.json();
    } catch {
      if (res.ok) return null;
    }
    if (res.ok) return doc;
    const error = record(record(doc)["error"]);
    const code = text(error["code"]) ?? "ERROR";
    // A token from before a fresh sign-in is refused once: the fresh one is read and the call sent again.
    if (res.status === 403 && code === "CSRF_FAILED" && again) {
      const fresh = await reload();
      if (fresh !== null && (fresh.user?.id ?? null) !== (config.user?.id ?? null)) throw new DeskError(401, "SESSION_CHANGED");
      if (fresh !== null) csrf = fresh.csrfToken;
      return send(method, path, body, false);
    }
    // A refusal names its reason in its details when the code is a general one (a 403's FORBIDDEN, a 422's VALIDATION_FAILED).
    const details = record(error["details"]);
    const reason = text(details["reason"]);
    throw new DeskError(res.status, reason ?? code, text(error["message"]) ?? code, details);
  }

  const list = async (ref: string, q: Record<string, string | number> = {}): Promise<Row[]> => {
    const search = new URLSearchParams(Object.entries({ limit: 200, ...q }).map(([k, v]) => [k, String(v)]));
    return ((await send("GET", data(ref, `?${search.toString()}`))) as { data: Row[] }).data;
  };

  return {
    kind: "staff",
    now: () => Date.now() + skew,
    zone: () => config.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
    async me() {
      const doc = record(record(await send("GET", desk("/me")))["data"]);
      const agent = doc["agent"] === null ? null : record(doc["agent"]);
      const rights = record(doc["rights"]);
      return {
        agentId: agent === null ? null : String(agent["id"]),
        name: (agent === null ? null : text(agent["name"])) ?? config.user?.name ?? "",
        role: config.roles[0]?.name ?? "",
        teams: (Array.isArray(doc["teams"]) ? doc["teams"] : []).map(String),
        rights: Object.fromEntries(DESK_RIGHTS.map((r) => [r, rights[r] === true])) as Me["rights"],
        // An active agent works tickets; so does a desk admin who is not one (the operator who set the desk up).
        works: (agent !== null && agent["active"] === true) || rights["settings"] === true,
      };
    },
    async setup() {
      const read = async (ref: string): Promise<Row[]> => {
        try {
          return await list(ref);
        } catch (error) {
          // A table this role may not read lists nothing: its filter offers Any only.
          if (error instanceof DeskError) return [];
          throw error;
        }
      };
      const [inboxes, teams, agents, members, topics, tags, products] = await Promise.all(["inboxes", "teams", "agents", "team_members", "topics", "tags", "products"].map(read));
      const named = (rows: Row[] | undefined): Named[] => (rows ?? []).map((r) => ({ id: String(r["id"]), name: text(r["name"]) ?? String(r["id"]) }));
      return {
        business: config.appName ?? "",
        inboxes: named(inboxes),
        teams: named(teams),
        agents: (agents ?? []).map((a, i): Agent => {
          const id = String(a["id"]);
          const name = text(a["name"]) ?? id;
          return {
            id,
            name,
            active: a["active"] === true || a["active"] === 1,
            teams: (members ?? []).filter((m) => String(m["agent_id"]) === id).map((m) => String(m["team_id"])),
            userId: key(a["user_id"]),
            initials: initialsOf(name),
            tint: tintOf(i),
          };
        }),
        topics: named(topics),
        tags: named(tags),
        products: named(products),
      };
    },
    async queue(view, filters: Filters, cursor) {
      const search = new URLSearchParams({ view, limit: "50" });
      for (const [k, v] of Object.entries(filters)) if (v !== undefined && v !== "") search.set(k, v);
      if (cursor !== undefined && cursor !== null) search.set("cursor", cursor);
      const doc = record(record(await send("GET", desk(`/queue?${search.toString()}`)))["data"]);
      const now = Date.parse(String(doc["now"]));
      if (Number.isFinite(now)) skew = now - Date.now();
      const counts = record(doc["counts"]);
      return {
        now: String(doc["now"]),
        view,
        lines: (Array.isArray(doc["lines"]) ? doc["lines"] : []).map(lineOf),
        next: text(doc["next"]),
        counts: {
          all: Number(counts["all"] ?? 0),
          mine: Number(counts["mine"] ?? 0),
          unassigned: Number(counts["unassigned"] ?? 0),
          at_risk: Number(counts["at_risk"] ?? 0),
          missed: Number(counts["missed"] ?? 0),
          unconfirmed: Number(counts["unconfirmed"] ?? 0),
        },
      } satisfies QueuePage;
    },
    async bulk(tickets, action: BulkAction) {
      const body = action.kind === "tags" ? { tickets, action: { kind: "tags", add: action.add, remove: [] } } : { tickets, action };
      const doc = record(await send("POST", desk("/bulk"), body));
      return (Array.isArray(doc["data"]) ? doc["data"] : []).map((one): BulkOutcome => {
        const o = record(one);
        const outcome = o["outcome"] === "done" || o["outcome"] === "refused" ? o["outcome"] : "not_run";
        return { ticket: String(o["ticket"]), outcome, code: text(o["code"]) };
      });
    },
    async savedViews() {
      const rows = await list("saved_views", { order: "position,id" });
      return rows.map((r): SavedView => ({ id: String(r["id"]), name: text(r["name"]) ?? "", filters: filtersOf(r["filters"]) }));
    },
    async saveView(name, filters) {
      const doc = record(await send("POST", data("saved_views"), { values: { name, filters, position: Date.now() % 1_000_000 }, clientKey: crypto.randomUUID() }));
      const row = record(doc["data"]);
      return { id: String(row["id"]), name, filters };
    },
    async removeView(id) {
      await send("DELETE", data("saved_views", `/${encodeURIComponent(id)}?confirm=true`));
    },
    async search(q) {
      const words = q.trim();
      if (words.length < 2) return [];
      const [tickets, customers] = await Promise.all([
        list("tickets", { q: words, limit: 6, order: "created_at.desc" }).catch(() => [] as Row[]),
        list("customers", { q: words, limit: 4 }).catch(() => [] as Row[]),
      ]);
      return [
        ...tickets.filter((t) => t["merged_into"] === null || t["merged_into"] === undefined).map((t): SearchHit => ({ kind: "ticket", id: String(t["id"]), title: text(t["subject"]) ?? "", meta: text(t["code"]) ?? "", sub: text(t["name"]) ?? "" })),
        ...customers.filter((c) => c["erased_at"] === null || c["erased_at"] === undefined).map((c): SearchHit => ({ kind: "customer", id: String(c["id"]), title: text(c["name"]) ?? "", meta: "", sub: "" })),
      ];
    },
    async ticket(code) {
      const where = (column: string, value: unknown) => JSON.stringify({ column, op: "eq", value });
      const [row] = await list("tickets", { where: where("code", code), limit: 1 });
      if (row === undefined) throw new DeskError(404, "NOT_FOUND");
      const id = String(row["id"]);
      const of = (ref: string, order = "created_at,id", limit = 200) => list(ref, { where: where("ticket_id", row["id"]), order, limit }).catch(() => [] as Row[]);
      const one = async (ref: string, value: unknown): Promise<Row | null> =>
        value === null || value === undefined ? null : ((await list(ref, { where: where("id", value), limit: 1 }).catch(() => [] as Row[]))[0] ?? null);
      const customerId = key(row["customer_id"]);
      const [messages, notes, events, files, noteFiles, people, tags, chatLines, clocks, customer, emails, past, mergedInto, followUpOf, team, agents] = await Promise.all([
        of("ticket_messages"),
        of("ticket_notes"),
        of("ticket_events", "at,id"),
        of("ticket_files"),
        of("ticket_note_files"),
        of("ticket_people", "added_at,id"),
        of("ticket_tags", "id"),
        of("ticket_chat_lines", "at,id"),
        of("ticket_clocks", "round,id"),
        one("customers", customerId),
        customerId === null ? Promise.resolve([] as Row[]) : list("customer_emails", { where: where("customer_id", customerId) }).catch(() => [] as Row[]),
        customerId === null ? Promise.resolve([] as Row[]) : list("tickets", { where: where("customer_id", customerId), order: "created_at.desc", limit: 6 }).catch(() => [] as Row[]),
        one("tickets", row["merged_into"]),
        one("tickets", row["follow_up_of"]),
        one("teams", row["team_id"]),
        list("agents").catch(() => [] as Row[]),
      ]);
      // The clocks run on the ticket team's hours.
      const hoursId = team?.["hours_id"] ?? null;
      const [hours, spans, closed] = await Promise.all([
        one("hours", hoursId),
        hoursId === null ? Promise.resolve([] as Row[]) : list("hour_spans", { where: where("hours_id", hoursId) }).catch(() => [] as Row[]),
        hoursId === null ? Promise.resolve([] as Row[]) : list("closed_days", { where: where("hours_id", hoursId) }).catch(() => [] as Row[]),
      ]);
      const calendar = deskCore.workingCalendar({
        zone: text(hours?.["time_zone"]) ?? config.timezone ?? "UTC",
        week: deskCore.weekFromSpans(spans.map((sp) => ({ weekday: sp["weekday"], starts: sp["starts"], ends: sp["ends"] }))),
        closed: closed.map((d) => String(d["day"]).slice(0, 10)),
      });
      const agentOfUser = new Map(agents.map((a) => [String(a["user_id"]), String(a["id"])]));
      const served = await servedOf([...files, ...noteFiles].map((f) => String(f["file_id"] ?? "")).filter((x) => x !== ""));
      const fileOf = (f: Row): TicketFile => {
        const fileId = String(f["file_id"] ?? "");
        const how = served.get(fileId);
        return { id: String(f["id"]), fileId, name: text(f["name"]) ?? "", type: text(f["type"]) ?? "", size: Number(f["size"] ?? 0), scan: f["scanned"] === "clean" || f["scanned"] === "infected" || f["scanned"] === "failed" ? f["scanned"] : "not_scanned", ...(how === undefined ? {} : { served: how }) };
      };
      const codeOf = async (value: unknown): Promise<string | null> => (value === null || value === undefined ? null : (text((await one("tickets", value))?.["code"]) ?? String(value)));
      const fromCodes = new Map<string, string | null>();
      for (const r of [...messages, ...notes]) {
        const from = key(r["merged_from"]);
        if (from !== null && !fromCodes.has(from)) fromCodes.set(from, await codeOf(from));
      }
      const head: TicketHead = {
        id,
        code: text(row["code"]) ?? code,
        subject: text(row["subject"]) ?? "",
        name: text(row["name"]),
        email: text(row["email"]),
        state: String(row["state"]) as DeskState,
        priority: String(row["priority"]) as Priority,
        teamId: key(row["team_id"]),
        assigneeId: key(row["assignee_id"]),
        inboxId: key(row["inbox_id"]),
        topicId: key(row["topic_id"]),
        productId: key(row["product_id"]),
        orderRef: text(row["order_ref"]),
        serial: text(row["serial"]),
        source: text(row["source"]),
        addressState: text(row["address_state"]),
        customerId,
        threadVersion: Number(row["thread_version"] ?? 0),
        mergedInto: mergedInto === null ? null : { id: String(mergedInto["id"]), code: text(mergedInto["code"]) ?? String(mergedInto["id"]) },
        spamAt: text(row["spam_at"]),
        followUpOf: followUpOf === null ? null : { id: String(followUpOf["id"]), code: text(followUpOf["code"]) ?? String(followUpOf["id"]) },
        createdAt: String(row["created_at"]),
        linkStopped: row["link_stopped"] === true || row["link_stopped"] === 1,
      };
      const clockRows: ClockRow[] = clocks.map((c) => ({
        name: String(c["name"]) as ClockRow["name"],
        round: Number(c["round"] ?? 1),
        basis: c["basis"] === "calendar" ? "calendar" : "business",
        target: Number(c["target_min"] ?? 0),
        used: Number(c["used_min"] ?? 0),
        runningSince: text(c["running_since"]),
        missAt: text(c["miss_at"]),
        stoppedAt: text(c["stopped_at"]),
        outcome: (text(c["outcome"]) as ClockRow["outcome"]) ?? null,
      }));
      const seenPast = past.filter((p) => String(p["id"]) !== id);
      return {
        ticket: head,
        messages: messages.map((m) => ({
          id: String(m["id"]),
          side: String(m["side"]) as TicketMessage["side"],
          authorId: key(m["author_id"]),
          body: text(m["body"]) ?? "",
          fullText: text(m["full_text"]),
          source: text(m["source"]),
          delivery: (text(m["delivery"]) as TicketMessage["delivery"]) ?? null,
          thenState: (text(m["then_state"]) as DeskState | null) ?? null,
          createdAt: String(m["created_at"]),
          mergedFrom: fromCodes.get(key(m["merged_from"]) ?? "") ?? null,
          files: files.filter((f) => String(f["message_id"]) === String(m["id"])).map(fileOf),
        })),
        notes: notes.map((n) => ({
          id: String(n["id"]),
          authorId: key(n["author_id"]),
          body: text(n["body"]) ?? "",
          createdAt: String(n["created_at"]),
          mergedFrom: fromCodes.get(key(n["merged_from"]) ?? "") ?? null,
          files: noteFiles.filter((f) => String(f["note_id"]) === String(n["id"])).map(fileOf),
        })),
        events: events.map((e): TicketEvent => {
          const by = key(e["by_user_id"]);
          const raw = e["data"];
          const data = typeof raw === "string" ? record(safeJson(raw)) : record(raw);
          return { id: String(e["id"]), kind: String(e["kind"]), byAgentId: by === null ? null : (agentOfUser.get(by) ?? null), byCustomer: e["kind"] === "state" && data["why"] === "customer-reply", from: (text(e["from_state"]) as DeskState | null) ?? null, to: (text(e["to_state"]) as DeskState | null) ?? null, data, at: String(e["at"]) };
        }),
        people: people.map((p) => ({ id: String(p["id"]), address: text(p["address"]) ?? "", name: text(p["name"]), state: p["state"] === "pending" ? "pending" : "kept", addedAt: String(p["added_at"]) })),
        tags: tags.map((g) => String(g["tag_id"])),
        chat: chatLines.map((c) => ({ id: String(c["chat_message_id"] ?? c["id"]), side: c["side"] === "agent" ? "agent" : c["side"] === "system" ? "system" : "visitor", body: text(c["body"]) ?? "", at: String(c["at"]) })),
        clocks: head.mergedInto === null ? readClocks(clockRows, calendar, Date.now() + skew, waitsForAddress(head)) : [],
        customer:
          customer === null
            ? null
            : {
                id: String(customer["id"]),
                name: text(customer["name"]) ?? "",
                since: text(customer["created_at"]),
                language: text(customer["language"]),
                erased: text(customer["erased_at"]) !== null,
                emails: emails.map((e) => ({ address: text(e["address"]) ?? "", confirmed: e["state"] === "confirmed" })),
              },
        past: seenPast.slice(0, 5).map((p) => ({ id: String(p["id"]), code: text(p["code"]) ?? "", subject: text(p["subject"]) ?? "", state: String(p["state"]) as DeskState, createdAt: String(p["created_at"]) })),
        // The server lists only the tickets this person reaches; it does not count the others.
        pastHidden: 0,
      } satisfies TicketView;
    },
    async reply(ticket, input) {
      const doc = record(record(await send("POST", desk(`/tickets/${encodeURIComponent(ticket)}/reply`), { body: input.body, version: input.version, then: input.then, retryKey: input.retryKey, files: input.files }))["data"]);
      return { message: String(doc["message"] ?? ""), delivery: String(doc["delivery"] ?? "") };
    },
    async note(ticket, body, files) {
      await send("POST", desk(`/tickets/${encodeURIComponent(ticket)}/notes`), files.length === 0 ? { body } : { body, files });
    },
    async change(ticket, change: TicketChange) {
      const path = (verb: string) => desk(`/tickets/${encodeURIComponent(ticket)}/${verb}`);
      switch (change.kind) {
        case "state":
          await send("POST", path("state"), { state: change.state });
          return;
        case "priority":
          await send("POST", path("priority"), { priority: change.priority });
          return;
        case "assign":
          await send("POST", path("assign"), { assignee: change.assignee });
          return;
        case "take":
          await send("POST", path("take"));
          return;
        case "team":
          await send("POST", path("team"), { team: change.team });
          return;
        case "tags":
          await send("POST", path("tags"), { add: change.add, remove: change.remove });
          return;
      }
    },
    async resend(ticket, message) {
      await send("POST", desk(`/tickets/${encodeURIComponent(ticket)}/messages/${encodeURIComponent(message)}/resend`));
    },
    async savedReplies() {
      const doc = record(await send("GET", desk("/macros")));
      return (Array.isArray(doc["data"]) ? doc["data"] : []).map((one): SavedReply => {
        const m = record(one);
        const a = record(m["actions"]);
        return { id: String(m["id"]), name: text(m["name"]) ?? "", scope: m["scope"] === "personal" ? "personal" : "shared", body: text(m["body"]) ?? "", actions: { state: text(a["state"]), priority: text(a["priority"]), assignee: text(a["assignee"]), team: text(a["team"]), tag: text(a["tag"]) } };
      });
    },
    async fillReply(ticket, reply) {
      const doc = record(record(await send("GET", desk(`/tickets/${encodeURIComponent(ticket)}/macros/${encodeURIComponent(reply)}`)))["data"]);
      const words = (v: unknown) => (Array.isArray(v) ? v.map(String) : []);
      return { text: text(doc["text"]) ?? "", missing: words(doc["missing"]), unknown: words(doc["unknown"]) };
    },
    async upload(file) {
      const search = new URLSearchParams({ filename: file.name, connectionId: config.connectionId, table: real("ticket_files") });
      let res: Response;
      try {
        res = await fetchImpl(`${API}/files?${search.toString()}`, { method: "POST", credentials: "same-origin", headers: { [CSRF_HEADER]: csrf, "content-type": file.type === "" ? "application/octet-stream" : file.type }, body: file });
      } catch (cause) {
        throw new LostReply(cause);
      }
      if (res.status >= 500) throw new LostReply(res.status);
      const doc = record(await res.json().catch(() => null));
      if (!res.ok) {
        const error = record(doc["error"]);
        throw new DeskError(res.status, text(record(error["details"])["reason"]) ?? text(error["code"]) ?? "UPLOAD_REFUSED", text(error["message"]) ?? "");
      }
      const view = record(doc["data"]);
      return { id: String(view["id"]), name: text(view["filename"]) ?? file.name, size: Number(view["sizeBytes"] ?? file.size) };
    },
    async mergeCandidates(ticket) {
      // The ticket by its id, as the merge picker names it (not its code).
      const [row] = await list("tickets", { where: JSON.stringify({ column: "id", op: "eq", value: ticket }), limit: 1 });
      if (row === undefined) throw new DeskError(404, "NOT_FOUND");
      const t = { id: String(row["id"]), customerId: key(row["customer_id"]), email: text(row["email"]) };
      const where = t.customerId !== null ? { column: "customer_id", op: "eq", value: t.customerId } : t.email !== null ? { column: "email", op: "eq", value: t.email } : null;
      if (where === null) return [];
      const rows = await list("tickets", { where: JSON.stringify(where), order: "created_at.desc", limit: 50 });
      return rows
        // A ticket marked as spam takes no merge until it is let back in.
        .filter((r) => String(r["id"]) !== t.id && (r["merged_into"] === null || r["merged_into"] === undefined) && (r["spam_at"] === null || r["spam_at"] === undefined) && r["state"] !== "closed")
        .map((r) => ({ id: String(r["id"]), code: text(r["code"]) ?? "", subject: text(r["subject"]) ?? "", state: String(r["state"]) as DeskState, createdAt: String(r["created_at"]) }));
    },
    async merge(ticket, into) {
      await send("POST", desk(`/tickets/${encodeURIComponent(ticket)}/merge`), { into });
    },
    async unmerge(ticket) {
      const doc = record(record(await send("POST", desk(`/tickets/${encodeURIComponent(ticket)}/unmerge`)))["data"]);
      return { stayed: Number(doc["stayed"] ?? 0) };
    },
    async split(ticket, messages, subject) {
      const doc = record(record(await send("POST", desk(`/tickets/${encodeURIComponent(ticket)}/split`), { messages, subject }))["data"]);
      return { code: text(doc["code"]) ?? "" };
    },
    async spam(ticket) {
      await send("POST", desk(`/tickets/${encodeURIComponent(ticket)}/spam`));
    },
    async notSpam(ticket, always) {
      await send("POST", desk(`/tickets/${encodeURIComponent(ticket)}/not-spam`), { always });
    },
    async cc(ticket, change) {
      const doc = record(record(await send("POST", desk(`/tickets/${encodeURIComponent(ticket)}/cc`), change))["data"]);
      return (Array.isArray(doc["people"]) ? doc["people"] : []).map((one): TicketPerson => {
        const p = record(one);
        return { id: String(p["id"]), address: text(p["address"]) ?? "", name: text(p["name"]), state: p["state"] === "pending" ? "pending" : "kept", addedAt: new Date(Date.now() + skew).toISOString() };
      });
    },
    async confirmAsk(ticket) {
      const doc = record(record(await send("POST", desk(`/tickets/${encodeURIComponent(ticket)}/confirm-ask`)))["data"]);
      return { againAt: Number(doc["againAt"] ?? 0) };
    },
    async followUp(ticket) {
      const doc = record(record(await send("POST", desk(`/tickets/${encodeURIComponent(ticket)}/follow-up`), { subject: null }))["data"]);
      return { code: text(doc["code"]) ?? "", created: doc["created"] === true };
    },
    listen(on: (change: Change) => void, back: () => void) {
      const stop = new AbortController();
      const url = `${API}/events?channels=${encodeURIComponent(`widget-data:${config.connectionId}:${real("tickets")}`)}`;
      void (async () => {
        for (let round = 0; !stop.signal.aborted; round += 1) {
          try {
            const res = await fetchImpl(url, { credentials: "same-origin", headers: { accept: "text/event-stream" }, signal: stop.signal });
            // Refused (signed out, or a table this person may not hear): asking again changes nothing.
            if (res.status === 401 || res.status === 403) return;
            if (res.ok && res.body !== null) {
              // A change made while the stream was down was never heard: read again now it is back.
              if (round > 0) back();
              const reader = res.body.getReader();
              const decoder = new TextDecoder();
              let held = "";
              for (;;) {
                const { done, value } = await reader.read();
                if (done) break;
                held += decoder.decode(value, { stream: true });
                for (let end = held.indexOf("\n\n"); end !== -1; end = held.indexOf("\n\n")) {
                  const block = held.slice(0, end);
                  held = held.slice(end + 2);
                  const event = block
                    .split("\n")
                    .find((l) => l.startsWith("event:"))
                    ?.slice(6)
                    .trim();
                  const line = block.split("\n").find((l) => l.startsWith("data:"));
                  if (line === undefined) continue;
                  try {
                    const frame = record(JSON.parse(line.slice(5).trim()));
                    // `{ channel, type: "record.created", data: { type, pk, row }, ts }`
                    const what = text(frame["type"]) ?? text(record(frame["data"])["type"]) ?? event ?? "";
                    if (!what.startsWith("record.")) continue;
                    const id = key(record(frame["data"])["pk"]);
                    on({ kind: what.endsWith("created") ? "created" : "updated", id });
                  } catch {
                    // A frame that is not one is dropped: the next read is the truth.
                  }
                }
              }
            }
          } catch {
            // The line dropped: wait, then ask again, unless the screen has gone.
          }
          if (stop.signal.aborted) return;
          await new Promise((resolve) => setTimeout(resolve, Math.min(1000 * 2 ** round, 15_000)));
        }
      })();
      return () => stop.abort();
    },
  };
}

/** A saved view's filters as its JSON column holds them; anything else is dropped. */
export function filtersOf(v: unknown): Filters {
  let doc = v;
  if (typeof doc === "string") {
    try {
      doc = JSON.parse(doc);
    } catch {
      return {};
    }
  }
  const out: Filters = {};
  for (const [k, value] of Object.entries(record(doc))) {
    if (typeof value !== "string" || value === "") continue;
    if (["inbox", "team", "assignee", "state", "priority", "topic", "tag", "product"].includes(k)) out[k as keyof Filters] = value;
  }
  return out;
}
