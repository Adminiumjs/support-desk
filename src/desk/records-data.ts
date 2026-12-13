/**
 * THE DESK'S RECORDS IN THE SAMPLE: the customers with their addresses,
 * requests and chats, what an export or an erase of each would count, the
 * help centre's articles, categories and missed searches, and the saved
 * replies' owners.
 *
 * Cut from the sample bundle (`seeds/helpdesk.sample.json`) and the world it
 * is made from (`src/sample/hearth-world.json`, for what no table holds in
 * the sample: a chat's outcome, a "no" to surveys the consent log keeps) by
 * one pure function, and written as `desk-records.json` by `npm run sample`,
 * loaded when a records screen first opens. A test holds it to the bundle.
 */
import type { DeskState } from "./port.ts";
import type { ArticleVisibility, CustomerChat } from "./records-port.ts";

type Doc = Record<string, unknown>;
interface Bundle {
  tables: { ref: string; rows: Doc[] }[];
}

export interface RecordsTicket {
  id: string;
  code: string;
  subject: string;
  state: DeskState;
  updatedAt: string | null;
  teamId: string | null;
  assigneeId: string | null;
  merged: boolean;
  source: string | null;
  createdAt: string | null;
  /** On a privacy topic: a data-protection request, which an export answers. */
  privacy: boolean;
  /** Counted for an export and an erase. */
  customerMessages: number;
  agentReplies: number;
  files: number;
  ratings: number;
  ratingComments: number;
  chatLines: number;
  notes: { id: string; createdAt: string; author: string | null; text: string }[];
}

export interface RecordsCustomer {
  id: string;
  name: string;
  email: string | null;
  language: string | null;
  phone: string | null;
  since: string | null;
  erasedAt: string | null;
  noSurveys: boolean;
  lastContactAt: string | null;
  addresses: { address: string; confirmed: boolean; main: boolean }[];
  tickets: RecordsTicket[];
  chats: CustomerChat[];
  /** Cc rows and held mail that hold one of their addresses. */
  cc: number;
  held: number;
}

export interface RecordsArticle {
  id: string;
  title: string;
  slug: string;
  summary: string | null;
  body: string;
  categoryId: string;
  visibility: ArticleVisibility;
  language: string;
  updatedAt: string | null;
  position: number;
  helpful: { yes: number; no: number };
  files: { id: string; name: string; size: number }[];
}

export interface DeskRecords {
  customers: RecordsCustomer[];
  categories: { id: string; name: string; blurb: string | null; icon: string | null; position: number }[];
  articles: RecordsArticle[];
  misses: { id: string; query: string; count: number; lastAt: string | null; language: string | null }[];
  /** Each saved reply's owner (an agent id), by the reply's id. */
  replyOwners: Record<string, string | null>;
}

const refOf = (v: unknown): string | null => (v !== null && typeof v === "object" && "@ref" in v ? String((v as { "@ref": unknown })["@ref"]) : null);
const idOf = (label: unknown): string => {
  const text = String(label ?? "");
  const at = text.indexOf(":");
  return at === -1 ? text : text.slice(at + 1);
};
const refId = (v: unknown): string | null => {
  const ref = refOf(v);
  return ref === null ? null : idOf(ref);
};
const text = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);
const personOf = (v: unknown): string | null => (v !== null && typeof v === "object" && "@person" in v ? String((v as { "@person": unknown })["@person"]) : null);
const latest = (a: string | null, b: string | null): string | null => (a === null ? b : b === null ? a : a > b ? a : b);
/** A note's first words, as the review step lists them. */
export const NOTE_PREVIEW_CHARS = 200;

export function deskRecordsOf(bundle: Bundle, world: Doc): DeskRecords {
  const rows = (ref: string): Doc[] => bundle.tables.find((t) => t.ref === ref)?.rows ?? [];
  const group = (ref: string, key = "ticket_id"): Map<string, Doc[]> => {
    const map = new Map<string, Doc[]>();
    for (const r of rows(ref)) {
      const k = refId(r[key]);
      if (k !== null) map.set(k, [...(map.get(k) ?? []), r]);
    }
    return map;
  };
  const messages = group("ticket_messages");
  const notes = group("ticket_notes");
  const ratings = group("ticket_ratings");
  const chatLines = group("ticket_chat_lines");
  const emails = group("customer_emails", "customer_id");
  const agentNames = new Map(rows("agents").map((a) => [idOf(a["@label"]), String(a["name"])]));
  const worldCustomers = new Map(((world["CUSTOMERS"] as Doc[]) ?? []).map((c) => [String(c["id"]), c]));
  const chats = (world["CHATS"] as Doc[]) ?? [];
  const people = rows("ticket_people");
  const held = rows("held_mail");
  const privacyTopics = new Set(rows("topics").filter((t) => t["kind"] === "privacy").map((t) => idOf(t["@label"])));

  const byCustomer = new Map<string, Doc[]>();
  for (const t of rows("tickets")) {
    const c = refId(t["customer_id"]);
    if (c !== null) byCustomer.set(c, [...(byCustomer.get(c) ?? []), t]);
  }

  const customers = rows("customers").map((c): RecordsCustomer => {
    const id = idOf(c["@label"]);
    const mine = byCustomer.get(id) ?? [];
    const own = (emails.get(id) ?? []).map((e) => ({ address: String(e["address"]), confirmed: e["state"] === "confirmed", main: e["address"] === c["email"] }));
    const keys = new Set(own.map((e) => e.address.toLowerCase()));
    let lastContactAt: string | null = null;
    const tickets = mine
      .map((t): RecordsTicket => {
        const tid = idOf(t["@label"]);
        const msgs = messages.get(tid) ?? [];
        for (const m of msgs) if (m["side"] === "customer" || m["side"] === "agent") lastContactAt = latest(lastContactAt, text(m["created_at"]));
        const rated = ratings.get(tid) ?? [];
        return {
          id: tid,
          code: String(t["code"]),
          subject: String(t["subject"] ?? ""),
          state: t["state"] as DeskState,
          updatedAt: text(t["updated_at"]),
          teamId: refId(t["team_id"]),
          assigneeId: refId(t["assignee_id"]),
          merged: refId(t["merged_into"]) !== null,
          source: text(t["source"]),
          createdAt: text(t["created_at"]),
          privacy: privacyTopics.has(refId(t["topic_id"]) ?? ""),
          customerMessages: msgs.filter((m) => m["side"] === "customer").length,
          agentReplies: msgs.filter((m) => m["side"] === "agent").length,
          files: 0,
          ratings: rated.length,
          ratingComments: rated.filter((r) => text(r["comment"]) !== null).length,
          chatLines: (chatLines.get(tid) ?? []).length,
          notes: (notes.get(tid) ?? []).map((n, index) => {
            const body = String(n["body"] ?? "");
            return { id: `${tid}-n${String(index + 1)}`, createdAt: String(n["created_at"]), author: agentNames.get(refId(n["author_id"]) ?? "") ?? null, text: body.length > NOTE_PREVIEW_CHARS ? `${body.slice(0, NOTE_PREVIEW_CHARS).trimEnd()}…` : body };
          }),
        };
      })
      .sort((a, b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? "") || b.code.localeCompare(a.code));
    const w = worldCustomers.get(id) ?? {};
    const codes = new Set(tickets.map((t) => t.code));
    return {
      id,
      name: String(c["name"]),
      email: text(c["email"]),
      language: text(c["language"]),
      phone: text(c["phone"]),
      since: text(c["created_at"]),
      erasedAt: text(c["erased_at"]),
      noSurveys: w["surveys"] === false,
      lastContactAt,
      addresses: own.sort((a, b) => Number(b.main) - Number(a.main)),
      tickets,
      chats: chats
        .filter((ch) => codes.has(String(ch["ticket"])))
        .map((ch) => ({ chat: text(ch["id"]), code: String(ch["ticket"]), outcome: ch["outcome"] === "added_to_ticket" ? "added" : "created", at: String(ch["startedAt"]) })),
      cc: people.filter((p) => keys.has(String(p["address"]).toLowerCase())).length,
      held: held.filter((h) => keys.has(String(h["address"] ?? "").toLowerCase())).length,
    };
  });

  const votes = group("kb_votes", "article_id");
  const files = group("kb_article_files", "article_id");
  return {
    customers,
    categories: rows("kb_categories").map((c) => ({ id: idOf(c["@label"]), name: String(c["name"]), blurb: text(c["blurb"]), icon: text(c["icon"]), position: Number(c["position"] ?? 0) })),
    articles: rows("kb_articles").map((a) => {
      const id = idOf(a["@label"]);
      const v = votes.get(id) ?? [];
      return {
        id,
        title: String(a["title"]),
        slug: String(a["slug"]),
        summary: text(a["summary"]),
        body: String(a["body"] ?? ""),
        categoryId: refId(a["category_id"]) ?? "",
        visibility: (a["visibility"] as ArticleVisibility) ?? "draft",
        language: text(a["language"]) ?? "en-US",
        updatedAt: text(a["updated_at"]) ?? text(a["published_at"]),
        position: Number(a["position"] ?? 0),
        helpful: { yes: v.filter((x) => x["helpful"] === true).length, no: v.filter((x) => x["helpful"] !== true).length },
        files: (files.get(id) ?? []).map((f, index) => ({ id: `${id}-f${String(index + 1)}`, name: String(f["name"]), size: Number(f["size"] ?? 0) })),
      };
    }),
    misses: rows("kb_misses")
      .map((m, index) => ({ id: `miss-${String(index + 1)}`, query: String(m["query"]), count: Number(m["count"] ?? 0), lastAt: text(m["last_at"]), language: text(m["language"]) }))
      .sort((a, b) => b.count - a.count || (b.lastAt ?? "").localeCompare(a.lastAt ?? "")),
    replyOwners: Object.fromEntries(rows("macros").map((m, index) => [idOf(m["@label"] ?? `macro:${String(index + 1)}`), personOf(m["owner_user_id"])])),
  };
}
