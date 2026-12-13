/**
 * AN ARTICLE'S TEXT AS BLOCKS.
 *
 * Articles are written in the same small Markdown as the legal texts, read by
 * the legal kit's one reader (`parse`), so a help page and a legal page never
 * draw a text two ways. On top of it an article may hold a callout: a quoted
 * paragraph that starts with `**Tip:**` or `**Warning:**` (shown as "Heads
 * up"). Nothing is ever read as HTML: every block is text nodes.
 */
import { inline, parse, type Block as KitBlock, type Inline } from "@adminiumjs/legal-kit";

export type { Inline };

export type Block = KitBlock | { kind: "callout"; tone: "tip" | "warning"; text: Inline[] };

const CALLOUT = /^\*\*(tip|warning|note|heads up)\s*:?\*\*\s*:?\s*/i;

/** An article's Markdown as blocks, its callouts taken out. */
export function articleBlocks(source: string | null | undefined): Block[] {
  const lines = (source ?? "").replace(/\r\n?/g, "\n").split("\n");
  const out: Block[] = [];
  let plain: string[] = [];
  let quote: string[] | null = null;
  const flushPlain = () => {
    if (plain.length > 0) out.push(...parse(plain.join("\n")));
    plain = [];
  };
  const flushQuote = () => {
    if (quote === null) return;
    const text = quote.join(" ").trim();
    const m = CALLOUT.exec(text);
    const tone = m !== null && m[1]?.toLowerCase() === "tip" ? "tip" : "warning";
    // A quote with no callout word is a plain paragraph: the reader keeps its words, never a bare ">".
    if (m === null) out.push({ kind: "para", text: inline(text) });
    else out.push({ kind: "callout", tone, text: inline(text.slice(m[0].length)) });
    quote = null;
  };
  for (const line of lines) {
    const q = /^\s*>\s?(.*)$/.exec(line);
    if (q !== null) {
      flushPlain();
      (quote ??= []).push(q[1] ?? "");
      continue;
    }
    flushQuote();
    plain.push(line);
  }
  flushQuote();
  flushPlain();
  return out;
}

/** The words a reader reads, for the read time. */
export function wordCount(source: string | null | undefined): number {
  // A link's address is not read: only its words count.
  return (source ?? "").replace(/\]\([^)]*\)/g, "]").replace(/[#>*_[\]()`-]/g, " ").split(/\s+/).filter((w) => w !== "").length;
}

/** Minutes to read, at about 200 words a minute, never under one. */
export const readMinutes = (source: string | null | undefined): number => Math.max(1, Math.round(wordCount(source) / 200));

/** The article's first words, for a list's snippet when it has no summary. */
export function snippetOf(source: string | null | undefined, max = 140): string {
  const first = articleBlocks(source).find((b) => b.kind === "para");
  const text = first === undefined || first.kind !== "para" ? "" : first.text.map((i) => i.text).join("");
  return text.length <= max ? text : `${text.slice(0, max).replace(/\s+\S*$/, "")}…`;
}
