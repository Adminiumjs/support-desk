/**
 * The desk's records on a real Adminium, through the operator's own session
 * (the same config and CSRF token as the queue's port, `staff-port.ts`).
 *
 *   customers        the desk's own list (`/desk/…/customers`: the last real
 *                    contact and the open count are the server's sums); a
 *                    customer's profile, addresses and requests as plain rows,
 *                    each read with this person's grants and reach
 *   no to surveys    Adminium's consent log (`/consent/panel`, purpose
 *                    `surveys`), never a column of the app
 *   export, erase    Adminium's own privacy doors (`/privacy/…`), by the
 *                    customer's one sign-in address: the right is Adminium's
 *                    privacy right, which the server checks, never the desk's.
 *                    Where several people share the address, they name whom
 *                    they are about (`address-people.ts`)
 *   help centre      its tables as plain rows (the knowledge role's grants)
 *   saved replies    `macros` as plain rows: the server's row limits keep a
 *                    person to the shared ones and their own, and only the
 *                    desk's macros right writes a shared one
 */
import { configBase } from "../help/config.ts";
import { addressPeople } from "./address-people.ts";
import { DeskError, LostReply, isDeskState, isPriority, type DeskState } from "./port.ts";
import type {
  ArticleVisibility,
  CustomerChat,
  CustomerPage,
  CustomerView,
  ErasePreview,
  EraseItem,
  ExportFacts,
  ExportNote,
  ExportState,
  KbArticle,
  KbArticleLine,
  KbCategory,
  KbMiss,
  RecordsPort,
  ReplyRecord,
} from "./records-port.ts";
import type { StaffDeskConfig } from "./staff-port.ts";

const API = "/api/v1";
const CSRF_HEADER = "x-adminium-csrf";
type Row = Record<string, unknown>;

const text = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);
const record = (v: unknown): Row => (v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Row) : {});
const key = (v: unknown): string | null => (v === null || v === undefined || v === "" ? null : String(v));
const num = (v: unknown): number => (typeof v === "number" ? v : Number(v ?? 0) || 0);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const VISIBILITY: readonly ArticleVisibility[] = ["draft", "public", "internal"];
const OPEN: readonly DeskState[] = ["new", "open", "waiting", "on_hold"];
/** The most votes read to count an article's "helpful": past that the counts say "at least". */
const VOTE_PAGES = 10;

/** A title as an address part: the server keeps it unique, so a clash gets a number. */
export function slugOf(title: string): string {
  const base = title
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 100);
  return base === "" ? "article" : base;
}

/** The staff config as the page serves it, for its table grants. */
const servedSurface = (fetchImpl: typeof fetch) => (): Promise<unknown> =>
  fetchImpl(`${configBase(import.meta.env.BASE_URL, window.location.pathname)}surface-config.json`, { cache: "no-store" })
    .then((res) => (res.ok ? res.json() : null))
    .catch(() => null) as Promise<unknown>;

export function staffRecordsPort(config: StaffDeskConfig, fetchImpl: typeof fetch = (...args) => fetch(...args), surface: () => Promise<unknown> = servedSurface(fetchImpl)): RecordsPort {
  const conn = encodeURIComponent(config.connectionId);
  const real = (ref: string): string => config.tables[ref] ?? ref;
  const desk = (rest: string) => `/desk/${conn}/${encodeURIComponent(real("tickets"))}${rest}`;
  const data = (ref: string, rest = "") => `/data/${conn}/${encodeURIComponent(real(ref))}${rest}`;
  const csrf = config.csrfToken;

  async function send(method: string, path: string, body?: unknown): Promise<unknown> {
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
    const reason = text(record(error["details"])["reason"]);
    throw new DeskError(res.status, reason ?? text(error["code"]) ?? "ERROR", text(error["message"]) ?? "");
  }
  const rows = async (ref: string, q: Record<string, string | number> = {}): Promise<Row[]> => {
    const search = new URLSearchParams(Object.entries({ limit: 200, ...q }).map(([k, v]) => [k, String(v)]));
    return list(record(await send("GET", data(ref, `?${search.toString()}`)))["data"]) as Row[];
  };
  const where = (...conditions: { column: string; op: string; value?: unknown }[]) => JSON.stringify(conditions.length === 1 ? conditions[0] : { and: conditions });
  const one = async (ref: string, id: string): Promise<Row> => {
    const [row] = await rows(ref, { where: where({ column: "id", op: "eq", value: id }), limit: 1 });
    if (row === undefined) throw new DeskError(404, "NOT_FOUND");
    return row;
  };
  // The help centre's and the replies' tables keep no retry key, so a create sends none.
  const create = async (ref: string, values: Row): Promise<Row> => record(record(await send("POST", data(ref), { values }))["data"]);
  const update = async (ref: string, id: string, values: Row): Promise<Row> => record(record(await send("PATCH", data(ref, `/${encodeURIComponent(id)}`), { values }))["data"]);
  /** A customer's one sign-in address: what Adminium's privacy doors find a person by. */
  const addressOf = async (id: string): Promise<string> => {
    const address = text((await one("customers", id))["email"]);
    if (address === null) throw new DeskError(422, "NO_ADDRESS");
    return address;
  };
  const agentByUser = async (): Promise<Map<string, string>> => new Map((await rows("agents").catch(() => [] as Row[])).map((a) => [String(a["user_id"]), String(a["id"])]));

  const exportOf = (v: unknown): ExportState => {
    const e = record(v);
    const status = e["status"];
    const at = (x: unknown) => (typeof x === "number" ? new Date(x).toISOString() : text(x));
    return {
      id: String(e["id"]),
      status: status === "ready" || status === "failed" || status === "expired" || status === "running" ? status : "queued",
      requestedAt: at(e["requestedAt"]) ?? at(e["createdAt"]) ?? new Date().toISOString(),
      expiresAt: at(e["expiresAt"]),
    };
  };
  const articleLine = (a: Row, votes: Map<string, { yes: number; no: number }>): KbArticleLine => ({
    id: String(a["id"]),
    title: text(a["title"]) ?? "",
    categoryId: key(a["category_id"]) ?? "",
    visibility: VISIBILITY.includes(a["visibility"] as ArticleVisibility) ? (a["visibility"] as ArticleVisibility) : "draft",
    language: text(a["language"]) ?? "en-US",
    updatedAt: text(a["updated_at"]) ?? text(a["published_at"]),
    helpful: votes.get(String(a["id"])) ?? { yes: 0, no: 0 },
  });
  const votesOf = async (articles: string[] | null): Promise<Map<string, { yes: number; no: number }>> => {
    const out = new Map<string, { yes: number; no: number }>();
    for (let page = 0; page < VOTE_PAGES; page += 1) {
      const q: Record<string, string | number> = { offset: page * 200, order: "id" };
      if (articles !== null) q["where"] = where({ column: "article_id", op: "in", value: articles });
      const found = await rows("kb_votes", q).catch(() => [] as Row[]);
      for (const v of found) {
        const id = String(v["article_id"]);
        const held = out.get(id) ?? { yes: 0, no: 0 };
        if (v["helpful"] === true || v["helpful"] === 1) held.yes += 1;
        else held.no += 1;
        out.set(id, held);
      }
      if (found.length < 200) break;
    }
    return out;
  };
  const replyOf = (m: Row, agents: Map<string, string>): ReplyRecord => ({
    id: String(m["id"]),
    name: text(m["name"]) ?? "",
    body: text(m["body"]) ?? "",
    scope: m["scope"] === "personal" ? "personal" : "shared",
    ownerAgentId: m["scope"] === "personal" ? (agents.get(String(m["owner_user_id"])) ?? null) : null,
    active: m["active"] !== false && m["active"] !== 0,
    actions: {
      state: isDeskState(m["set_state"]) ? m["set_state"] : null,
      priority: isPriority(m["set_priority"]) ? m["set_priority"] : null,
      assignee: key(m["set_assignee_id"]),
      team: key(m["set_team_id"]),
      tag: key(m["add_tag_id"]),
    },
  });

  return {
    async may() {
      // Adminium's privacy right comes with the desk's own answer about this person; the help centre's
      // writes are the table grants the staff config lists for the app's tables.
      const [me, access] = await Promise.all([send("GET", desk("/me")).catch(() => null), surface().catch(() => null)]);
      const rights = record(record(record(me)["data"])["rights"]);
      const tables = record(record(record(access)["access"])["tables"]);
      return { privacy: rights["privacy"] === true, kb: list(tables["kb_articles"]).includes("update") };
    },
    async customers(q, offset) {
      const search = new URLSearchParams({ offset: String(offset), limit: "50" });
      if (q.trim() !== "") search.set("q", q.trim());
      const doc = record(record(await send("GET", desk(`/customers?${search.toString()}`)))["data"]);
      return {
        total: num(doc["total"]),
        lines: list(doc["lines"]).map((v) => {
          const l = record(v);
          return { id: String(l["id"]), name: text(l["name"]) ?? "", address: text(l["address"]), lastContactAt: text(l["lastContactAt"]), open: num(l["open"]) };
        }),
      } satisfies CustomerPage;
    },
    async noSurveys(id) {
      const panel = await send("POST", "/consent/panel", { connectionId: config.connectionId, table: real("customers"), recordId: id }).catch(() => null);
      if (panel === null) return null;
      return list(record(record(panel)["data"])["purposes"]).map(record).find((p) => p["purpose"] === "surveys")?.["state"] === "no";
    },
    async customer(id) {
      const c = await one("customers", id);
      const erasedAt = text(c["erased_at"]);
      const byCustomer = where({ column: "customer_id", op: "eq", value: c["id"] });
      const [emails, tickets, panel] = await Promise.all([
        rows("customer_emails", { where: byCustomer }).catch(() => [] as Row[]),
        rows("tickets", { where: byCustomer, order: "updated_at.desc", limit: 200 }).catch(() => [] as Row[]),
        send("POST", "/consent/panel", { connectionId: config.connectionId, table: real("customers"), recordId: String(c["id"]) }).catch(() => null),
      ]);
      const live = tickets.filter((t) => t["merged_into"] === null || t["merged_into"] === undefined);
      // A chat that made a ticket is the ticket's own source; one added to a ticket is in its history.
      const chats: CustomerChat[] = live.filter((t) => t["source"] === "chat").map((t) => ({ chat: null, code: text(t["code"]) ?? "", outcome: "created", at: String(t["created_at"]) }));
      if (live.length > 0) {
        const added = await rows("ticket_events", { where: where({ column: "kind", op: "eq", value: "chat" }, { column: "ticket_id", op: "in", value: live.map((t) => t["id"]) }), order: "at" }).catch(() => [] as Row[]);
        for (const e of added) {
          const ticket = live.find((t) => String(t["id"]) === String(e["ticket_id"]));
          const raw = e["data"];
          const d = record(typeof raw === "string" ? (() => { try { return JSON.parse(raw) as unknown; } catch { return null; } })() : raw);
          if (ticket !== undefined) chats.push({ chat: text(d["from"]), code: text(ticket["code"]) ?? "", outcome: "added", at: String(e["at"]) });
        }
      }
      const surveys = list(record(record(panel)["data"])["purposes"]).map(record).find((p) => p["purpose"] === "surveys");
      return {
        id: String(c["id"]),
        name: text(c["name"]) ?? "",
        since: text(c["created_at"]),
        language: text(c["language"]),
        phone: text(c["phone"]),
        noSurveys: panel === null ? null : surveys?.["state"] === "no",
        erasedAt,
        addresses: emails
          .map((e) => ({ address: text(e["address"]) ?? "", confirmed: e["state"] === "confirmed", main: text(e["address"]) === text(c["email"]) }))
          .filter((e) => e.address !== "")
          .sort((a, b) => Number(b.main) - Number(a.main)),
        requests: live.map((t) => ({ id: String(t["id"]), code: text(t["code"]) ?? "", subject: text(t["subject"]) ?? "", state: isDeskState(t["state"]) ? t["state"] : "open", updatedAt: text(t["updated_at"]) })),
        // The server lists only the requests this person reaches; it does not count the others.
        hidden: 0,
        chats: chats.sort((a, b) => b.at.localeCompare(a.at)),
      } satisfies CustomerView;
    },
    async exportFacts(id) {
      const d = record(record(await send("POST", desk(`/customers/${encodeURIComponent(id)}/export-facts`), {}))["data"]);
      const asked = record(d["asked"]);
      return {
        addresses: num(d["addresses"]),
        requests: num(d["requests"]),
        messages: num(d["messages"]),
        files: num(d["files"]),
        ratings: num(d["ratings"]),
        asked: text(asked["code"]) === null ? null : { code: String(asked["code"]), receivedAt: text(asked["receivedAt"]), dueAt: text(asked["dueAt"]) },
      } satisfies ExportFacts;
    },
    async exportNotes(id) {
      const d = list(record(await send("POST", desk(`/customers/${encodeURIComponent(id)}/export-notes`), {}))["data"]);
      return d.map((v): ExportNote => {
        const n = record(v);
        return { id: String(n["id"]), code: text(n["code"]) ?? "", createdAt: String(n["createdAt"]), author: text(n["author"]), text: text(n["text"]) ?? "" };
      });
    },
    async addressPeople(id) {
      const customer = await one("customers", id);
      const address = text(customer["email"]);
      return address === null ? null : addressPeople(record(await send("POST", "/privacy/find", { address }))["data"], text(customer["name"]) ?? "");
    },
    async prepareExport(id, withhold, person) {
      const address = await addressOf(id);
      const body = {
        address,
        ...(person === undefined ? {} : { people: [person] }),
        ...(withhold.length === 0 ? {} : { withhold: withhold.map((note) => ({ connectionId: config.connectionId, table: real("ticket_notes"), key: note })) }),
      };
      return exportOf(record(await send("POST", "/privacy/exports", body))["data"]);
    },
    async exportState(exportId) {
      return exportOf(record(await send("GET", `/privacy/exports/${encodeURIComponent(exportId)}`))["data"]);
    },
    exportUrl: (exportId) => `${API}/privacy/exports/${encodeURIComponent(exportId)}/download`,
    async erasePreview(id, people) {
      const address = await addressOf(id);
      const d = record(record(await send("POST", "/privacy/erase/preview", people === undefined ? { address } : { address, people }))["data"]);
      const deskPart = record(d["desk"]);
      const items = record(deskPart["items"]);
      const item = (k: EraseItem["key"], from = k): EraseItem[] => (num(items[from]) > 0 || k === "addresses" || k === "files" ? [{ key: k, count: num(items[from]) }] : []);
      const goes = list(d["goes"]).map(record);
      return {
        goes: [{ key: "name", count: goes.some((g) => g["kind"] === "people") ? 1 : 0 }, ...item("addresses"), ...item("files"), ...item("cc"), ...item("held"), ...item("ratingComments"), ...item("noteFiles")],
        replaced: [...item("customerMessages"), ...item("subjects"), ...item("chatLines")],
        tickets: num(deskPart["tickets"]),
        agentReplies: num(deskPart["agentReplies"]),
        notesToCheck: num(deskPart["notesToCheck"]),
        openTickets: list(deskPart["openTickets"]).map(String),
        mailboxCopies: list(deskPart["mailboxCopies"] ?? d["mailboxCopies"]).map((v) => {
          const m = record(v);
          return { mailbox: text(m["mailbox"]) ?? "", count: num(m["count"]) };
        }),
      } satisfies ErasePreview;
    },
    async erase(id, ticked) {
      const address = await addressOf(id);
      await send("POST", "/privacy/erase", ticked === undefined ? { address, confirm: address } : { address, ...ticked });
      return { at: new Date().toISOString() };
    },

    async categories() {
      return (await rows("kb_categories", { order: "position,id" })).map((c): KbCategory => ({ id: String(c["id"]), name: text(c["name"]) ?? "", blurb: text(c["blurb"]), icon: text(c["icon"]), position: num(c["position"]) }));
    },
    async reorderCategories(ids) {
      // Row by row: each is its own write, and a refusal stops the rest (the list reads again).
      for (const [index, id] of ids.entries()) await update("kb_categories", id, { position: index + 1 });
    },
    async articles() {
      const found = await rows("kb_articles", { order: "updated_at.desc,id" });
      const votes = await votesOf(null);
      return found.map((a) => articleLine(a, votes));
    },
    async article(id) {
      const a = await one("kb_articles", id);
      const [votes, files] = await Promise.all([votesOf([a["id"] as string]), rows("kb_article_files", { where: where({ column: "article_id", op: "eq", value: a["id"] }), order: "position,id" }).catch(() => [] as Row[])]);
      return { ...articleLine(a, votes), slug: text(a["slug"]) ?? "", summary: text(a["summary"]), body: text(a["body"]) ?? "", files: files.map((f) => ({ id: String(f["id"]), name: text(f["name"]) ?? "", size: num(f["size"]) })) } satisfies KbArticle;
    },
    async saveArticle(id, input) {
      const now = new Date().toISOString();
      const values: Row = { title: input.title.trim(), category_id: input.categoryId, body: input.body, visibility: input.visibility, language: input.language, updated_at: now };
      let saved: Row;
      if (id === null) {
        values["slug"] = `${slugOf(input.title)}-${crypto.randomUUID().slice(0, 6)}`;
        values["author_user_id"] = config.user?.id ?? null;
        if (input.visibility !== "draft") values["published_at"] = now;
        saved = await create("kb_articles", values);
      } else {
        const was = await one("kb_articles", id);
        if (input.visibility !== "draft" && text(was["published_at"]) === null) values["published_at"] = now;
        saved = await update("kb_articles", id, values);
      }
      return this.article(String(saved["id"] ?? id));
    },
    async misses() {
      return (await rows("kb_misses", { order: "count.desc,last_at.desc" })).map((m): KbMiss => ({ id: String(m["id"]), query: text(m["query"]) ?? "", count: num(m["count"]), lastAt: text(m["last_at"]), language: text(m["language"]) }));
    },

    async replies() {
      const [found, agents] = await Promise.all([rows("macros", { order: "name,id" }), agentByUser()]);
      return found.map((m) => replyOf(m, agents));
    },
    async saveReply(id, input) {
      const values: Row = {
        name: input.name.trim(),
        body: input.body,
        active: input.active,
        set_state: input.actions.state,
        set_priority: input.actions.priority,
        set_assignee_id: input.actions.assignee,
        set_team_id: input.actions.team,
        add_tag_id: input.actions.tag,
      };
      const agents = await agentByUser();
      // A new personal reply names the writer: a person held to their own rows must say whose a new one is.
      if (id === null) return replyOf(await create("macros", { ...values, scope: input.scope, ...(input.scope === "personal" ? { owner_user_id: config.user?.id ?? null } : {}) }), agents);
      // The scope is sent only when it moves (only the macros right may move it); a shared reply made
      // personal becomes the writer's own, or it would be nobody's and nobody would see it.
      const was = await one("macros", id);
      if (text(was["scope"]) !== input.scope) {
        values["scope"] = input.scope;
        if (input.scope === "personal") values["owner_user_id"] = config.user?.id ?? null;
      }
      return replyOf(await update("macros", id, values), agents);
    },
    async removeReply(id) {
      await send("DELETE", data("macros", `/${encodeURIComponent(id)}?confirm=true`));
    },
  };
}

/** Whether a state is one a customer is still waiting on. */
export const isOpenState = (state: DeskState): boolean => OPEN.includes(state);
