/**
 * The people's tiles: a colour each, from one palette of seven (the comps'),
 * drawn by CSS from `data-tint` (`desk.css`), so a screen never writes a
 * colour of its own. A person keeps their place in the desk's agent list.
 */
export const TINTS = 7;

/** The tint of the person at `index` in the desk's agent list. */
export const tintOf = (index: number): number => ((index % TINTS) + TINTS) % TINTS;

/** "Maya Castellanos" → "MC"; one word → its first two letters. */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter((w) => w !== "");
  if (words.length === 0) return "?";
  if (words.length === 1) return [...words[0]!].slice(0, 2).join("").toUpperCase();
  return `${[...words[0]!][0] ?? ""}${[...words[words.length - 1]!][0] ?? ""}`.toUpperCase();
}
