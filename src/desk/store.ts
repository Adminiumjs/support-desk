/**
 * The desk's own state: who the reader is, where they are, the queue page
 * they look at, what they picked, and what the live stream told them. Rows
 * come from the port; nothing here invents one.
 *
 * Unread (a dot on a line) is this browser's own: a ticket changed since it
 * was last opened here. A first visit counts from that moment, so a new
 * browser does not light every line; the sample counts from its morning.
 */
import { create } from "zustand";

import {
  askFor,
  DeskError,
  FILTER_KEYS,
  LostReply,
  type BulkAction,
  type BulkOutcome,
  type Change,
  type DeskPort,
  type FilterKey,
  type Filters,
  type Line,
  type Me,
  type QueueCounts,
  type QueueTab,
  type SavedView,
  type Setup,
} from "./port.ts";
import { assignRefusal } from "./words.ts";

export type Section = "queue" | "customers" | "kb" | "replies" | "inboxes" | "targets" | "reports";
/** A section, and where in it: `customers/42/export`, `kb/articles/7`, `replies/new` (the parts after the section). */
export type Route = { screen: "queue" } | { screen: "ticket"; code: string; id: string } | { screen: "section"; section: Exclude<Section, "queue">; path?: string[] };

export type Dialog =
  | { kind: "assign" }
  | { kind: "state" }
  | { kind: "tag" }
  | { kind: "saveView" }
  | { kind: "shortcuts" }
  | { kind: "more" }
  | { kind: "bulkResult"; done: number; refused: BulkOutcome[] };

export interface Toast {
  text: string;
  id: number;
  /** One action beside the words, such as Undo. */
  action?: { label: string; on: () => void } | undefined;
}

/** What a bulk change said, for the toast: the screen words it. */

interface DeskStore {
  ready: boolean;
  me: Me | null;
  setup: Setup | null;
  route: Route;
  tab: QueueTab;
  filters: Filters;
  filtersOpen: boolean;
  activeView: string | null;
  status: "loading" | "ready" | "offline";
  lines: Line[];
  next: string | null;
  counts: QueueCounts | null;
  /** The line the keys are on; -1 until they move (no line is marked before). */
  cursor: number;
  selected: string[];
  liveNew: number;
  liveBack: boolean;
  toast: Toast | null;
  dialog: Dialog | null;
  views: SavedView[];
  keysOn: boolean;
  seen: Record<string, string>;
  seenFloor: string;
  /** Announced to screen readers once (the live region). */
  said: string;
}

const KEYS_KEY = "helpdesk-desk-keys";
const SEEN_KEY = "helpdesk-desk-seen";
const FLOOR_KEY = "helpdesk-desk-seen-floor";
/** The sample's morning: what changed after it reads as unread on a first visit to the demo. */
export const SAMPLE_SEEN_FLOOR = "2026-11-17T08:00:00.000Z";
const SEEN_KEPT = 500;

let port: DeskPort | null = null;
export const setPort = (next: DeskPort): void => {
  port = next;
};
export const getPort = (): DeskPort => {
  if (port === null) throw new Error("The desk has no port.");
  return port;
};

const stored = <T>(key: string, fallback: T): T => {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
};
const keep = (key: string, value: unknown): void => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage off: it holds for this visit.
  }
};

export const useDesk = create<DeskStore>(() => ({
  ready: false,
  me: null,
  setup: null,
  route: { screen: "queue" },
  tab: "all",
  filters: {},
  filtersOpen: false,
  activeView: null,
  status: "loading",
  lines: [],
  next: null,
  counts: null,
  cursor: -1,
  selected: [],
  liveNew: 0,
  liveBack: false,
  toast: null,
  dialog: null,
  views: [],
  keysOn: stored(KEYS_KEY, true),
  seen: {},
  seenFloor: "",
  said: "",
}));

const set = useDesk.setState;
const get = useDesk.getState;

let reading = 0;
let toastTimer: ReturnType<typeof setTimeout> | undefined;
let backTimer: ReturnType<typeof setTimeout> | undefined;
let quiet: ReturnType<typeof setTimeout> | undefined;
let retrying: ReturnType<typeof setTimeout> | undefined;
let stopListening: (() => void) | null = null;
let toasts = 0;
const hearers = new Set<(change: Change | null) => void>();

/** Hear what the stream says, beside the queue: a change, or null when the stream came back after a drop. */
export function hearChanges(on: (change: Change | null) => void): () => void {
  hearers.add(on);
  return () => {
    hearers.delete(on);
  };
}

export function showToast(text: string, action?: Toast["action"]): void {
  toasts += 1;
  set({ toast: { text, id: toasts, action }, said: text });
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => set({ toast: null }), 6000);
}

/** Read the page the tab and filters ask for. `quietly`: keep the rows on screen while it reads (a live change). */
export async function readQueue(quietly = false): Promise<void> {
  const p = getPort();
  const { tab, filters } = get();
  const ask = askFor(tab, filters);
  const mine = ++reading;
  if (!quietly) set({ status: "loading" });
  try {
    const page = await p.queue(ask.view, ask.filters);
    if (mine !== reading) return;
    const present = new Set(page.lines.map((l) => l.id));
    set((s) => ({
      status: "ready",
      lines: page.lines,
      next: page.next,
      counts: page.counts,
      selected: s.selected.filter((id) => present.has(id)),
      cursor: Math.min(s.cursor, page.lines.length - 1),
    }));
  } catch (error) {
    if (mine !== reading) return;
    if (error instanceof LostReply || !(error instanceof DeskError)) {
      set({ status: "offline", counts: null });
      // Keep trying, a little later each time, while nobody asks.
      clearTimeout(retrying);
      retrying = setTimeout(() => void readQueue(), 15_000);
      return;
    }
    set({ status: "offline", counts: null });
  }
}

export async function loadMore(): Promise<void> {
  const p = getPort();
  const { tab, filters, next } = get();
  if (next === null) return;
  const ask = askFor(tab, filters);
  try {
    const page = await p.queue(ask.view, ask.filters, next);
    set((s) => ({ lines: [...s.lines, ...page.lines.filter((l) => !s.lines.some((held) => held.id === l.id))], next: page.next, counts: page.counts }));
  } catch {
    set({ status: "offline" });
  }
}

export async function bootDeskStore(p: DeskPort): Promise<void> {
  setPort(p);
  const floor = p.kind === "sample" ? SAMPLE_SEEN_FLOOR : stored<string | null>(FLOOR_KEY, null);
  const seenFloor = floor ?? new Date(p.now()).toISOString();
  if (floor === null) keep(FLOOR_KEY, seenFloor);
  set({ seen: p.kind === "sample" ? {} : stored(SEEN_KEY, {}), seenFloor });
  try {
    const [me, setup, views] = await Promise.all([p.me(), p.setup(), p.savedViews().catch(() => [] as SavedView[])]);
    set({ me, setup, views, ready: true });
  } catch {
    set({ ready: true, status: "offline" });
    clearTimeout(retrying);
    retrying = setTimeout(() => void bootDeskStore(p), 15_000);
    return;
  }
  await readQueue();
  stopListening?.();
  stopListening = p.listen(
    (change) => {
      for (const on of hearers) on(change);
      if (change.kind === "created") set((s) => ({ liveNew: s.liveNew + 1 }));
      // A change to a ticket on screen is read again quietly, a moment after the last one.
      clearTimeout(quiet);
      if (change.kind === "updated") quiet = setTimeout(() => void readQueue(true), 400);
    },
    () => {
      for (const on of hearers) on(null);
      void readQueue(true);
      set({ liveBack: true });
      clearTimeout(backTimer);
      backTimer = setTimeout(() => set({ liveBack: false }), 4000);
    },
  );
}

export const retry = (): void => {
  clearTimeout(retrying);
  if (get().me === null) void bootDeskStore(getPort());
  else void readQueue();
};

export function setTab(tab: QueueTab): void {
  set({ tab, selected: [], cursor: -1, activeView: null });
  void readQueue();
}

export function setFilter(key: FilterKey, value: string | null): void {
  set((s) => {
    const filters = { ...s.filters };
    if (value === null || value === "") delete filters[key];
    else filters[key] = value;
    return { filters, selected: [], cursor: -1, activeView: null };
  });
  void readQueue();
}

export function clearFilters(): void {
  set({ filters: {}, selected: [], cursor: -1, activeView: null });
  void readQueue();
}

export function applyView(view: SavedView): void {
  const filters: Filters = {};
  for (const key of FILTER_KEYS) if (view.filters[key] !== undefined) filters[key] = view.filters[key];
  set({ filters, activeView: view.id, selected: [], cursor: -1 });
  void readQueue();
}

export async function saveView(name: string): Promise<SavedView | null> {
  try {
    const view = await getPort().saveView(name, get().filters);
    set((s) => ({ views: [...s.views, view], activeView: view.id, dialog: null }));
    return view;
  } catch {
    return null;
  }
}

export async function removeView(id: string): Promise<boolean> {
  try {
    await getPort().removeView(id);
    set((s) => ({ views: s.views.filter((v) => v.id !== id), activeView: s.activeView === id ? null : s.activeView }));
    return true;
  } catch {
    return false;
  }
}

export const toggleFilters = (): void => set((s) => ({ filtersOpen: !s.filtersOpen }));
export const closeFilters = (): void => set({ filtersOpen: false });

export function toggleSelect(id: string): void {
  set((s) => ({ selected: s.selected.includes(id) ? s.selected.filter((one) => one !== id) : [...s.selected, id] }));
}
export function selectPage(on: boolean): void {
  set((s) => ({ selected: on ? s.lines.map((l) => l.id) : [] }));
}
export const clearSelection = (): void => set({ selected: [] });

export const moveCursor = (by: number): void => set((s) => ({ cursor: s.lines.length === 0 ? -1 : Math.max(0, Math.min(s.lines.length - 1, s.cursor + by)) }));
export const setCursor = (at: number): void => set({ cursor: at });

export const openDialog = (dialog: Dialog): void => set({ dialog });
export const closeDialog = (): void => set({ dialog: null });

export function setKeysOn(on: boolean): void {
  keep(KEYS_KEY, on);
  set({ keysOn: on });
}

/** Show the tickets the stream said were made: the queue is read again from the top. */
export function showNew(): void {
  set({ liveNew: 0, cursor: -1 });
  void readQueue();
}

export function isUnread(line: Line): boolean {
  const { seen, seenFloor } = get();
  if (line.updatedAt === null) return false;
  return line.updatedAt > (seen[line.id] ?? seenFloor);
}

export function markSeen(line: Line): void {
  const at = line.updatedAt ?? new Date(getPort().now()).toISOString();
  set((s) => {
    const seen = { ...s.seen, [line.id]: at };
    const ids = Object.keys(seen);
    // The browser keeps the last few hundred; an older one falls back to the first visit's moment.
    if (ids.length > SEEN_KEPT) for (const id of ids.slice(0, ids.length - SEEN_KEPT)) delete seen[id];
    if (getPort().kind !== "sample") keep(SEEN_KEY, seen);
    return { seen };
  });
}

export function go(route: Route): void {
  set({ route, dialog: null });
  const path = route.screen === "queue" ? "" : route.screen === "ticket" ? `tickets/${encodeURIComponent(route.code)}` : [route.section, ...(route.path ?? []).map(encodeURIComponent)].join("/");
  try {
    const base = import.meta.env.BASE_URL.endsWith("/") ? import.meta.env.BASE_URL : `${import.meta.env.BASE_URL}/`;
    window.history.pushState({ desk: route }, "", `${base}${path}${window.location.search}`);
  } catch {
    // A page with no history (a test): the route still changes.
  }
}

export function openTicket(line: Line): void {
  markSeen(line);
  go({ screen: "ticket", code: line.code, id: line.id });
}

/** Run a bulk change on the selection; answers what to say, or null when nothing was done. */
/** A bulk change of the selected tickets, or of `ids` (an Undo's, after the selection moved on). */
export async function runBulk(action: BulkAction, ids: string[] = get().selected): Promise<{ done: number; doneIds: string[]; refused: BulkOutcome[]; lost: boolean }> {
  set({ dialog: null });
  // An assign to oneself is a take: a colleague's ticket refused says so.
  const verb = action.kind === "assign" && action.assignee !== null && action.assignee === get().me?.agentId ? "take" : action.kind;
  try {
    const outcomes = await getPort().bulk(ids, action);
    const done = outcomes.filter((o) => o.outcome === "done").length;
    const refused = outcomes.filter((o) => o.outcome !== "done").map((o) => (o.code === null ? o : { ...o, code: assignRefusal(o.code, verb) }));
    if (ids === get().selected) set({ selected: refused.map((o) => o.ticket) });
    await readQueue(true);
    // A change of one's own is no news: what was done reads as seen.
    const changed = new Set(outcomes.filter((o) => o.outcome === "done").map((o) => o.ticket));
    for (const line of get().lines) if (changed.has(line.id)) markSeen(line);
    return { done, doneIds: [...changed], refused, lost: false };
  } catch (error) {
    if (error instanceof DeskError) return { done: 0, doneIds: [], refused: ids.map((ticket) => ({ ticket, outcome: "refused", code: assignRefusal(error.code, verb) })), lost: false };
    await readQueue(true);
    return { done: 0, doneIds: [], refused: [], lost: true };
  }
}

/** For a test: the store as it starts. */
export function resetDesk(): void {
  clearTimeout(toastTimer);
  clearTimeout(backTimer);
  clearTimeout(quiet);
  clearTimeout(retrying);
  stopListening?.();
  stopListening = null;
  reading = 0;
  set({
    ready: false,
    me: null,
    setup: null,
    route: { screen: "queue" },
    tab: "all",
    filters: {},
    filtersOpen: false,
    activeView: null,
    status: "loading",
    lines: [],
    next: null,
    counts: null,
    cursor: -1,
    selected: [],
    liveNew: 0,
    liveBack: false,
    toast: null,
    dialog: null,
    views: [],
    keysOn: true,
    seen: {},
    seenFloor: "",
    said: "",
  });
}
