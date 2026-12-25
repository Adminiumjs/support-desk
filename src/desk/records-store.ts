/**
 * The records screens' own state beside the queue's store: the port they read
 * through, what the person may do there, and the heading a screen puts in the
 * top bar (its title and line under it) once it knows them.
 */
import { create } from "zustand";

import { LostReply } from "./port.ts";
import type { RecordsMay, RecordsPort } from "./records-port.ts";
import { useDesk } from "./store.ts";

let port: RecordsPort | null = null;

export const setRecordsPort = (next: RecordsPort): void => {
  port = next;
  useRecords.setState({ may: null });
};
export const getRecords = (): RecordsPort => {
  if (port === null) throw new Error("The desk has no records port.");
  return port;
};

interface RecordsStore {
  /** Null until read; a read that failed leaves both rights off. */
  may: RecordsMay | null;
  title: string | null;
  sub: string;
}

export const useRecords = create<RecordsStore>(() => ({ may: null, title: null, sub: "" }));

export async function readMay(): Promise<RecordsMay> {
  const held = useRecords.getState().may;
  if (held !== null) return held;
  const may = await getRecords()
    .may()
    .catch(() => ({ privacy: false, kb: false }));
  useRecords.setState({ may });
  return may;
}

/** The top bar's heading for the screen on show; null gives the section's name. */
export const setHeading = (title: string | null, sub = ""): void => useRecords.setState({ title, sub });

// A new place drops the last screen's heading as the route changes, before the new screen draws and names itself.
useDesk.subscribe((now, before) => {
  if (now.route !== before.route) setHeading(null);
});

/** A port whose every read is lost: a hosted page that got no config. */
export function unreachableRecords(): RecordsPort {
  const no = () => Promise.reject(new LostReply());
  return {
    may: no,
    customers: no,
    customer: no,
    noSurveys: no,
    exportFacts: no,
    exportNotes: no,
    addressPeople: no,
    prepareExport: no,
    exportState: no,
    exportUrl: () => null,
    erasePreview: no,
    erase: no,
    categories: no,
    reorderCategories: no,
    articles: no,
    article: no,
    saveArticle: no,
    misses: no,
    replies: no,
    saveReply: no,
    removeReply: no,
  };
}
