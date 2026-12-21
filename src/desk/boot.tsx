/**
 * Starting the desk: which port it reads through, then the page.
 *
 *   hosted staff   the operator's session, through `surface-config.json`;
 *                  a page that gets no config says it can't reach Support,
 *                  never the sample in its place
 *   demo           Hearth's sample at its clock, nothing sent. The address
 *                  tries a state: `?viewer=maya` (who signs in),
 *                  `?state=loading` or `offline`, `?theme=dark`, `?lang=ar-EG`.
 */
import "./desk.css";

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { isLocaleTag } from "../i18n/locales.ts";
import { DeskApp } from "./App.tsx";
import { DeskI18nProvider } from "./i18n.tsx";
import { LostReply, type DeskPort } from "./port.ts";
import { sampleRecordsPort } from "./records-sample.ts";
import { staffRecordsPort } from "./records-staff.ts";
import { setRecordsPort, unreachableRecords } from "./records-store.ts";
import { sampleSetupPort } from "./setup-sample.ts";
import { staffSetupPort } from "./setup-staff.ts";
import { setDashboard, setSetupPort, unreachableSetup } from "./setup-store.ts";
import { sampleDeskPort } from "./sample-port.ts";
import { loadStaffDeskConfig, staffDeskPort } from "./staff-port.ts";
import { bootDeskStore, useDesk, type Route } from "./store.ts";

/** A port whose every read is lost: a hosted page that got no config. */
function unreachablePort(): DeskPort {
  const no = () => Promise.reject(new LostReply());
  return {
    kind: "staff",
    now: () => Date.now(),
    zone: () => Intl.DateTimeFormat().resolvedOptions().timeZone,
    me: no,
    setup: no,
    queue: no,
    bulk: no,
    savedViews: no,
    saveView: no,
    removeView: no,
    search: () => Promise.resolve([]),
    ticket: no,
    reply: no,
    note: no,
    change: no,
    resend: no,
    savedReplies: no,
    fillReply: no,
    upload: no,
    mergeCandidates: no,
    merge: no,
    unmerge: no,
    split: no,
    followUp: no,
    spam: no,
    notSpam: no,
    cc: no,
    confirmAsk: no,
    listen: () => () => undefined,
  };
}

/** Where the address says the reader is: the queue, a ticket (`tickets/HD-3512`), or a section. */
export function routeOf(pathname: string, base: string): Route {
  const rest = pathname.startsWith(base) ? pathname.slice(base.length) : pathname.replace(/^\//, "");
  const [first, second, ...more] = rest.split("/").filter((p) => p !== "");
  if (first === "tickets" && second !== undefined) return { screen: "ticket", code: decodeURIComponent(second), id: "" };
  if (first === "customers" || first === "kb" || first === "replies" || first === "inboxes" || first === "targets" || first === "reports") {
    const path = (second === undefined ? [] : [second, ...more]).map((p) => decodeURIComponent(p));
    return path.length === 0 ? { screen: "section", section: first } : { screen: "section", section: first, path };
  }
  return { screen: "queue" };
}

export async function bootDeskApp(mode: { hosted: boolean; demo: boolean }): Promise<void> {
  const search = new URLSearchParams(window.location.search);
  let port: DeskPort;
  let locale: string | null = null;
  if (mode.demo) {
    const state = search.get("state");
    port = sampleDeskPort({ viewer: search.get("viewer") ?? "tunde", offline: state === "offline", delay: state === "loading" ? 3_600_000 : 0 });
    setRecordsPort(sampleRecordsPort({ viewer: search.get("viewer") ?? "tunde", offline: state === "offline" }));
    const worn = search.get("worn");
    setSetupPort(sampleSetupPort({ viewer: search.get("viewer") ?? "tunde", offline: state === "offline", noAddon: search.get("addon") === "off", ...(worn === "worn" || worn === "server" ? { worn } : {}) }));
    const theme = search.get("theme");
    if (theme === "dark" || theme === "light") document.documentElement.setAttribute("data-theme", theme);
    locale = search.get("lang");
  } else {
    const config = mode.hosted ? await loadStaffDeskConfig() : null;
    port = config === null ? unreachablePort() : staffDeskPort(config);
    setRecordsPort(config === null ? unreachableRecords() : staffRecordsPort(config));
    setSetupPort(config === null ? unreachableSetup() : staffSetupPort(config));
    // The dashboard sits at the server's root: a staff page under /apps/… or on a mapped domain alike.
    setDashboard(config === null ? null : window.location.origin);
    locale = config?.locale ?? null;
  }
  const base = import.meta.env.BASE_URL.endsWith("/") ? import.meta.env.BASE_URL : `${import.meta.env.BASE_URL}/`;
  useDesk.setState({ route: routeOf(window.location.pathname, base) });
  window.addEventListener("popstate", () => useDesk.setState({ route: routeOf(window.location.pathname, base), dialog: null }));
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <DeskI18nProvider zone={port.zone()} initial={isLocaleTag(locale) ? locale : null}>
        <DeskApp />
      </DeskI18nProvider>
    </StrictMode>,
  );
  await bootDeskStore(port);
}
