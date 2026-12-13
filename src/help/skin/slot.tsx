/**
 * The help centre's `Slot`: `<Slot id="header" props={…} />` draws the look in
 * force's drawing of a slot (Front Desk's, `frontdesk.tsx`, until a skin
 * package is worn), inside a `display: contents` wrapper that carries
 * `data-slot`.
 */
import { makeSlot } from "@adminiumjs/skin-kit/react";
import type { ComponentType } from "react";

import { useHelpI18n, type T } from "../i18n.tsx";
import { FRONT_DESK } from "./frontdesk.tsx";
import type { SlotId, SlotProps } from "./props.ts";

/** Each slot's own words, in the reader's language. */
export const WORDS: { [K in SlotId]: (t: T) => SlotProps[K]["t"] } = {
  announcement: (t) => ({ label: t("annLabel") }),
  header: (t) => ({ home: t("helpHome") }),
  footer: (t) => ({ hours: t("footerHours") }),
};

const useT = (): T => useHelpI18n().t;
const useDrawing = <K extends SlotId>(id: K): ComponentType<SlotProps[K]> => FRONT_DESK[id] as unknown as ComponentType<SlotProps[K]>;

export const Slot = makeSlot<SlotProps, T>({ className: "hc-slot", words: WORDS, useT, useDrawing });
