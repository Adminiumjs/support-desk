/**
 * Starting the help centre: which port it reads through, then the page.
 *
 *   hosted customer / connected   the public port, on the served or baked key
 *                                 (and a second client on the `ticket` key,
 *                                 for a request's own mail link)
 *   demo                          Hearth's sample at its clock, nothing sent
 *                                 (`?look=` tries a built-in look)
 *
 * A hosted page with no config draws the "can't reach Support" screen: never
 * the sample in its place.
 */
import "./looks.css";
import "./help.css";

import { createPublicClient } from "@adminiumjs/public-client";
import { StrictMode, useCallback } from "react";
import { createRoot } from "react-dom/client";

import { HelpApp } from "./App.tsx";
import { changedWords, resolveHelpConfig, type HelpConfig } from "./config.ts";
import { HelpI18nProvider } from "./i18n.tsx";
import { isLook, takeServedLook } from "./looks.ts";
import { publicHelpPort } from "./public-port.ts";
import { sampleHelpPort } from "./sample-port.ts";
import { bootSkin } from "./skin/kit.tsx";
import { setPort } from "./store.ts";
import type { HelpPort } from "./port.ts";
import type { LocaleTag } from "../i18n/locales.ts";

function Root({ config, preview }: { config: HelpConfig | null; preview: boolean }) {
  const changed = useCallback((tag: LocaleTag) => changedWords(config, tag), [config]);
  return (
    <StrictMode>
      <HelpI18nProvider changed={changed}>
        <HelpApp preview={preview} />
      </HelpI18nProvider>
    </StrictMode>
  );
}

/** A port that answers every read with "unreachable": a hosted page that got no config. */
function unreachablePort(): HelpPort {
  const no = () => Promise.reject(new Error("This help centre has no configuration."));
  return new Proxy({ kind: "public", reader: () => ({ kind: "guest" }) } as unknown as HelpPort, {
    get: (target, key) => (key in target ? (target as unknown as Record<string | symbol, unknown>)[key] : no),
  });
}

/** The demo's look from its address (`?look=editorial`, `?look=lantern`): the demo only, never a served page. */
function demoLook(): string | null {
  const look = new URLSearchParams(window.location.search).get("look");
  return isLook(look) ? look : null;
}

export async function bootHelp(mode: { hosted: boolean; demo: boolean }): Promise<void> {
  const config = mode.demo ? null : await resolveHelpConfig({ hosted: mode.hosted });
  if (config !== null) {
    // A preview or throwaway server's built-in look, for this page load only; a package draws over it.
    takeServedLook(config.look);
    // The install's own skin, when it has one: loaded within the kit's budget or not at all, before the first paint.
    // An open tab asks the config again when it is shown: a skin taken away drops at once.
    if (config.skin !== null) await bootSkin(config.skin, async () => (await resolveHelpConfig({ hosted: mode.hosted }))?.skin ?? null);
  }
  if (mode.demo) setPort(sampleHelpPort({ look: demoLook(), germanNotice: new URLSearchParams(window.location.search).get("legal") === "de" }));
  else if (config === null) setPort(unreachablePort());
  else {
    const client = createPublicClient({ baseUrl: config.baseUrl, publishableKey: config.publishableKey });
    const ticketKey = config.publicKeys["ticket"];
    const linkClient = ticketKey === undefined ? null : createPublicClient({ baseUrl: config.baseUrl, publishableKey: ticketKey });
    if (client === null) setPort(unreachablePort());
    else setPort(publicHelpPort({ client, linkClient, tables: config.tables }));
  }
  createRoot(document.getElementById("root")!).render(<Root config={config} preview={mode.demo} />);
}
