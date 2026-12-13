/**
 * THE HELP CENTRE'S THREE BUILT-IN LOOKS, MEASURED.
 *
 *   - The values the owner's accent is held to (`looks.ts`) are the sheet's own (`looks.css`), in both themes.
 *   - Every pair the kit measures, and the help centre's own (words on the soft tones, the accent on its tint, the
 *     second accent's words), reads at AA in both themes of every look.
 *   - An owner's accent is held over the look worn and written above the look's own dark block; faces come only from
 *     the look's list; corners from the kit's three shapes; nothing typed writes nothing.
 *   - Every font file the sheet names is in `public/fonts`, beside its OFL text.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { aaPairs, appAaPairs, deriveTheme, HOLD_EDGES, HOLD_GROUNDS, HOLD_TEXTS, RADIUS_TOKENS, tokenValueProblem, type AppAaPair } from "@adminiumjs/skin-kit";
import { describe, expect, it } from "vitest";

import { brandCss } from "./brand.ts";
import { NO_OWNER_LOOK } from "./port.ts";
import { FRONT_DESK_LOOK, isBuiltInLook, isLook, LOOK_IDS, LOOK_TINT, LOOKS, takeServedLook, wornLook } from "./looks.ts";

const root = join(__dirname, "..", "..");
const sheet = readFileSync(join(__dirname, "looks.css"), "utf8");

/** The declarations of the sheet's block with exactly this selector. */
function block(selector: string): Map<string, string> {
  const at = sheet.indexOf(`${selector} {`);
  if (at < 0) throw new Error(`no block ${selector}`);
  const body = sheet.slice(sheet.indexOf("{", at) + 1, sheet.indexOf("}", at));
  const out = new Map<string, string>();
  for (const m of body.matchAll(/(--[\w-]+):\s*([^;]+);/g)) out.set(m[1]!, m[2]!.trim());
  return out;
}

/** A look's tokens in one theme, as the sheet draws them: the light block under the dark one's changes. */
function drawn(look: "hearth" | (typeof LOOK_IDS)[number], theme: "light" | "dark"): Record<string, string> {
  if (look === "hearth") {
    const light = block(":root,\n:root[data-look=\"hearth\"]");
    const dark = block(':root[data-theme="dark"],\n:root[data-look="hearth"][data-theme="dark"]');
    return Object.fromEntries(theme === "light" ? light : new Map([...light, ...dark]));
  }
  const light = block(`:root[data-look="${look}"]`);
  const dark = block(`:root[data-look="${look}"][data-theme="dark"]`);
  return Object.fromEntries(theme === "light" ? light : new Map([...light, ...dark]));
}

const DERIVED = {
  "--accent-soft": ["--accent", "--surface", LOOK_TINT],
  "--pos-soft": ["--pos", "--surface", LOOK_TINT],
  "--warn-soft": ["--warn", "--surface", LOOK_TINT],
  "--danger-soft": ["--danger", "--surface", LOOK_TINT],
  "--info-soft": ["--info", "--surface", LOOK_TINT],
} as const;

/**
 * The help centre's own pairs beside the kit's. Words on a soft tone are `--fg` or `--fg-muted` (notes, the error
 * summary, the customer's bubble, a pressed choice); a tone on its own soft fill is only ever an icon (3:1).
 */
const SOFTS = ["accent", "pos", "warn", "danger", "info"] as const;
const PAIRS: AppAaPair[] = [
  ...SOFTS.flatMap((tone) => [
    { fg: "--fg", on: `--${tone}-soft`, need: 4.5 },
    { fg: "--fg-muted", on: `--${tone}-soft`, need: 4.5 },
    { fg: `--${tone}`, on: `--${tone}-soft`, need: 3 },
  ]),
  { fg: "--accent-2-fg", on: "--accent-2", need: 4.5 },
  { fg: "--accent-fg", on: "--accent", need: 4.5 },
];

const ALL = ["hearth", ...LOOK_IDS] as const;
const holdOf = (look: (typeof ALL)[number]) => (look === "hearth" ? FRONT_DESK_LOOK : LOOKS[look]);

describe("the help centre's built-in looks", () => {
  for (const look of ALL) {
    it(`holds ${look}'s grounds, words and accent as its sheet draws them, in both themes`, () => {
      for (const theme of ["light", "dark"] as const) {
        const tokens = drawn(look, theme);
        for (const [name, value] of Object.entries(holdOf(look).tokens[theme])) expect(tokens[name], `${look} ${theme} ${name}`).toBe(value);
        expect(tokens["--accent"], `${look} ${theme} accent`).toBe(holdOf(look).accent[theme]);
      }
    });

    it(`reads at AA in every pair of ${look}, both themes`, () => {
      const tokens = { light: drawn(look, "light"), dark: drawn(look, "dark") };
      const derived = { light: { ...tokens.light, ...deriveTheme(tokens.light, DERIVED, "light") }, dark: { ...tokens.dark, ...deriveTheme(tokens.dark, DERIVED, "dark") } };
      // Every pair the kit measures, a tone's words on its own soft fill too: the help centre draws only an icon there,
      // but a skin copied from the look (`adminium skin new helpdesk --from <look>`) is held to all of them.
      const kit = aaPairs(derived);
      expect(kit.length).toBeGreaterThan(30);
      const failures = [...kit, ...appAaPairs(tokens, PAIRS, DERIVED)].filter((p) => p.ratio < p.need);
      expect(failures.map((f) => `${f.theme} ${f.fg} on ${f.on}: ${f.ratio.toFixed(2)} < ${String(f.need)}`)).toEqual([]);
    });
  }

  /*
   * The figures the comps measured (P8's design check): each look's lowest text pair on its four grounds, and its
   * lowest control edge. A change that thins one fails here before it nears AA, even while it still passes 4.5 and 3.
   */
  const FLOOR = {
    hearth: { light: { text: 4.55, edge: 3.28 }, dark: { text: 5.55, edge: 4.57 } },
    editorial: { light: { text: 5.2, edge: 3.02 }, dark: { text: 5.29, edge: 4.06 } },
    lantern: { light: { text: 5.37, edge: 3.31 }, dark: { text: 6.39, edge: 4.05 } },
  } as const;
  for (const look of ALL) {
    it(`keeps ${look}'s lowest text pair and control edge at the figures the comps measured`, () => {
      for (const theme of ["light", "dark"] as const) {
        const pairs = aaPairs({ light: drawn(look, "light"), dark: drawn(look, "dark") }).filter((p) => p.theme === theme && (HOLD_GROUNDS as readonly string[]).includes(p.on));
        const lowest = (fgs: readonly string[]) => {
          const measured = pairs.filter((p) => fgs.includes(p.fg)).map((p) => p.ratio);
          expect(measured.length, `${look} ${theme} pairs of ${fgs.join(" ")}`).toBe(fgs.length * HOLD_GROUNDS.length);
          return Math.min(...measured);
        };
        // Rounded as the comps print them: two places.
        expect(Math.round(lowest(HOLD_TEXTS) * 100) / 100, `${look} ${theme} text`).toBeGreaterThanOrEqual(FLOOR[look][theme].text);
        expect(Math.round(lowest(HOLD_EDGES) * 100) / 100, `${look} ${theme} edge`).toBeGreaterThanOrEqual(FLOOR[look][theme].edge);
      }
    });
  }

  it("writes each look's corners and shadow colour in the kit's grammar, so a copy of it takes them", () => {
    for (const look of ALL) {
      for (const theme of ["light", "dark"] as const) {
        const tokens = drawn(look, theme);
        for (const token of [...RADIUS_TOKENS, "--shadow-color"]) {
          if (tokens[token] === undefined) continue;
          expect(tokenValueProblem(token, tokens[token]), `${look} ${theme} ${token}: ${tokens[token]}`).toBeNull();
        }
      }
    }
  });

  it("draws every look's corners and faces, and no literal radius outside the tokens", () => {
    for (const look of LOOK_IDS) {
      const light = block(`:root[data-look="${look}"]`);
      for (const token of ["--radius-card", "--radius-control", "--radius-chip", "--radius-pill", "--font-heading", "--font-text"]) expect(light.has(token), `${look} ${token}`).toBe(true);
    }
    const css = readFileSync(join(__dirname, "help.css"), "utf8");
    expect(css.match(/border-radius:\s*\d+px/g) ?? []).toEqual([]);
  });

  it("knows only its own looks", () => {
    expect([isLook("editorial"), isLook("lantern"), isLook("hearth"), isLook(null), isLook("poster")]).toEqual([true, true, false, false, false]);
    expect([isBuiltInLook("hearth"), isBuiltInLook("rowan")]).toEqual([true, false]);
  });

  it("wears a served look for this load over the owner's choice, and ignores one it doesn't know", () => {
    expect(wornLook("editorial")).toBe("editorial");
    takeServedLook("lantern");
    expect(wornLook("editorial")).toBe("lantern");
    takeServedLook("hearth");
    expect(wornLook("editorial")).toBeNull();
    takeServedLook("poster");
    expect(wornLook("editorial")).toBe("editorial");
    takeServedLook(undefined);
  });
});

describe("the owner's brand", () => {
  const owner = (change: Partial<typeof NO_OWNER_LOOK>) => ({ ...NO_OWNER_LOOK, ...change });

  it("writes nothing when nothing is typed", () => {
    for (const look of [null, ...LOOK_IDS]) expect(brandCss(owner({}), look)).toBeNull();
  });

  it("holds a yellow accent until it reads, on every look's grounds, above the look's own dark block", () => {
    for (const look of [null, ...LOOK_IDS]) {
      const css = brandCss(owner({ accent: "#ffee00" }), look)!;
      // Light grounds move it; on a dark one a yellow already reads.
      expect(css.split("\n")[0], String(look)).not.toContain("#ffee00");
      expect(css).toContain(":root:root:root:root {");
      expect(css).toContain(':root:root:root:root[data-theme="dark"]');
    }
  });

  it("restates the dark theme's own words wherever the light block writes them", () => {
    const css = brandCss(owner({ accent: "#0b5d3b" }), "lantern")!;
    const [light, dark] = css.split("\n");
    expect(light).toMatch(/--accent: #/);
    expect(dark).toMatch(/--accent: #/);
    for (const m of light!.matchAll(/(--accent-fg):/g)) expect(dark).toContain(m[1]);
  });

  it("takes a face only from the look's own list, and the kit's three corners only", () => {
    expect(brandCss(owner({ headingFace: "Figtree" }), "lantern")).toContain('--font-heading: "Figtree"');
    expect(brandCss(owner({ headingFace: "Comic Sans MS" }), "lantern")).toBeNull();
    expect(brandCss(owner({ headingFace: "Fraunces" }), "lantern")).toBeNull();
    expect(brandCss(owner({ shape: "round" }), null)).toContain("--radius-control: 999px");
    expect(brandCss(owner({ shape: "blob" }), null)).toBeNull();
  });
});

describe("the looks' fonts", () => {
  it("are all in public/fonts, each folder with an OFL text", () => {
    const files = [...sheet.matchAll(/url\("\/fonts\/([^"]+)"\)/g)].map((m) => m[1]!);
    expect(files.length).toBeGreaterThan(10);
    for (const file of files) {
      const path = join(root, "public", "fonts", file);
      expect(existsSync(path), file).toBe(true);
      const folder = readdirSync(dirname(path));
      expect(folder.some((f) => /^OFL-.*\.txt$/.test(f)), file).toBe(true);
    }
    expect(sheet.startsWith("/* SPDX-License-Identifier: MIT */")).toBe(true);
  });
});
