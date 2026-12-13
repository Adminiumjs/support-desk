/**
 * The owner's brand on the help centre: an accent (and one for the dark theme), the faces and the corners, typed on
 * the desk's settings (`desk_settings`). The kit's `holdOwnerTheme` holds the accent over the look worn: a colour that
 * would not read as words on every ground, or whose own words would not read on it, is moved until it does; one that
 * is not a colour is left out. Faces come only from the look's own list; corners only from the kit's three shapes.
 * Nothing typed writes nothing, so a desk with no brand looks as its look does.
 */
import { holdOwnerTheme, type HoldLook } from "@adminiumjs/skin-kit";

import { FACES, FRONT_DESK_LOOK, isLook, LOOK_TINT, LOOKS } from "./looks.ts";
import type { OwnerLook } from "./port.ts";

const groundOf = (look: string | null): HoldLook => (isLook(look) ? LOOKS[look] : FRONT_DESK_LOOK);

/** The sheet that writes the held brand over the look worn; null when nothing typed holds. */
export function brandCss(owner: Pick<OwnerLook, "accent" | "accentDark" | "headingFace" | "textFace" | "shape">, look: string | null): string | null {
  const share = LOOK_TINT / 100;
  const held = holdOwnerTheme(
    groundOf(look),
    { accent: owner.accent, accentDark: owner.accentDark, headingFace: owner.headingFace, textFace: owner.textFace, shape: owner.shape },
    { faces: FACES, accentSoft: { light: share, dark: share } },
  );
  const decl = (vars: Readonly<Record<string, string>>) =>
    Object.entries(vars)
      .map(([k, v]) => `${k}: ${v};`)
      .join(" ");
  // The accent itself is the held pair, never in `vars`: written whenever it moved or was typed.
  const pair = held.accentPair;
  const light: Record<string, string> = { ...held.common, ...held.vars.light, ...(pair === null ? {} : { "--accent": pair.light }) };
  // The dark block restates every colour the light one writes, from the dark theme's own held values.
  const darkTokens: Readonly<Record<string, string>> = held.tokens.dark;
  const dark: Record<string, string> = pair === null ? {} : { "--accent": pair.dark };
  for (const key of new Set([...Object.keys(held.vars.light), ...Object.keys(held.vars.dark)])) {
    const value = darkTokens[key];
    if (value !== undefined) dark[key] = value;
  }
  const out: string[] = [];
  // One step over a look's own dark block (`:root[data-look][data-theme="dark"]`), so the owner's brand wins there too.
  if (Object.keys(light).length > 0) out.push(`:root:root:root:root { ${decl(light)} }`);
  if (Object.keys(dark).length > 0) out.push(`:root:root:root:root[data-theme="dark"] { ${decl(dark)} }`);
  return out.length === 0 ? null : out.join("\n");
}
