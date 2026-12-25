/**
 * One read for a records screen: loading, then the answer, a lost reply
 * (try again), a refusal (this person may not) or a conflict (things are not
 * as the screen says), never a guess. A newer
 * read wins over an older one still on its way.
 */
import { useCallback, useEffect, useRef, useState } from "react";

import { DeskError } from "./port.ts";

export type Read<T> = { state: "loading" } | { state: "ready"; data: T } | { state: "lost" } | { state: "refused"; code: string } | { state: "missing" } | { state: "conflict"; code: string };

export function readOf(error: unknown): Exclude<Read<never>, { state: "loading" | "ready" }> {
  if (error instanceof DeskError) {
    if (error.status === 404) return { state: "missing" };
    if (error.status === 403) return { state: "refused", code: error.code };
    if (error.status === 409) return { state: "conflict", code: error.code };
  }
  return { state: "lost" };
}

export function useRead<T>(read: () => Promise<T>, deps: readonly unknown[]): { read: Read<T>; again: () => void; set: (data: T) => void } {
  const [state, setState] = useState<Read<T>>({ state: "loading" });
  const turn = useRef(0);
  const run = useCallback(() => {
    const mine = ++turn.current;
    setState((s) => (s.state === "ready" ? s : { state: "loading" }));
    read().then(
      (data) => mine === turn.current && setState({ state: "ready", data }),
      (error: unknown) => mine === turn.current && setState(readOf(error)),
    );
  }, deps);
  useEffect(() => {
    run();
  }, [run]);
  return { read: state, again: run, set: (data) => setState({ state: "ready", data }) };
}
