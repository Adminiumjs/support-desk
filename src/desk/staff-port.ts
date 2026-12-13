/**
 * The desk on a real Adminium, through the operator's own session.
 *
 * Served by Adminium at `/apps/helpdesk/staff/`, same origin: it rides the
 * session cookie and sends the session's CSRF token on every write, both read
 * from `surface-config.json` beside the bundle (the connection, the real table
 * names, who is signed in, what their role holds). The desk's own routes
 * (`/desk/:connection/:tickets/…`) answer the queue, who the reader is and
 * the verbs; the setup tables and saved views are plain rows (`/data/…`).
 *
 * A reply that never comes (offline, or the server failed) is a `LostReply`:
 * the queue says it can't reach Support and keeps trying. A refusal is a
 * `DeskError` with the server's code, worded by the screen.
 */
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
} from "./port.ts";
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
    const reason = text(record(error["details"])["reason"]);
    throw new DeskError(res.status, reason ?? code, text(error["message"]) ?? code);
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
        list("tickets", { q: words, limit: 6, order: "-created_at" }).catch(() => [] as Row[]),
        list("customers", { q: words, limit: 4 }).catch(() => [] as Row[]),
      ]);
      return [
        ...tickets.filter((t) => t["merged_into"] === null || t["merged_into"] === undefined).map((t): SearchHit => ({ kind: "ticket", id: String(t["id"]), title: text(t["subject"]) ?? "", meta: text(t["code"]) ?? "", sub: text(t["name"]) ?? "" })),
        ...customers.filter((c) => c["erased_at"] === null || c["erased_at"] === undefined).map((c): SearchHit => ({ kind: "customer", id: String(c["id"]), title: text(c["name"]) ?? "", meta: "", sub: "" })),
      ];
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
