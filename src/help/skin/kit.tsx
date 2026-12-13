/**
 * A BUSINESS'S OWN SKIN PACKAGE, WORN BY THE HELP CENTRE.
 *
 * Adminium hands an install's skin in its customer `surface-config.json`
 * (`skin`): one business's own look, as data, written for this build's
 * contract (`public/skin-contract.json`). The start-up is the skin kit's
 * (`createSkinBoot`), the same in every app; what is the help centre's is said
 * here: its hosts (the language switch and the menu, `hosts.tsx`), its links
 * (a route id is the page's own navigation, its address under the page's mount
 * for a new tab), and the screens a skin may dress: none (tier B).
 *
 * `bootSkin` loads the skin within the kit's budget or not at all, before the
 * first paint; `?skin=off` never loads one. Whatever fails is said in the
 * console and the page draws its own look; Studio says the same to the owner.
 *
 * NEVER IN THE DEMO OR THE DESK: only the help centre's start on a real
 * Adminium (`../boot.tsx`) calls it, and only with a served config.
 */
import type { SkinContract } from "@adminiumjs/skin-kit";
import { createSkinBoot, type SkinBoot, type SkinBootOptions } from "@adminiumjs/skin-kit/boot";
import type { SkinLinkProps } from "@adminiumjs/skin-kit/react";
import type { MouseEvent, ReactNode } from "react";

import CONTRACT_JSON from "../../../public/skin-contract.json";
import { useHelpI18n } from "../i18n.tsx";
import { go, hrefOf, useHelp } from "../store.ts";
import { HOST_DRAWERS } from "./hosts.tsx";
import { routeFor, screenOf } from "./routes.ts";
import { WORDS } from "./slot.tsx";

/** The contract this build speaks: the same file is served beside `index.html`, where Adminium reads it. */
export const CONTRACT = CONTRACT_JSON as unknown as SkinContract;

const plainClick = (e: MouseEvent): boolean => !(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0);

/**
 * A skin's link. A route id the page can open is its own navigation on a plain click and its address otherwise; an
 * address the page checked (`mailto:`, `https:`) or a part of the page (`#sk-…`) is drawn as it is; anything else
 * draws its words with no link.
 */
export function SkinLink({ to, external, className, label, children }: SkinLinkProps): ReactNode {
  const named = { ...(className === undefined ? {} : { className }), ...(label === undefined ? {} : { "aria-label": label }) };
  if (external || to.startsWith("#")) {
    return (
      <a href={to} {...named} {...(external ? { rel: "noopener noreferrer" } : {})}>
        {children}
      </a>
    );
  }
  const route = routeFor(to);
  if (route === null) return <span {...named}>{children}</span>;
  return (
    <a
      href={hrefOf(route)}
      {...named}
      onClick={(e) => {
        if (!plainClick(e)) return;
        e.preventDefault();
        go(route);
      }}
    >
      {children}
    </a>
  );
}

/** The help centre's start-up: its hosts, links and the screens a skin may dress. `more` is for tests only. */
export function makeSkinBoot(more: Pick<SkinBootOptions, "loadOptions" | "log" | "onNewer" | "rereadMs"> = {}): SkinBoot {
  return createSkinBoot(CONTRACT, {
    hosts: () => HOST_DRAWERS,
    // The contract lists no icons: no slot is handed one.
    icon: () => null,
    free: [],
    renderLink: (props) => <SkinLink {...props} />,
    ...more,
  });
}

export const SKIN: SkinBoot = makeSkinBoot();

/** Load and apply the config's skin, once, before the first paint. Never throws: any failure is the help centre's own look. */
export const bootSkin = (entry: unknown, reread?: () => Promise<unknown>): Promise<void> => SKIN.boot(entry, reread);

/** Give every slot below the loaded skin, for this screen, in the reader's language. */
export function HelpSkin({ children }: { children: ReactNode }): ReactNode {
  const { t, locale } = useHelpI18n();
  const route = useHelp((s) => s.route);
  const words = (slot: string): Readonly<Record<string, string>> => (WORDS as Record<string, ((tt: typeof t) => Record<string, string>) | undefined>)[slot]?.(t) ?? {};
  return (
    <SKIN.Provider view={screenOf(route)} language={locale} words={words}>
      {children}
    </SKIN.Provider>
  );
}
