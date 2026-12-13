/**
 * The help centre's built-in looks, as the values the owner's accent is held to (`brand.ts`): each look's grounds,
 * words and tones, light and dark, and the faces it lists. `looks.css` draws them; `looks.test.ts` holds the two
 * equal and measures every pair.
 *
 *   - Front Desk (`hearth`): the default, no `data-look`. Never called "Hearth" where an owner picks.
 *   - Editorial: the family's look.
 *   - Lantern: the help centre's own, worn by no other app.
 */
import type { FaceCatalogue, HoldLook } from "@adminiumjs/skin-kit";

/** The looks an owner may pick beside Front Desk, each a `data-look` on the root. */
export const LOOK_IDS = ["editorial", "lantern"] as const;
export type LookId = (typeof LOOK_IDS)[number];

export const isLook = (value: unknown): value is LookId => typeof value === "string" && (LOOK_IDS as readonly string[]).includes(value);

/** Every built-in look, in the contract's order: Front Desk first. */
export const BUILT_IN_LOOKS = ["hearth", ...LOOK_IDS] as const;
export type BuiltInLook = (typeof BUILT_IN_LOOKS)[number];

export const isBuiltInLook = (value: unknown): value is BuiltInLook => value === "hearth" || isLook(value);

/**
 * The built-in look a preview or throwaway server names in the served config (`look`), for this page load only: held
 * here and nowhere else, so the next load wears the owner's choice again.
 */
let served: BuiltInLook | null = null;

/** Take the served config's `look`: one of the page's own ids, or nothing (an unknown id, a non-string or "" is ignored). */
export function takeServedLook(value: unknown): void {
  served = isBuiltInLook(value) ? value : null;
}

export const servedLook = (): BuiltInLook | null => served;

/** The look worn (null: Front Desk, no `data-look`): a served look stands in for the owner's choice. */
export function wornLook(chosen: unknown): LookId | null {
  const look = served ?? chosen;
  return isLook(look) ? look : null;
}

export const FRONT_DESK_LOOK: HoldLook = { tokens: { light: { "--bg": "#f6f6f8", "--surface": "#ffffff", "--surface-2": "#fafafa", "--surface-3": "#f1f1f4", "--border-control": "#84848f", "--fg": "#191920", "--fg-muted": "#4a4a54", "--fg-subtle": "#5a5a65", "--accent-fg": "#ffffff", "--accent-2": "#191920", "--accent-2-fg": "#ffffff", "--pos": "#0b7a57", "--warn": "#a65600", "--danger": "#ca263b", "--info": "#1c59e0" }, dark: { "--bg": "#0a0a0d", "--surface": "#141419", "--surface-2": "#1a1a20", "--surface-3": "#24242c", "--border-control": "#8b8b96", "--fg": "#f4f4f6", "--fg-muted": "#b7b7c3", "--fg-subtle": "#a1a1ad", "--accent-fg": "#0f0f14", "--accent-2": "#f4f4f6", "--accent-2-fg": "#0f0f14", "--pos": "#3ecf8e", "--warn": "#e0a458", "--danger": "#ff6b6b", "--info": "#6ea8ff" } }, accent: { light: "#2563eb", dark: "#7fa7ff" }, faces: { heading: ["Manrope"], text: ["Manrope"] } };

export const LOOKS: Record<LookId, HoldLook> = {
  editorial: { tokens: { light: { "--bg": "#f4f0e8", "--surface": "#fbf9f4", "--surface-2": "#f7f3ec", "--surface-3": "#ebe5d9", "--border-control": "#8c8270", "--fg": "#17150f", "--fg-muted": "#47423a", "--fg-subtle": "#57513f", "--accent-fg": "#ffffff", "--accent-2": "#1f3a5f", "--accent-2-fg": "#ffffff", "--pos": "#0a6b4c", "--warn": "#8c4a00", "--danger": "#b01e32", "--info": "#1a52cc" }, dark: { "--bg": "#12110e", "--surface": "#1a1915", "--surface-2": "#211f1a", "--surface-3": "#2b2822", "--border-control": "#8d8676", "--fg": "#f2eee4", "--fg-muted": "#c8c1b2", "--fg-subtle": "#ada596", "--accent-fg": "#17150f", "--accent-2": "#a9c2e3", "--accent-2-fg": "#12110e", "--pos": "#3ecf8e", "--warn": "#e0a458", "--danger": "#ff6b6b", "--info": "#6ea8ff" } }, accent: { light: "#8a1d14", dark: "#f2a091" }, faces: { heading: ["Fraunces", "Libre Franklin"], text: ["Fraunces", "Libre Franklin"] } },
  lantern: { tokens: { light: { "--bg": "#f6efe3", "--surface": "#fffaf2", "--surface-2": "#fbf4e8", "--surface-3": "#f0e6d6", "--border-control": "#8b7b68", "--fg": "#231a26", "--fg-muted": "#4d4150", "--fg-subtle": "#5f5262", "--accent-fg": "#ffffff", "--accent-2": "#e9a23b", "--accent-2-fg": "#2b1a05", "--pos": "#0c6a46", "--warn": "#8a4800", "--danger": "#ad2238", "--info": "#2a4fb0" }, dark: { "--bg": "#16101a", "--surface": "#1f1724", "--surface-2": "#261d2b", "--surface-3": "#312636", "--border-control": "#91839a", "--fg": "#f6eee6", "--fg-muted": "#d3c7c4", "--fg-subtle": "#b8aaae", "--accent-fg": "#1d1022", "--accent-2": "#f1b459", "--accent-2-fg": "#24160a", "--pos": "#52d39d", "--warn": "#f0b061", "--danger": "#ff8b8f", "--info": "#8fb5ff" } }, accent: { light: "#5a2a5f", dark: "#dcaee0" }, faces: { heading: ["Bricolage Grotesque", "Figtree"], text: ["Bricolage Grotesque", "Figtree"] } },
};

/** The faces the looks list, as stacks: an Arabic letter falls through to the look's Arabic face. */
export const FACES: FaceCatalogue = {
  Manrope: { stack: '"Manrope", system-ui, sans-serif' },
  Fraunces: { stack: '"Fraunces", "Markazi Text", Georgia, serif' },
  "Libre Franklin": { stack: '"Libre Franklin", "Markazi Text", system-ui, sans-serif' },
  "Bricolage Grotesque": { stack: '"Bricolage Grotesque", "IBM Plex Sans Arabic", system-ui, sans-serif' },
  Figtree: { stack: '"Figtree", "IBM Plex Sans Arabic", system-ui, sans-serif' },
};

/** The share of the accent the soft tint takes, in both themes (the contract's `derived`). */
export const LOOK_TINT = 12;
