/**
 * The desk's records on Hearth's sample: the demo's port, and the one the
 * tests draw every records screen with. It answers as the server would: the
 * same reach (an agent sees their teams' requests, counted otherwise), the
 * same order, the same refusals by code. What a screen changes lasts for the
 * page; nothing is sent anywhere, and no export file is written.
 */
import sample from "./desk-sample.json" with { type: "json" };
import { DeskError, LostReply, type DeskState } from "./port.ts";
import type { DeskRecords, RecordsCustomer, RecordsTicket } from "./records-data.ts";
import { ERASED_WORDS, type CustomerPage, type ErasePreview, type ExportState, type KbArticle, type KbArticleLine, type RecordsPort, type ReplyRecord } from "./records-port.ts";
import type { DeskSample } from "./sample-data.ts";

const PAGE = 50;
const OPEN: readonly DeskState[] = ["new", "open", "waiting", "on_hold"];
/** What an erase writes in place of a customer's words, as the engine writes it. */

/** A data-protection request's answer is due one calendar month after it came (the day clamped to the month's end). */
export function monthAfter(iso: string | null): string | null {
  if (iso === null) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 2, 0)).getUTCDate();
  const due = new Date(d);
  due.setUTCDate(1);
  due.setUTCMonth(d.getUTCMonth() + 1);
  due.setUTCDate(Math.min(d.getUTCDate(), last));
  return due.toISOString();
}

export interface RecordsSampleOptions {
  viewer?: string;
  offline?: boolean;
}

export function sampleRecordsPort(options: RecordsSampleOptions = {}): RecordsPort {
  const desk = sample as unknown as DeskSample;
  const agent = desk.agents.find((a) => a.id === (options.viewer ?? "tunde")) ?? desk.agents[0]!;
  const role = desk.roles[agent.role] ?? { name: agent.role, rights: [], works: false };
  const now = desk.now;
  let records: DeskRecords | null = null;
  let made = 0;
  const exports = new Map<string, ExportState>();
  const replies: ReplyRecord[] = desk.savedReplies.map((r) => ({
    id: r.id,
    name: r.name,
    body: r.body,
    scope: r.scope,
    ownerAgentId: r.owner,
    active: true,
    actions: { state: r.actions.state as DeskState | null, priority: r.actions.priority as ReplyRecord["actions"]["priority"], assignee: r.actions.assignee, team: r.actions.team, tag: r.actions.tag },
  }));

  // The records file is large: it comes the first time a records screen asks.
  const load = async (): Promise<DeskRecords> => {
    records ??= structuredClone((await import("./desk-records.json")).default) as unknown as DeskRecords;
    return records;
  };
  const answer = async <T>(value: (r: DeskRecords) => T): Promise<T> => {
    if (options.offline === true) throw new LostReply();
    const r = await load();
    return value(r);
  };
  const isAdmin = agent.role === "admin";
  const reaches = (t: RecordsTicket): boolean => {
    if (!role.works) return false;
    if (isAdmin) return true;
    return (t.teamId !== null && agent.teams.includes(t.teamId)) || t.assigneeId === agent.id;
  };
  const mayPrivacy = isAdmin;
  const mayKb = isAdmin || agent.role === "editor";
  const mayShared = role.rights.includes("macros");
  const customerOf = (r: DeskRecords, id: string): RecordsCustomer => {
    const c = r.customers.find((one) => one.id === id);
    if (c === undefined) throw new DeskError(404, "NOT_FOUND");
    return c;
  };
  const live = (c: RecordsCustomer) => c.tickets.filter((t) => !t.merged);
  const privacy = () => {
    if (!mayPrivacy) throw new DeskError(403, "FORBIDDEN");
  };
  const lineOf = (a: DeskRecords["articles"][number]): KbArticleLine => ({ id: a.id, title: a.title, categoryId: a.categoryId, visibility: a.visibility, language: a.language, updatedAt: a.updatedAt, helpful: a.helpful });

  return {
    may: () => answer(() => ({ privacy: mayPrivacy, kb: mayKb })),
    customers: (q, offset) =>
      answer((r): CustomerPage => {
        const words = q.trim().toLowerCase();
        const found = r.customers
          .filter((c) => c.erasedAt === null)
          .filter((c) => words === "" || c.name.toLowerCase().includes(words) || c.addresses.some((e) => e.address.toLowerCase().includes(words)) || (c.phone ?? "").replace(/\s/g, "").includes(words.replace(/\s/g, "")))
          .sort((a, b) => (a.lastContactAt === null ? 1 : 0) - (b.lastContactAt === null ? 1 : 0) || (b.lastContactAt ?? "").localeCompare(a.lastContactAt ?? "") || a.name.localeCompare(b.name));
        return {
          total: found.length,
          lines: found.slice(offset, offset + PAGE).map((c) => ({ id: c.id, name: c.name, address: c.email, lastContactAt: c.lastContactAt, open: live(c).filter((t) => reaches(t) && OPEN.includes(t.state)).length })),
        };
      }),
    noSurveys: (id) => answer((r) => customerOf(r, id).noSurveys),
    customer: (id) =>
      answer((r) => {
        const c = customerOf(r, id);
        const mine = live(c);
        return {
          id: c.id,
          name: c.name,
          since: c.since,
          language: c.language,
          phone: c.phone,
          noSurveys: c.noSurveys,
          erasedAt: c.erasedAt,
          addresses: c.erasedAt === null ? c.addresses : [],
          requests: mine.filter(reaches).map((t) => ({ id: t.id, code: t.code, subject: c.erasedAt === null ? t.subject : ERASED_WORDS, state: t.state, updatedAt: t.updatedAt })),
          hidden: mine.filter((t) => !reaches(t)).length,
          chats: c.erasedAt === null ? c.chats : [],
        };
      }),
    exportFacts: (id) =>
      answer((r) => {
        privacy();
        const c = customerOf(r, id);
        const mine = live(c);
        const ask = mine.filter((t) => t.privacy).sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""))[0];
        return {
          addresses: c.addresses.length,
          requests: mine.length,
          messages: mine.reduce((n, t) => n + t.customerMessages + t.agentReplies, 0),
          files: mine.reduce((n, t) => n + t.files, 0),
          ratings: mine.reduce((n, t) => n + t.ratings, 0),
          asked: ask === undefined ? null : { code: ask.code, receivedAt: ask.createdAt, dueAt: monthAfter(ask.createdAt) },
        };
      }),
    exportNotes: (id) =>
      answer((r) => {
        privacy();
        return live(customerOf(r, id)).flatMap((t) => t.notes.map((n) => ({ ...n, code: t.code })));
      }),
    // Nobody in the sample shares an address.
    addressPeople: () => answer(() => null),
    prepareExport: (id) =>
      answer((r) => {
        privacy();
        customerOf(r, id);
        made += 1;
        // The sample writes no file: the export reads as ready at once.
        const state: ExportState = { id: `export-${String(made)}`, status: "ready", requestedAt: now, expiresAt: new Date(Date.parse(now) + 7 * 86_400_000).toISOString() };
        exports.set(state.id, state);
        return state;
      }),
    exportState: (exportId) =>
      answer(() => {
        const state = exports.get(exportId);
        if (state === undefined) throw new DeskError(404, "NOT_FOUND");
        return state;
      }),
    exportUrl: () => null,
    erasePreview: (id) =>
      answer((r): ErasePreview => {
        privacy();
        const c = customerOf(r, id);
        if (c.erasedAt !== null) throw new DeskError(409, "ALREADY_ERASED");
        const mine = live(c);
        const sum = (pick: (t: RecordsTicket) => number) => mine.reduce((n, t) => n + pick(t), 0);
        return {
          goes: [
            { key: "name", count: 1 },
            { key: "addresses", count: c.addresses.length },
            { key: "files", count: sum((t) => t.files) },
            ...(c.cc > 0 ? [{ key: "cc" as const, count: c.cc }] : []),
            ...(c.held > 0 ? [{ key: "held" as const, count: c.held }] : []),
            ...(sum((t) => t.ratingComments) > 0 ? [{ key: "ratingComments" as const, count: sum((t) => t.ratingComments) }] : []),
          ],
          replaced: [
            { key: "customerMessages", count: sum((t) => t.customerMessages) },
            { key: "subjects", count: mine.filter((t) => t.source !== "staff").length },
            ...(sum((t) => t.chatLines) > 0 ? [{ key: "chatLines" as const, count: sum((t) => t.chatLines) }] : []),
          ],
          tickets: mine.length,
          agentReplies: sum((t) => t.agentReplies),
          notesToCheck: sum((t) => t.notes.length),
          openTickets: mine.filter((t) => OPEN.includes(t.state)).map((t) => t.code),
          mailboxCopies: [{ mailbox: "support@hearth.example", count: sum((t) => (t.source === "email" ? t.customerMessages : 0)) }].filter((m) => m.count > 0),
        };
      }),
    erase: (id) =>
      answer((r) => {
        privacy();
        const c = customerOf(r, id);
        if (c.erasedAt !== null) throw new DeskError(409, "ALREADY_ERASED");
        c.erasedAt = now;
        c.name = "Erased person";
        c.email = null;
        c.phone = null;
        c.addresses = [];
        return { at: now };
      }),

    categories: () => answer((r) => r.categories.slice().sort((a, b) => a.position - b.position)),
    reorderCategories: (ids) =>
      answer((r) => {
        if (!mayKb) throw new DeskError(403, "FORBIDDEN");
        ids.forEach((id, index) => {
          const c = r.categories.find((one) => one.id === id);
          if (c !== undefined) c.position = index + 1;
        });
      }),
    articles: () => answer((r) => r.articles.slice().sort((a, b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? "") || a.title.localeCompare(b.title)).map(lineOf)),
    article: (id) =>
      answer((r): KbArticle => {
        const a = r.articles.find((one) => one.id === id);
        if (a === undefined) throw new DeskError(404, "NOT_FOUND");
        return { ...lineOf(a), slug: a.slug, summary: a.summary, body: a.body, files: a.files };
      }),
    saveArticle: (id, input) =>
      answer((r): KbArticle => {
        if (!mayKb) throw new DeskError(403, "FORBIDDEN");
        if (input.title.trim() === "") throw new DeskError(422, "VALIDATION_FAILED");
        let a = id === null ? undefined : r.articles.find((one) => one.id === id);
        if (a === undefined) {
          made += 1;
          a = { id: `new-${String(made)}`, title: input.title, slug: `new-${String(made)}`, summary: null, body: input.body, categoryId: input.categoryId, visibility: input.visibility, language: input.language, updatedAt: now, position: 0, helpful: { yes: 0, no: 0 }, files: [] };
          r.articles.push(a);
        }
        Object.assign(a, { title: input.title.trim(), body: input.body, categoryId: input.categoryId, visibility: input.visibility, language: input.language, updatedAt: now });
        return { ...lineOf(a), slug: a.slug, summary: a.summary, body: a.body, files: a.files };
      }),
    misses: () => answer((r) => r.misses.slice()),

    replies: () => answer(() => replies.filter((m) => m.scope === "shared" || m.ownerAgentId === agent.id)),
    saveReply: (id, input) =>
      answer(() => {
        const was = id === null ? undefined : replies.find((m) => m.id === id);
        if (id !== null && was === undefined) throw new DeskError(404, "NOT_FOUND");
        // A shared reply is written with the macros right; a personal one only by its owner.
        if ((input.scope === "shared" || was?.scope === "shared") && !mayShared) throw new DeskError(403, "FORBIDDEN");
        if (was !== undefined && was.scope === "personal" && was.ownerAgentId !== agent.id) throw new DeskError(404, "NOT_FOUND");
        if (input.name.trim() === "" || input.body.trim() === "") throw new DeskError(422, "VALIDATION_FAILED");
        if (was === undefined) {
          made += 1;
          const made1: ReplyRecord = { ...input, id: `reply-${String(made)}`, ownerAgentId: input.scope === "personal" ? agent.id : null };
          replies.push(made1);
          return made1;
        }
        Object.assign(was, input, { ownerAgentId: input.scope === "personal" ? (was.ownerAgentId ?? agent.id) : null });
        return was;
      }),
    removeReply: (id) =>
      answer(() => {
        const at = replies.findIndex((m) => m.id === id);
        const was = replies[at];
        if (was === undefined || (was.scope === "personal" && was.ownerAgentId !== agent.id)) throw new DeskError(404, "NOT_FOUND");
        if (was.scope === "shared" && !mayShared) throw new DeskError(403, "FORBIDDEN");
        replies.splice(at, 1);
      }),
  };
}
