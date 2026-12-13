/**
 * The help centre's own state: where the reader is, their preferences, and
 * a request being written (kept while they read a suggested article).
 * Nothing here is a row: rows come from the port, as each screen asks.
 */
import { create } from "zustand";

import type { HelpPort, SentFile } from "./port.ts";
import { baseOf, parseRoute, pathOf, type Route } from "./route.ts";

export type ThemeChoice = "system" | "light" | "dark";
export type TextSize = "normal" | "large" | "larger";

export interface Draft {
  topicId: string | null;
  productId: string | null;
  subject: string;
  body: string;
  name: string;
  email: string;
  orderRef: string;
  serial: string;
  /** Files the desk took for this form, kept while the reader is away (a day on the server). */
  files: SentFile[];
  retryKey: string;
}

/** What the confirm card shows after a guest's request is sent: the address and the retry key. */
export interface Pending {
  email: string;
  retryKey: string;
  draft: Draft;
}

interface HelpState {
  route: Route;
  /** A note the next screen reads once ("We've sent the link again."). */
  flash: string | null;
  theme: ThemeChoice;
  textSize: TextSize;
  reduceMotion: boolean;
  draft: Draft | null;
  pending: Pending | null;
  /** The survey mail's answer, for the request its link opened, until the request's page records it. */
  rateAnswer: { code: string; score: "good" | "bad" } | null;
  /** The address the sign-in code went to. */
  signInEmail: string | null;
  /** Bumped when the reader signs in or out, so screens read again. */
  readerVersion: number;
}

const PREFS_KEY = "helpdesk-help-prefs";

/** A key a write is sent again with: long enough nobody else holds it. */
export function newRetryKey(): string {
  const bytes = new Uint8Array(18);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_"[b % 64]).join("");
}

export const emptyDraft = (): Draft => ({ topicId: null, productId: null, subject: "", body: "", name: "", email: "", orderRef: "", serial: "", files: [], retryKey: newRetryKey() });

function storedPrefs(): Pick<HelpState, "theme" | "textSize" | "reduceMotion"> {
  const motion = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  try {
    const raw = JSON.parse(localStorage.getItem(PREFS_KEY) ?? "{}") as Partial<Record<string, unknown>>;
    return {
      theme: raw["theme"] === "light" || raw["theme"] === "dark" ? raw["theme"] : "system",
      textSize: raw["textSize"] === "large" || raw["textSize"] === "larger" ? raw["textSize"] : "normal",
      reduceMotion: typeof raw["reduceMotion"] === "boolean" ? raw["reduceMotion"] : motion,
    };
  } catch {
    return { theme: "system", textSize: "normal", reduceMotion: motion };
  }
}

export const useHelp = create<HelpState>(() => ({
  route: { view: "home" },
  flash: null,
  ...storedPrefs(),
  draft: null,
  pending: null,
  rateAnswer: null,
  signInEmail: null,
  readerVersion: 0,
}));

export function savePrefs(): void {
  const { theme, textSize, reduceMotion } = useHelp.getState();
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify({ theme, textSize, reduceMotion }));
  } catch {
    // A choice that can't be remembered still holds for this visit.
  }
}

let port: HelpPort | null = null;
export const setPort = (p: HelpPort): void => {
  port = p;
};
export function usePort(): HelpPort {
  if (port === null) throw new Error("The help centre started without its port.");
  return port;
}

const base = (): string => baseOf(window.location.pathname, import.meta.env.BASE_URL);

/** Where an address under the help centre points, for an `<a href>`. */
export const hrefOf = (route: Route): string => `${base()}${pathOf(route)}`;

/** Open a route: in the address bar, and on the page. Focus moves to the new heading (the screen does it). */
export function go(route: Route, options: { replace?: boolean; flash?: string } = {}): void {
  const url = hrefOf(route);
  if (options.replace === true) window.history.replaceState(null, "", url);
  else window.history.pushState(null, "", url);
  useHelp.setState({ route, flash: options.flash ?? null });
  window.scrollTo({ top: 0 });
}

/** The route the address bar holds now. */
export function routeFromLocation(): Route {
  const b = base();
  const path = window.location.pathname.startsWith(b) ? window.location.pathname.slice(b.length) : window.location.pathname;
  return parseRoute(path, window.location.search, window.location.hash);
}

export function readerChanged(): void {
  useHelp.setState((s) => ({ readerVersion: s.readerVersion + 1 }));
}
