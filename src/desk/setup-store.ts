/**
 * The setup screens' port: set once at boot, the sample's or the server's.
 * What a person may do there is the desk's own `me` (its rights), read by the
 * queue's store.
 */
import { LostReply } from "./port.ts";
import type { SetupPort } from "./setup-port.ts";

let port: SetupPort | null = null;
/** Where the Adminium dashboard is, for a link to its own pages (Mailboxes); null in the sample. */
let dashboard: string | null = null;

export const setDashboard = (root: string | null): void => {
  dashboard = root;
};
export const dashboardHref = (path: string): string | null => (dashboard === null ? null : `${dashboard.replace(/\/$/, "")}${path}`);

export const setSetupPort = (next: SetupPort): void => {
  port = next;
};
export const getSetup = (): SetupPort => {
  if (port === null) throw new Error("The desk has no setup port.");
  return port;
};

/** A port whose every read is lost: a hosted page that got no config. */
export function unreachableSetup(): SetupPort {
  const no = () => Promise.reject(new LostReply());
  return new Proxy({} as SetupPort, { get: () => no });
}
