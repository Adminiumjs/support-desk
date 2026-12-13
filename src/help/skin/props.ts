/**
 * THE HELP CENTRE'S SKIN SLOTS AND THEIR PROPS, AS TYPES.
 *
 * Support Desk is tier B: the help centre is a door to the desk, not a site,
 * so a look draws its frame only: the owner's one line above the header (the
 * announcement), the header and the footer. Each slot is given exactly the
 * props below and nothing else, so a skin sees what the page chooses to show
 * and never the rows behind it. Front Desk (`frontdesk.tsx`) is the built-in
 * drawing of each, from the same props.
 *
 * What is never a slot, whatever the look:
 *   - every screen's own main (search, articles, the form, a request and its
 *     thread, sign-in, the code, the confirm pages, status, the legal pages):
 *     the page's, restyled through tokens only;
 *   - the service-status band under the announcement (the help centre's own);
 *   - the privacy lines, service status and Preferences in the footer, and the
 *     legal band after it.
 *
 * Prop kinds, as the kit names them: text, image (`{ url, alt } | null`, only
 * ever drawn through `src`), route (a route id of the page's, `routes.ts`),
 * target (a route id or a checked `https:` / `mailto:` address the owner
 * typed). A slot's own words come as `t`, each in the reader's language.
 */
import type { Image } from "@adminiumjs/skin-kit";

import type { RouteId } from "./routes.ts";

type Words<K extends string> = { readonly [k in K]: string };

/** A link to one of the help centre's routes. */
export type RouteLink = { label: string; to: RouteId };
/** A link the owner typed: a route id, or a checked address. */
export type Target = { label: string; to: string };

/** The page's own controls a slot may place (`hosts.tsx`). */
export const HOSTS = ["language", "menu"] as const;
export type HostId = (typeof HOSTS)[number];

export type SlotProps = {
  /** The owner's one line, under the header: its words, and a link to one of the help centre's routes or a checked address. */
  announcement: { text: string; link: Target | null; t: Words<"label"> };
  header: {
    /** The business's name, as the help centre shows it. */
    name: string;
    /** Its logo; null while it has none. */
    logo: Image;
    /** The help search: null on the help home itself (its search is the page's) and while the help centre is off. */
    search: RouteLink | null;
    /** The reader's language, by name and tag. The switch itself is the `language` host. */
    language: { label: string; tag: string };
    /** "My requests" for a signed-in reader, "Sign in" otherwise. */
    account: RouteLink;
    /** "New request" while the web form takes requests. */
    newRequest: RouteLink | null;
    t: Words<"home">;
  };
  footer: {
    /** The support hours in words ("Mon–Fri 08:30–17:30, Sat 09:00–13:00"); null while none are set. */
    hours: string | null;
    t: Words<"hours">;
  };
};

export type SlotId = keyof SlotProps;
type PropName<K extends SlotId> = Exclude<keyof SlotProps[K], "t">;

/** Every prop of every slot, by name: the contract lists the same. */
export const SLOT_PROPS = {
  announcement: ["text", "link"],
  header: ["name", "logo", "search", "language", "account", "newRequest"],
  footer: ["hours"],
} as const satisfies { readonly [K in SlotId]: readonly PropName<K>[] };

type Unlisted = { [K in SlotId]: Exclude<PropName<K>, (typeof SLOT_PROPS)[K][number]> }[SlotId];
export const SLOT_PROPS_COMPLETE: [Unlisted] extends [never] ? true : never = true;

export type SlotInput<K extends SlotId> = Omit<SlotProps[K], "t">;

/** The hosts each slot may place; the header must place the language switch. */
export const SLOT_HOSTS: { readonly [K in SlotId]: readonly HostId[] } = { announcement: [], header: ["language", "menu"], footer: [] };
export const REQUIRED_HOSTS: { readonly [K in SlotId]?: readonly (readonly HostId[])[] } = { header: [["language"]] };

/** On a rules screen only these slots draw (the frame); the screen's main is the page's own. */
export const RULES_SLOTS: readonly SlotId[] = ["announcement", "header", "footer"];
