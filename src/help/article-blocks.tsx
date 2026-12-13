/**
 * The help centre's article renderer, one for every place an article shows:
 * the help centre itself, and the desk's editor preview, so a Tip or a
 * Warning there reads as customers will see it. Markdown with raw HTML off
 * (`markdown.ts`): a pasted tag stays text.
 */
import { Lightbulb, TriangleAlert } from "lucide-react";
import { Fragment, type ReactNode } from "react";

import type { Block, Inline } from "./markdown.ts";

function Words({ parts }: { parts: Inline[] }): ReactNode {
  return (
    <>
      {parts.map((p, i) =>
        p.kind === "link" ? (
          <a key={i} href={p.href} rel="noopener noreferrer" target={p.href.startsWith("http") ? "_blank" : undefined}>
            {p.text}
          </a>
        ) : (
          <Fragment key={i}>{p.text.replace(/\*\*([^*]+)\*\*/g, "$1")}</Fragment>
        ),
      )}
    </>
  );
}

/** The callouts' labels come from the page's own words. */
export function ArticleBlocks({ blocks, labels, className = "prose" }: { blocks: Block[]; labels: { tip: string; warning: string }; className?: string }): ReactNode {
  return (
    <div className={className}>
      {blocks.map((b, i) => {
        switch (b.kind) {
          case "heading":
            return b.level <= 2 ? <h2 key={i}>{b.text}</h2> : <h3 key={i}>{b.text}</h3>;
          case "para":
            return (
              <p key={i}>
                <Words parts={b.text} />
              </p>
            );
          case "list":
            return b.ordered ? (
              <ol key={i}>
                {b.items.map((it, n) => (
                  <li key={n}>
                    <span className="num" aria-hidden="true">
                      {n + 1}
                    </span>
                    <span className="txt">
                      <Words parts={it} />
                    </span>
                  </li>
                ))}
              </ol>
            ) : (
              <ul key={i}>
                {b.items.map((it, n) => (
                  <li key={n}>
                    <Words parts={it} />
                  </li>
                ))}
              </ul>
            );
          case "callout":
            return (
              <div key={i} role="note" className={`callout ${b.tone}`}>
                <span>{b.tone === "tip" ? <Lightbulb size={19} aria-hidden="true" /> : <TriangleAlert size={19} aria-hidden="true" />}</span>
                <div>
                  <span className="label">{b.tone === "tip" ? labels.tip : labels.warning}</span>
                  <span className="txt">
                    <Words parts={b.text} />
                  </span>
                </div>
              </div>
            );
        }
      })}
    </div>
  );
}
