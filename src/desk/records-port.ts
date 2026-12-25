/**
 * THE DESK'S RECORDS, AS ONE SEAM: the customers (and a person's data: their
 * export and their erase), the help centre's articles, categories and missed
 * searches, and the saved replies.
 *
 * Beside the queue's `DeskPort`, with the same two ports: `staff` (a real
 * Adminium through the operator's session) and `sample` (Hearth's sample at
 * its clock, nothing sent). The server sends rows, counts and codes; the
 * screens choose the words.
 *
 * Who may: reading customers is any desk person's; an export or an erase is
 * Adminium's own privacy right (`privacy`), never the desk's settings; the
 * help centre is the knowledge role's and the desk admin's; a shared saved
 * reply is written with the desk's `macros` right, a personal one by its
 * owner.
 */
import type { DeskState, Priority } from "./port.ts";

/** The line an erased customer's words become, in every language: the server writes it, in English. */
export const ERASED_WORDS = "[Removed at the customer's request]";

/** One customer as the list shows them. */
export interface CustomerLine {
  id: string;
  name: string;
  /** Their one sign-in address. */
  address: string | null;
  /** The latest message a customer or an agent wrote on one of their tickets. */
  lastContactAt: string | null;
  /** Their New, Open, Waiting and On hold tickets the reader reaches. */
  open: number;
}

export interface CustomerPage {
  /** Every customer the search finds, erased ones left out. */
  total: number;
  lines: CustomerLine[];
}

export interface CustomerAddress {
  address: string;
  confirmed: boolean;
  /** The one that signs in. */
  main: boolean;
}

export interface CustomerRequest {
  id: string;
  code: string;
  subject: string;
  state: DeskState;
  updatedAt: string | null;
}

/** A chat that made a ticket, or was added to one: what came of it, never a sentence of the server's. */
export interface CustomerChat {
  chat: string | null;
  code: string;
  outcome: "created" | "added";
  at: string;
}

export interface CustomerView {
  id: string;
  name: string;
  since: string | null;
  language: string | null;
  phone: string | null;
  /** Said no to surveys (Adminium's consent log, purpose `surveys`); null when the log can't be read. */
  noSurveys: boolean | null;
  erasedAt: string | null;
  addresses: CustomerAddress[];
  /** Their requests the reader reaches, newest first. */
  requests: CustomerRequest[];
  /** Their requests out of the reader's reach: counted, never named. */
  hidden: number;
  chats: CustomerChat[];
}

/** What an export of a customer holds, counted. */
export interface ExportFacts {
  addresses: number;
  requests: number;
  messages: number;
  files: number;
  ratings: number;
  /** Their latest data-protection request (a ticket on a privacy topic): what an export answers. */
  asked: { code: string; receivedAt: string | null; dueAt: string | null } | null;
}

/** An internal note on one of their tickets, for the export's review step. */
export interface ExportNote {
  id: string;
  code: string;
  createdAt: string;
  author: string | null;
  text: string;
}

export interface ExportState {
  id: string;
  status: "queued" | "running" | "ready" | "failed" | "expired";
  requestedAt: string;
  expiresAt: string | null;
}

/** One person a customer's address may mean, as Adminium lists them. */
export interface AddressPerson {
  id: string;
  name: string | null;
  /** `letters`: only their mail goes there. `child`: one of the others looks after them. `address`: what is kept with nobody's name. */
  by: "own" | "letters" | "child" | "address";
  /** It may be somebody else. */
  maybe: boolean;
  /** The lists they are on, each with its app. */
  places: { app: string; label: string }[];
  /** They are the customer this page is about. */
  customer: boolean;
}

export interface AddressPeople {
  people: AddressPerson[];
  /** How many more there are than the list names. */
  more: number;
}

/** Whom an erase is about, where the address is several people's: the ticked ones, and what was typed again. */
export interface Ticked {
  people: string[];
  confirm: string;
}

/** One line of what an erase changes. */
export interface EraseItem {
  key: "name" | "addresses" | "files" | "subjects" | "customerMessages" | "chatLines" | "cc" | "held" | "ratingComments" | "noteFiles" | "other";
  count: number;
}

export interface ErasePreview {
  /** Removed outright. */
  goes: EraseItem[];
  /** Replaced by the line a customer's words become. */
  replaced: EraseItem[];
  /** What stays, counted: their ticket codes and dates, agent replies with the name taken out, notes to check by hand. */
  tickets: number;
  agentReplies: number;
  notesToCheck: number;
  /** Their tickets still open: an erase ends their links, so nobody can answer them by mail. */
  openTickets: string[];
  /** Their mail read from a connected mailbox: the copies there aren't changed. */
  mailboxCopies: { mailbox: string; count: number }[];
}

export interface EraseResult {
  at: string;
}

export type ArticleVisibility = "draft" | "public" | "internal";

export interface KbCategory {
  id: string;
  name: string;
  blurb: string | null;
  icon: string | null;
  position: number;
}

export interface KbArticleLine {
  id: string;
  title: string;
  categoryId: string;
  visibility: ArticleVisibility;
  language: string;
  updatedAt: string | null;
  helpful: { yes: number; no: number };
}

export interface KbArticle extends KbArticleLine {
  slug: string;
  summary: string | null;
  body: string;
  /** The files it offers on the help centre. */
  files: { id: string; name: string; size: number }[];
}

export interface KbArticleInput {
  title: string;
  categoryId: string;
  body: string;
  /** Draft keeps it off the help centre; publish sets who sees it. */
  visibility: ArticleVisibility;
  language: string;
}

export interface KbMiss {
  id: string;
  query: string;
  count: number;
  lastAt: string | null;
  language: string | null;
}

export interface ReplyActions {
  state: DeskState | null;
  priority: Priority | null;
  assignee: string | null;
  team: string | null;
  tag: string | null;
}

/** A saved reply as its list and editor read it. */
export interface ReplyRecord {
  id: string;
  name: string;
  body: string;
  scope: "shared" | "personal";
  /** A personal reply's owner (an agent id), null for a shared one. */
  ownerAgentId: string | null;
  active: boolean;
  actions: ReplyActions;
}

export type ReplyInput = Omit<ReplyRecord, "id" | "ownerAgentId">;

/** What this person may do here beyond reading: Adminium's privacy right, and writing the help centre. */
export interface RecordsMay {
  privacy: boolean;
  kb: boolean;
}

export interface RecordsPort {
  may(): Promise<RecordsMay>;
  customers(q: string, offset: number): Promise<CustomerPage>;
  customer(id: string): Promise<CustomerView>;
  /** Whether they said no to surveys, for a ticket's rail; null when the consent log can't be read. */
  noSurveys(id: string): Promise<boolean | null>;
  exportFacts(id: string): Promise<ExportFacts>;
  exportNotes(id: string): Promise<ExportNote[]>;
  /** Everybody the customer's address may mean; null where there is none, or from an Adminium that keeps no such list. */
  addressPeople(id: string): Promise<AddressPeople | null>;
  /** Asks for the export (a .zip the server writes); `withhold` names the notes left out, `person` whose it is where several share the address. */
  prepareExport(id: string, withhold: string[], person?: string): Promise<ExportState>;
  exportState(exportId: string): Promise<ExportState>;
  /** Where the browser downloads a ready export from; null in the sample. */
  exportUrl(exportId: string): string | null;
  erasePreview(id: string, people?: string[]): Promise<ErasePreview>;
  /** Erases them, confirmed by their main address typed again by the screen (the server's own check), or whoever is ticked. */
  erase(id: string, ticked?: Ticked): Promise<EraseResult>;

  categories(): Promise<KbCategory[]>;
  reorderCategories(ids: string[]): Promise<void>;
  articles(): Promise<KbArticleLine[]>;
  article(id: string): Promise<KbArticle>;
  saveArticle(id: string | null, input: KbArticleInput): Promise<KbArticle>;
  misses(): Promise<KbMiss[]>;

  replies(): Promise<ReplyRecord[]>;
  saveReply(id: string | null, input: ReplyInput): Promise<ReplyRecord>;
  removeReply(id: string): Promise<void>;
}

/** The placeholders a saved reply may hold: those the desk fills (the engine's `DESK_PLACEHOLDERS`). */
export { DESK_PLACEHOLDERS } from "../desk-core/index.ts";
