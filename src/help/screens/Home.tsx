/**
 * C1 Help home and the search: the hero search with its suggestions, the
 * topic tiles, the popular articles and the "Still stuck?" panel; and the
 * results page a search opens (with its "no results" state).
 */
import { ArrowRight, ChevronRight, FileText, PenLine, Search, X } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";

import { articleRoute, articlesIn, categoryOf, useHelpData, type HelpData } from "../data.tsx";
import { useHelpI18n } from "../i18n.tsx";
import { readMinutes, snippetOf } from "../markdown.ts";
import type { ArticleLine } from "../port.ts";
import { emptyDraft, go, hrefOf, useHelp, usePort } from "../store.ts";
import { Go, Tile, useFocusHeading, useLoad } from "../ui.tsx";

/** The search box with its suggestions: a combobox whose options are articles, and one to see every result. */
export function SearchBox({ initial = "", autoFocusIt = false }: { initial?: string; autoFocusIt?: boolean }) {
  const { t, locale } = useHelpI18n();
  const port = usePort();
  const data = useHelpData();
  const [q, setQ] = useState(initial);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [hits, setHits] = useState<ArticleLine[] | null>(null);
  const id = useId();
  const input = useRef<HTMLInputElement | null>(null);
  const trimmed = q.trim();
  useEffect(() => {
    if (autoFocusIt) input.current?.focus();
  }, [autoFocusIt]);
  useEffect(() => {
    setActive(-1);
    if (trimmed.length < 2) {
      setHits(null);
      return;
    }
    let live = true;
    const timer = setTimeout(() => {
      port.search(trimmed, locale).then(
        (found) => live && setHits(found.slice(0, 5)),
        () => live && setHits([]),
      );
    }, 180);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [trimmed, locale, port]);
  const options = hits === null ? [] : [...hits.map((h) => ({ kind: "article" as const, hit: h })), { kind: "all" as const }];
  const choose = (i: number) => {
    const o = options[i];
    if (o === undefined || o.kind === "all") go({ view: "results", q: trimmed });
    else go(articleRoute(data, o.hit.id, o.hit.slug));
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" && options.length > 0) {
      e.preventDefault();
      setOpen(true);
      setActive((a) => (a + 1) % options.length);
    } else if (e.key === "ArrowUp" && options.length > 0) {
      e.preventDefault();
      setActive((a) => (a <= 0 ? options.length - 1 : a - 1));
    } else if (e.key === "Escape") {
      if (open) setOpen(false);
      else setQ("");
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (active >= 0) choose(active);
      else if (trimmed !== "") go({ view: "results", q: trimmed });
    }
  };
  const showList = open && trimmed !== "";
  return (
    <div className="searchbox" role="search">
      <label htmlFor={`${id}-q`} className="sr">
        {t("searchLabel")}
      </label>
      <span className="glass">
        <Search size={20} aria-hidden="true" />
      </span>
      <input
        ref={input}
        id={`${id}-q`}
        type="search"
        role="combobox"
        aria-expanded={showList}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={active >= 0 ? `${id}-o${String(active)}` : undefined}
        autoComplete="off"
        enterKeyHint="search"
        placeholder={t("searchPlaceholder")}
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={onKey}
      />
      {q === "" ? null : (
        <button type="button" className="iconbtn clear" aria-label={t("clearSearch")} onClick={() => (setQ(""), input.current?.focus())}>
          <X size={18} aria-hidden="true" />
        </button>
      )}
      {showList ? (
        <div className="card suggest">
          <div className="suggest-h" aria-hidden="true">
            {t("suggestions")}
          </div>
          <div id={`${id}-list`} role="listbox" aria-label={t("suggestions")}>
            {trimmed.length < 2 ? (
              <div className="note" role="presentation">
                {t("keepTyping")}
              </div>
            ) : hits === null ? null : (
              <>
                {hits.length === 0 ? (
                  <div className="note" role="presentation">
                    {t("noSuggestions")}
                  </div>
                ) : null}
                {options.map((o, i) =>
                  o.kind === "article" ? (
                    <a
                      key={o.hit.id}
                      id={`${id}-o${String(i)}`}
                      role="option"
                      aria-selected={i === active}
                      href="#"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={(e) => (e.preventDefault(), choose(i))}
                    >
                      <FileText size={17} aria-hidden="true" className="subtle" />
                      <span>{o.hit.title}</span>
                    </a>
                  ) : (
                    <a
                      key="all"
                      id={`${id}-o${String(i)}`}
                      role="option"
                      aria-selected={i === active}
                      className="all"
                      href="#"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={(e) => (e.preventDefault(), choose(i))}
                    >
                      <ArrowRight size={17} aria-hidden="true" className="flip" />
                      <span>{t("seeAllResults", { q: trimmed })}</span>
                    </a>
                  ),
                )}
              </>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function ArticleRow({ data, line }: { data: HelpData; line: ArticleLine }) {
  const { t } = useHelpI18n();
  const article = data.articles.find((a) => a.id === line.id);
  const cat = categoryOf(data, article);
  return (
    <Go to={articleRoute(data, line.id, line.slug)} className="row">
      <Tile icon={cat?.icon} size={36} />
      <span className="words">
        <span className="title">{line.title}</span>
        <span className="meta">
          {cat === undefined ? null : <span>{cat.name}</span>}
          {article === undefined ? null : <span className="mono">{t("readTime", {}, readMinutes(article.body))}</span>}
        </span>
      </span>
      <span className="chev">
        <ChevronRight size={18} aria-hidden="true" className="flip" />
      </span>
    </Go>
  );
}

export function StuckPanel({ subject }: { subject?: string }) {
  const { t } = useHelpI18n();
  const { settings } = useHelpData();
  if (!settings.webFormOn) return null;
  return (
    <section className="stuck-wrap" aria-labelledby="stuck-h">
      <div className="stuck">
        <div className="words">
          <h2 id="stuck-h">{t("stuckTitle")}</h2>
          <p>{t("stuckLead", { name: settings.name })}</p>
        </div>
        <a
          href={hrefOf({ view: "new", topic: null })}
          className="btn primary big"
          onClick={(e) => {
            e.preventDefault();
            if (subject !== undefined) useHelp.setState({ draft: { ...emptyDraft(), subject } });
            go({ view: "new", topic: null });
          }}
        >
          <PenLine size={18} aria-hidden="true" />
          {t("stuckBtn")}
        </a>
      </div>
    </section>
  );
}

export function Home() {
  const { t, locale } = useHelpI18n();
  const port = usePort();
  const data = useHelpData();
  const heading = useFocusHeading<HTMLHeadingElement>();
  const popular = useLoad(() => (data.settings.kbOn ? port.popular(locale) : Promise.resolve([])), [locale]);
  const top = popular.state === "ok" ? popular.data.slice(0, 6) : [];
  return (
    <>
      <section className="hero">
        <div className="hero-in">
          <h1 ref={heading} tabIndex={-1}>
            {t("heroTitle")}
          </h1>
          <p>{t("heroLead")}</p>
          {data.settings.kbOn ? <SearchBox /> : null}
        </div>
      </section>
      {data.settings.kbOn && data.categories.length > 0 ? (
        <section className="wrap" aria-labelledby="topics-h">
          <h2 className="h2" id="topics-h">
            {t("browseTopics")}
          </h2>
          <div className="topics">
            {data.categories.map((c) => {
              const n = articlesIn(data, c.id).length;
              return (
                <Go key={c.id} to={{ view: "category", slug: c.slug }} className="card topic-card">
                  <Tile icon={c.icon} size={40} />
                  <span className="words">
                    <span className="name">{c.name}</span>
                    {c.blurb === null ? null : <span className="blurb">{c.blurb}</span>}
                  </span>
                  <span className="count mono">
                    <FileText size={14} aria-hidden="true" />
                    {t("articlesCount", {}, n)}
                  </span>
                </Go>
              );
            })}
          </div>
        </section>
      ) : null}
      {top.length > 0 ? (
        <section className="wrap" aria-labelledby="popular-h">
          <h2 className="h2" id="popular-h">
            {t("popular")}
          </h2>
          <div className="card list">
            {top.map((p) => (
              <ArticleRow key={p.id} data={data} line={p} />
            ))}
          </div>
        </section>
      ) : null}
      <StuckPanel />
    </>
  );
}

export function Results({ q }: { q: string }) {
  const { t, locale } = useHelpI18n();
  const port = usePort();
  const data = useHelpData();
  const heading = useFocusHeading<HTMLHeadingElement>();
  const found = useLoad(() => port.search(q, locale), [q, locale]);
  const closest = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter((w) => w.length >= 3);
    const hit = data.categories.filter((c) =>
      words.some((w) => `${c.name} ${c.blurb ?? ""} ${articlesIn(data, c.id).map((a) => a.title).join(" ")}`.toLowerCase().includes(w)),
    );
    return hit.length > 0 ? hit : data.categories;
  }, [q, data]);
  return (
    <div className="page w820">
      <SearchBox initial={q} />
      {found.state === "loading" ? (
        <p className="sr" role="status">
          {t("loading")}
        </p>
      ) : found.state === "error" ? (
        <p className="err" role="alert">
          {t("offTitle")}
        </p>
      ) : found.data.length > 0 ? (
        <>
          <div className="form-head">
            <h1 ref={heading} tabIndex={-1} className="h1">
              {t("resultsTitle", { q })}
            </h1>
            <span className="mono" role="status">
              {t("resultsCount", {}, found.data.length)}
            </span>
          </div>
          <ol className="card list topic">
            {found.data.map((r) => {
              const article = data.articles.find((a) => a.id === r.id);
              const cat = categoryOf(data, article);
              return (
                <li key={r.id}>
                  <Go to={articleRoute(data, r.id, r.slug)} className="row">
                    <span className="words">
                      <span className="title">{r.title}</span>
                      <span className="snippet">{r.summary ?? snippetOf(article?.body)}</span>
                      <span className="mono">
                        {cat === undefined ? "" : `${cat.name} · `}
                        {article === undefined ? null : t("readTime", {}, readMinutes(article.body))}
                      </span>
                    </span>
                    <span className="chev">
                      <ChevronRight size={18} aria-hidden="true" className="flip" />
                    </span>
                  </Go>
                </li>
              );
            })}
          </ol>
        </>
      ) : (
        <>
          <div className="form-head">
            <h1 ref={heading} tabIndex={-1} className="h1">
              {t("noResultsTitle", { q })}
            </h1>
            <p className="lead">{t("noResultsLead")}</p>
          </div>
          <section aria-labelledby="closest-h" className="form-head">
            <h2 className="h2" id="closest-h">
              {t("closestTopics")}
            </h2>
            <div className="chips">
              {closest.map((c) => (
                <Go key={c.id} to={{ view: "category", slug: c.slug }} className="chip">
                  {c.name}
                </Go>
              ))}
            </div>
          </section>
          {data.settings.webFormOn ? (
            <div className="note plain">
              <span>
                <PenLine size={18} aria-hidden="true" />
              </span>
              <div className="words">
                <strong>{t("askInstead")}</strong>
                <span>{t("askInsteadLead")}</span>
                <div className="act">
                  <button
                    type="button"
                    className="btn primary"
                    onClick={() => {
                      useHelp.setState({ draft: { ...emptyDraft(), subject: q.slice(0, 120) } });
                      go({ view: "new", topic: null });
                    }}
                  >
                    {t("stuckBtn")}
                  </button>
                </div>
              </div>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
