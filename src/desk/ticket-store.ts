/**
 * The open ticket: what the port read, the composer's drafts (one per ticket,
 * for this visit), and what the workspace shows over it (a dialog, split
 * mode, an open original).
 *
 * THE SEND CHECK. A reply is written against the thread version it started
 * on. The server refuses a send when a customer wrote since
 * (`DESK_NEW_MESSAGE`); the workspace then reads the ticket again, marks what
 * is new, and holds the draft until the person has read it. Review sends
 * against the version now on screen, and the server checks again: the check
 * runs at every send, never once.
 */
import { create } from "zustand";

import { DeskError, LostReply, type DeskState, type FilledReply, type PastTicket, type Priority, type SavedReply, type TicketChange, type TicketView, type Uploaded, type CcChange } from "./port.ts";
import { assignRefusal } from "./words.ts";
import { getPort, hearChanges, readQueue, showToast } from "./store.ts";

export type HandState = "open" | "waiting" | "on_hold" | "solved";
export type RowKind = "state" | "priority" | "team" | "tags";

export type TicketDialog =
  | { kind: "assign" }
  | { kind: "row"; row: RowKind }
  | { kind: "picker" }
  | { kind: "chat" }
  | { kind: "mergePick" }
  | { kind: "mergePreview"; into: PastTicket; view: TicketView | null }
  | { kind: "mergeRefused"; into: PastTicket; code: string }
  | { kind: "spam" };

export interface Draft {
  mode: "reply" | "note";
  reply: string;
  note: string;
  /** The thread version the reply started on: null while it is empty. */
  base: number | null;
  after: HandState;
  files: Uploaded[];
  /** A saved reply inserted: its steps run when the reply goes. */
  macro: string | null;
}

/** Why the composer could not do what was asked: a code from the server, or the reply lost. */
export type Problem = { kind: "write" } | { kind: "refused"; code: string } | { kind: "lost" } | { kind: "maybe" };

export interface Held {
  base: number;
  now: number;
  /** The messages that came in after the draft started. */
  fresh: string[];
}

interface TicketStore {
  code: string | null;
  status: "loading" | "ready" | "offline" | "missing";
  view: TicketView | null;
  drafts: Record<string, Draft>;
  held: Held | null;
  /** The person read what came in: the next send goes against the version on screen. */
  reviewed: boolean;
  busy: "reply" | "note" | "change" | null;
  uploading: string[];
  sent: { at: string; state: DeskState; kept: boolean } | null;
  problem: Problem | null;
  noteProblem: Problem | null;
  split: string[] | null;
  original: string | null;
  tab: "conv" | "det";
  dialog: TicketDialog | null;
  unmerged: { a: string; b: string; stayed: number } | null;
  replies: SavedReply[] | null;
}

export const EMPTY_DRAFT: Draft = { mode: "reply", reply: "", note: "", base: null, after: "waiting", files: [], macro: null };

export const useTicket = create<TicketStore>(() => ({
  code: null,
  status: "loading",
  view: null,
  drafts: {},
  held: null,
  reviewed: false,
  busy: null,
  uploading: [],
  sent: null,
  problem: null,
  noteProblem: null,
  split: null,
  original: null,
  tab: "conv",
  dialog: null,
  unmerged: null,
  replies: null,
}));

const set = useTicket.setState;
const get = useTicket.getState;

let reading = 0;
let stopHearing: (() => void) | null = null;
let quiet: ReturnType<typeof setTimeout> | undefined;

export const draftOf = (s: Pick<TicketStore, "drafts" | "code">): Draft => (s.code === null ? EMPTY_DRAFT : (s.drafts[s.code] ?? EMPTY_DRAFT));

function patchDraft(patch: Partial<Draft>): void {
  set((s) => (s.code === null ? {} : { drafts: { ...s.drafts, [s.code]: { ...draftOf(s), ...patch } } }));
}

/** Open a ticket by its code. A second call for the same code reads it again quietly. */
export async function openTicketView(code: string): Promise<void> {
  const same = get().code === code;
  if (!same) set({ code, status: "loading", view: null, held: null, reviewed: false, sent: null, problem: null, noteProblem: null, split: null, original: null, tab: "conv", dialog: null, unmerged: null });
  stopHearing ??= hearChanges((change) => {
    const view = get().view;
    if (view === null) return;
    if (change !== null && change.id !== null && change.id !== view.ticket.id) return;
    clearTimeout(quiet);
    quiet = setTimeout(() => void readTicket(true), 400);
  });
  await readTicket(same);
}

export async function readTicket(quietly = false): Promise<void> {
  const code = get().code;
  if (code === null) return;
  const mine = ++reading;
  if (!quietly) set({ status: "loading" });
  try {
    const view = await getPort().ticket(code);
    if (mine !== reading) return;
    set({ view, status: "ready" });
  } catch (error) {
    if (mine !== reading) return;
    if (error instanceof DeskError && (error.status === 404 || error.status === 403)) set({ status: "missing", view: null });
    else if (!quietly || get().view === null) set({ status: "offline" });
  }
}

export function closeTicketView(): void {
  stopHearing?.();
  stopHearing = null;
  clearTimeout(quiet);
  reading += 1;
  set({ code: null, view: null, dialog: null });
}

export const setTab = (tab: "conv" | "det"): void => set({ tab });
export const openTicketDialog = (dialog: TicketDialog): void => set({ dialog });
export const closeTicketDialog = (): void => set({ dialog: null });
export const toggleOriginal = (id: string): void => set((s) => ({ original: s.original === id ? null : id }));

export function setMode(mode: "reply" | "note"): void {
  patchDraft({ mode });
}

export function writeReply(text: string): void {
  const s = get();
  const draft = draftOf(s);
  // The version a draft answers is the one on screen when its first word was written.
  const base = text.trim() === "" ? null : (draft.base ?? s.view?.ticket.threadVersion ?? 0);
  patchDraft({ reply: text, base });
  set({ sent: null, problem: s.problem?.kind === "write" ? null : s.problem });
}

export function writeNote(text: string): void {
  patchDraft({ note: text });
  set((s) => ({ noteProblem: s.noteProblem?.kind === "write" ? null : s.noteProblem }));
}

export const setAfter = (after: HandState): void => patchDraft({ after });

export async function attach(files: File[]): Promise<void> {
  const room = 10 - draftOf(get()).files.length;
  if (files.length > room) {
    set({ problem: { kind: "refused", code: "DESK_TOO_MANY_FILES" } });
    files = files.slice(0, Math.max(0, room));
  }
  for (const file of files) {
    set((s) => ({ uploading: [...s.uploading, file.name] }));
    try {
      const done = await getPort().upload(file);
      patchDraft({ files: [...draftOf(get()).files, done] });
    } catch (error) {
      set({ problem: error instanceof DeskError ? { kind: "refused", code: error.code } : { kind: "lost" } });
    } finally {
      set((s) => ({ uploading: s.uploading.filter((n) => n !== file.name) }));
    }
  }
}

export const removeFile = (id: string): void => patchDraft({ files: draftOf(get()).files.filter((f) => f.id !== id) });

/** Put a saved reply's filled words where the cursor is, and take its state as the one to set after sending. */
export function insertReply(reply: SavedReply, filled: FilledReply, at: { start: number; end: number } | null): void {
  const draft = draftOf(get());
  const text = draft.reply;
  const start = at?.start ?? text.length;
  const end = at?.end ?? text.length;
  const next = `${text.slice(0, start)}${filled.text}${text.slice(end)}`;
  writeReply(next);
  const state = reply.actions.state;
  patchDraft({ mode: "reply", macro: reply.id, ...(state === "open" || state === "waiting" || state === "on_hold" || state === "solved" ? { after: state } : {}) });
  set({ dialog: null });
}

export async function loadReplies(): Promise<void> {
  if (get().replies !== null) return;
  try {
    set({ replies: await getPort().savedReplies() });
  } catch {
    set({ replies: [] });
  }
}

const retryKey = (): string => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `k-${String(Date.now())}-${String(Math.random()).slice(2)}`);

/** Send the reply. Answers the macro steps that were refused, for the screen to word. */
export async function sendReply(): Promise<{ refusedSteps: string[] } | null> {
  const s = get();
  const view = s.view;
  const draft = draftOf(s);
  if (view === null || s.busy !== null) return null;
  if (draft.reply.trim() === "") {
    set({ problem: { kind: "write" } });
    return null;
  }
  // Held, and not yet read: the draft waits.
  if (s.held !== null && !s.reviewed) return null;
  const version = s.reviewed ? view.ticket.threadVersion : (draft.base ?? view.ticket.threadVersion);
  const input = { body: draft.reply, version, then: draft.after, files: draft.files.map((f) => f.id), retryKey: retryKey() };
  set({ busy: "reply", problem: null });
  try {
    await getPort().reply(view.ticket.id, input);
    // A saved reply's other steps run once its words have gone; the state is the one the composer shows.
    const refusedSteps: string[] = [];
    const macro = draft.macro === null ? undefined : s.replies?.find((r) => r.id === draft.macro);
    if (macro !== undefined) {
      const steps: [string, TicketChange | null][] = [
        ["team", macro.actions.team === null ? null : { kind: "team", team: macro.actions.team }],
        ["assign", macro.actions.assignee === null ? null : { kind: "assign", assignee: macro.actions.assignee }],
        ["priority", macro.actions.priority === null ? null : { kind: "priority", priority: macro.actions.priority as Priority }],
        ["tags", macro.actions.tag === null ? null : { kind: "tags", add: [macro.actions.tag], remove: [] }],
      ];
      for (const [name, change] of steps) {
        if (change === null) continue;
        try {
          await getPort().change(view.ticket.id, change);
        } catch {
          refusedSteps.push(name);
        }
      }
    }
    const at = new Date(getPort().now()).toISOString();
    const before = view.ticket.state;
    set((st) => ({
      busy: null,
      held: null,
      reviewed: false,
      sent: { at, state: draft.after, kept: before === draft.after },
      drafts: st.code === null ? st.drafts : { ...st.drafts, [st.code]: { ...EMPTY_DRAFT, mode: "reply" } },
    }));
    await readTicket(true);
    void readQueue(true);
    return { refusedSteps };
  } catch (error) {
    if (error instanceof DeskError && error.code === "DESK_NEW_MESSAGE") {
      await readTicket(true);
      const now = get().view;
      const fresh = (now?.messages ?? []).filter((m) => m.side === "customer" && !view.messages.some((old) => old.id === m.id)).map((m) => m.id);
      set({ busy: null, reviewed: false, held: { base: version, now: now?.ticket.threadVersion ?? version + 1, fresh } });
      return null;
    }
    if (error instanceof DeskError && error.code === "DESK_ADDRESS_UNCONFIRMED") {
      // The address was a chat's and nobody confirmed it: read the ticket again, and its blocked line offers the ask.
      await readTicket(true);
      set({ busy: null, problem: null });
      return null;
    }
    set({ busy: null, problem: error instanceof DeskError ? { kind: "refused", code: error.code } : error instanceof LostReply ? { kind: "maybe" } : { kind: "lost" } });
    return null;
  }
}

/** The person read what came in: show the draft again, ready to go against the version now on screen. */
export const reviewHeld = (): void => set({ reviewed: true });

export function discardHeld(): void {
  patchDraft({ reply: "", base: null, files: [], macro: null });
  set({ held: null, reviewed: false });
}

export async function addNote(): Promise<boolean> {
  const s = get();
  const view = s.view;
  const draft = draftOf(s);
  if (view === null || s.busy !== null) return false;
  if (draft.note.trim() === "") {
    set({ noteProblem: { kind: "write" } });
    return false;
  }
  set({ busy: "note", noteProblem: null });
  try {
    await getPort().note(view.ticket.id, draft.note.trim(), []);
    patchDraft({ note: "" });
    set({ busy: null });
    await readTicket(true);
    return true;
  } catch (error) {
    set({ busy: null, noteProblem: error instanceof DeskError ? { kind: "refused", code: error.code } : { kind: "lost" } });
    return false;
  }
}

/** One change on the open ticket. Answers null when done, or the refusal's code ("LOST" when the answer never came). */
export async function changeTicket(change: TicketChange): Promise<string | null> {
  const view = get().view;
  if (view === null) return "NOT_FOUND";
  set({ busy: "change", dialog: null });
  try {
    await getPort().change(view.ticket.id, change);
    set({ busy: null });
    await readTicket(true);
    void readQueue(true);
    return null;
  } catch (error) {
    set({ busy: null });
    return error instanceof DeskError ? assignRefusal(error.code, change.kind) : "LOST";
  }
}

export async function resendMail(message: string): Promise<string | null> {
  const view = get().view;
  if (view === null) return "NOT_FOUND";
  try {
    await getPort().resend(view.ticket.id, message);
    await readTicket(true);
    return null;
  } catch (error) {
    return error instanceof DeskError ? error.code : "LOST";
  }
}

export async function mergeInto(into: PastTicket): Promise<string | null> {
  const view = get().view;
  if (view === null) return "NOT_FOUND";
  try {
    await getPort().merge(view.ticket.id, into.id);
    set({ dialog: null });
    await readTicket(true);
    void readQueue(true);
    return null;
  } catch (error) {
    const code = error instanceof DeskError ? error.code : "LOST";
    if (code !== "LOST") set({ dialog: { kind: "mergeRefused", into, code } });
    return code;
  }
}

export async function undoMerge(): Promise<string | null> {
  const view = get().view;
  if (view === null || view.ticket.mergedInto === null) return "NOT_FOUND";
  const b = view.ticket.mergedInto.code;
  try {
    const done = await getPort().unmerge(view.ticket.id);
    set({ unmerged: { a: view.ticket.code, b, stayed: done.stayed } });
    await readTicket(true);
    void readQueue(true);
    return null;
  } catch (error) {
    return error instanceof DeskError ? error.code : "LOST";
  }
}

export const startSplit = (): void => set({ split: [], dialog: null });
export const cancelSplit = (): void => set({ split: null });
export const tickSplit = (id: string): void => set((s) => ({ split: s.split === null ? null : s.split.includes(id) ? s.split.filter((x) => x !== id) : [...s.split, id] }));

export async function makeSplit(): Promise<{ code: string } | string> {
  const s = get();
  if (s.view === null || s.split === null || s.split.length === 0) return "NOT_FOUND";
  try {
    const made = await getPort().split(s.view.ticket.id, s.split, null);
    set({ split: null });
    await readTicket(true);
    void readQueue(true);
    return made;
  } catch (error) {
    return error instanceof DeskError ? error.code : "LOST";
  }
}

export async function followUp(): Promise<{ code: string; created: boolean } | string> {
  const view = get().view;
  if (view === null) return "NOT_FOUND";
  try {
    const made = await getPort().followUp(view.ticket.id);
    void readQueue(true);
    return made;
  } catch (error) {
    return error instanceof DeskError ? error.code : "LOST";
  }
}

/** A refusal's code, or LOST when nobody knows whether it happened. */
/** A refusal's code for its words: a day's cap on confirm mails says whether it is the ticket's or the address's. */
const codeOf = (error: unknown): string => {
  if (!(error instanceof DeskError)) return "LOST";
  return error.code === "DESK_CONFIRM_LIMIT" && error.details["per"] === "address" ? "DESK_CONFIRM_LIMIT_ADDRESS" : error.code;
};

/** Marked as spam: out of the queue, under held mail, nothing sent to anybody. Null when done, else the refusal. */
export async function markSpam(): Promise<string | null> {
  const view = get().view;
  if (view === null) return "NOT_FOUND";
  try {
    await getPort().spam(view.ticket.id);
    set({ dialog: null });
    await readTicket(true);
    void readQueue(true);
    return null;
  } catch (error) {
    set({ dialog: null });
    return codeOf(error);
  }
}

/** Let back in; with `always`, its sender is always let through from now on. */
export async function letBackIn(always: boolean): Promise<string | null> {
  const view = get().view;
  if (view === null) return "NOT_FOUND";
  try {
    await getPort().notSpam(view.ticket.id, always);
    await readTicket(true);
    void readQueue(true);
    return null;
  } catch (error) {
    return codeOf(error);
  }
}

/** The ticket's Cc's changed: people added, a waiting one kept, people taken off. */
export async function changeCc(change: CcChange): Promise<string | null> {
  const view = get().view;
  if (view === null) return "NOT_FOUND";
  try {
    const people = await getPort().cc(view.ticket.id, change);
    // The people as the server keeps them; one already there keeps the day it was added.
    const now = get().view;
    if (now !== null && now.ticket.id === view.ticket.id) set({ view: { ...now, people: people.map((p) => ({ ...p, addedAt: now.people.find((x) => x.id === p.id)?.addedAt ?? p.addedAt })) } });
    void readTicket(true);
    return null;
  } catch (error) {
    return codeOf(error);
  }
}

/** The confirm mail sent to the ticket's address. Answers when it may go again, or the refusal. */
export async function askToConfirm(): Promise<{ againAt: number } | string> {
  const view = get().view;
  if (view === null) return "NOT_FOUND";
  try {
    const asked = await getPort().confirmAsk(view.ticket.id);
    await readTicket(true);
    return asked;
  } catch (error) {
    return codeOf(error);
  }
}

export const say = (text: string): void => showToast(text);

/** For a test: the store as it starts. */
export function resetTicket(): void {
  closeTicketView();
  set({ drafts: {}, replies: null, status: "loading", held: null, reviewed: false, busy: null, uploading: [], sent: null, problem: null, noteProblem: null, split: null, original: null, tab: "conv", unmerged: null });
}
