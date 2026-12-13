/**
 * C2 a topic's articles and C3 one article: its text (the small Markdown,
 * with Tip and Heads-up callouts), its downloads, "Was this helpful?" and
 * the related articles. A topic or article that isn't there says so.
 */
import { ArrowLeft, ChevronRight, Download, FileText, Lightbulb, SearchX, ThumbsDown, ThumbsUp, TriangleAlert } from "lucide-react";
import { Fragment, useState } from "react";

import { articleRoute, articlesIn, categoryOf, useHelpData } from "../data.tsx";
import { useHelpI18n } from "../i18n.tsx";
import { articleBlocks, readMinutes, snippetOf, type Block, type Inline } from "../markdown.ts";
import type { Article as ArticleRow, ArticleFile } from "../port.ts";
import { emptyDraft, go, useHelp, usePort } from "../store.ts";
import { Go, Tile, useFocusHeading, useLoad } from "../ui.tsx";
import { SearchBox } from "./Home.tsx";

function Words({ parts }: { parts: Inline[] }) {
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

function Blocks({ blocks }: { blocks: Block[] }) {
  const { t } = useHelpI18n();
  return (
    <div className="prose">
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
                  <span className="label">{b.tone === "tip" ? t("tip") : t("headsUp")}</span>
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

function Gone() {
  const { t } = useHelpI18n();
  const heading = useFocusHeading<HTMLHeadingElement>();
  return (
    <div className="page w780">
      <div className="card state">
        <span className="tile s52 plain" aria-hidden="true">
          <SearchX size={24} />
        </span>
        <h1 ref={heading} tabIndex={-1}>
          {t("goneTitle")}
        </h1>
        <p>{t("goneLead")}</p>
      </div>
      <SearchBox />
    </div>
  );
}

export function Category({ slug }: { slug: string }) {
  const { t } = useHelpI18n();
  const data = useHelpData();
  const heading = useFocusHeading<HTMLHeadingElement>();
  const cat = data.categories.find((c) => c.slug === slug);
  if (cat === undefined || !data.settings.kbOn) return <Gone />;
  const arts = articlesIn(data, cat.id);
  return (
    <div className="page w820">
      <Go to={{ view: "home" }} className="backlink">
        <ArrowLeft size={17} aria-hidden="true" className="flip" />
        {t("allTopics")}
      </Go>
      <div className="topic-head">
        <Tile icon={cat.icon} size={52} />
        <div className="words">
          <h1 ref={heading} tabIndex={-1} className="h1">
            {cat.name}
          </h1>
          {cat.blurb === null ? null : <p className="lead">{cat.blurb}</p>}
        </div>
      </div>
      {arts.length === 0 ? (
        <div className="state dashed">
          <span className="tile s52 plain" aria-hidden="true">
            <FileText size={24} />
          </span>
          <h2>{t("emptyCatTitle")}</h2>
          <p>{t("emptyCatLead")}</p>
          <div className="btns">
            <Go to={{ view: "home" }} className="btn">
              {t("search")}
            </Go>
            {data.settings.webFormOn ? (
              <Go to={{ view: "new", topic: null }} className="btn primary">
                {t("stuckBtn")}
              </Go>
            ) : null}
          </div>
        </div>
      ) : (
        <ol className="card list topic">
          {arts.map((a) => (
            <li key={a.id}>
              <Go to={{ view: "article", slug: a.slug, category: cat.slug }} className="row">
                <span className="words">
                  <span className="title">{a.title}</span>
                  <span className="snippet">{a.summary ?? snippetOf(a.body)}</span>
                  <span className="mono">{t("readTime", {}, readMinutes(a.body))}</span>
                </span>
                <span className="chev">
                  <ChevronRight size={18} aria-hidden="true" className="flip" />
                </span>
              </Go>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function Downloads({ article }: { article: ArticleRow }) {
  const { t, bytes } = useHelpI18n();
  const port = usePort();
  const files = useLoad(() => port.articleFiles(article.id), [article.id]);
  const [note, setNote] = useState<string | null>(null);
  if (files.state !== "ok" || files.data.length === 0) return null;
  const open = async (f: ArticleFile) => {
    const url = await port.articleFileUrl(f).catch(() => null);
    if (url === null) {
      setNote(port.kind === "sample" ? t("downloadOnInstall") : t("offTitle"));
      return;
    }
    const a = document.createElement("a");
    a.href = url;
    a.download = f.name;
    a.click();
  };
  return (
    <section className="downloads" aria-labelledby="dl-h">
      <h2 id="dl-h">{t("downloads")}</h2>
      {files.data.map((f) => (
        <div key={f.id} className="card filerow">
          <Tile icon="file" size={36} className="plain" />
          <span className="words">
            <span className="name">{f.name}</span>
            <span className="mono">{[f.type === "application/pdf" ? "PDF" : (f.type ?? ""), f.size === null ? "" : bytes(f.size)].filter((x) => x !== "").join(" · ")}</span>
          </span>
          <button type="button" className="btn" onClick={() => void open(f)}>
            <Download size={17} aria-hidden="true" />
            {t("download")}
            <span className="sr"> {f.name}</span>
          </button>
        </div>
      ))}
      {note === null ? null : (
        <p className="hint" role="status">
          {note}
        </p>
      )}
    </section>
  );
}

function Helpful({ article }: { article: ArticleRow }) {
  const { t } = useHelpI18n();
  const port = usePort();
  const { settings } = useHelpData();
  const [vote, setVote] = useState<"yes" | "no" | null>(null);
  const answer = (helpful: boolean) => {
    setVote(helpful ? "yes" : "no");
    // An answer that doesn't reach the server is still thanked: it changes nothing the reader sees.
    void port.vote(article.id, helpful).catch(() => undefined);
  };
  return (
    <section className="helpful" aria-labelledby="helpful-h">
      {vote === null ? (
        <div className="q">
          <span id="helpful-h">{t("helpfulQ")}</span>
          <div className="btns">
            <button type="button" className="btn" onClick={() => answer(true)}>
              <ThumbsUp size={17} aria-hidden="true" />
              {t("yes")}
            </button>
            <button type="button" className="btn" onClick={() => answer(false)}>
              <ThumbsDown size={17} aria-hidden="true" />
              {t("no")}
            </button>
          </div>
        </div>
      ) : (
        <div className="after" role="status">
          <span id="helpful-h">{vote === "yes" || !settings.webFormOn ? t("helpfulThanks") : t("notHelpfulLead")}</span>
          {vote === "no" && settings.webFormOn ? (
            <button
              type="button"
              className="btn primary"
              onClick={() => {
                useHelp.setState({ draft: { ...emptyDraft(), subject: t("aboutArticle", { title: article.title }).slice(0, 120) } });
                go({ view: "new", topic: null });
              }}
            >
              {t("notHelpfulBtn")}
            </button>
          ) : null}
        </div>
      )}
    </section>
  );
}

export function ArticlePage({ slug }: { slug: string }) {
  const { t, date } = useHelpI18n();
  const data = useHelpData();
  const heading = useFocusHeading<HTMLHeadingElement>();
  const article = data.articles.find((a) => a.slug === slug);
  if (article === undefined || !data.settings.kbOn) return <Gone />;
  const cat = categoryOf(data, article);
  const related = (cat === undefined ? [] : articlesIn(data, cat.id)).filter((a) => a.id !== article.id).slice(0, 3);
  const updated = article.updatedAt ?? article.publishedAt;
  return (
    <article className="article">
      <nav className="crumbs" aria-label={t("breadcrumb")}>
        <Go to={{ view: "home" }}>{t("help")}</Go>
        {cat === undefined ? null : (
          <>
            <span className="sep">
              <ChevronRight size={14} aria-hidden="true" className="flip" />
            </span>
            <Go to={{ view: "category", slug: cat.slug }}>{cat.name}</Go>
          </>
        )}
      </nav>
      <h1 ref={heading} tabIndex={-1}>
        {article.title}
      </h1>
      <div className="stamps">
        {updated === null ? null : <span>{t("updated", { date: date(updated) })}</span>}
        <span>{t("readTime", {}, readMinutes(article.body))}</span>
      </div>
      <Blocks blocks={articleBlocks(article.body)} />
      <Downloads article={article} />
      <Helpful key={article.id} article={article} />
      {related.length === 0 ? null : (
        <section className="related" aria-labelledby="rel-h">
          <h2 id="rel-h">{t("related")}</h2>
          <div className="stack">
            {related.map((r) => (
              <Go key={r.id} to={articleRoute(data, r.id, r.slug)} className="card relrow">
                <span className="ic">
                  <FileText size={18} aria-hidden="true" />
                </span>
                <span className="title">{r.title}</span>
                <span className="mono">{t("readTime", {}, readMinutes(r.body))}</span>
              </Go>
            ))}
          </div>
        </section>
      )}
    </article>
  );
}
