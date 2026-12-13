/**
 * The help centre's own controls a look may place in its header (a host): the
 * language switch and the menu. A look places them; it never draws its own, so
 * their names, their states and their keyboard paths stay the help centre's.
 * The language switch must be placed (the contract's `requiredHosts`).
 */
import type { HOST_OFF } from "@adminiumjs/skin-kit/react";
import type { ReactNode } from "react";

import { LanguageMenu, MenuButton } from "../shell/Shell.tsx";
import type { HostId } from "./props.ts";

/** The switch as words on a wide page, as an icon on a narrow one (the page's own container query picks one). */
function LanguageHost() {
  return (
    <span className="host-lang">
      <span className="only-desk">
        <LanguageMenu compact={false} />
      </span>
      <span className="only-phone">
        <LanguageMenu compact />
      </span>
    </span>
  );
}

export const HOST_DRAWERS: { readonly [K in HostId]: () => ReactNode | typeof HOST_OFF } = {
  language: () => <LanguageHost />,
  menu: () => <MenuButton />,
};

export function Host({ id }: { id: HostId }): ReactNode {
  const drawn = HOST_DRAWERS[id]();
  return typeof drawn === "symbol" ? null : drawn;
}
