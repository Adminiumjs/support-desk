/**
 * THE HELP CENTRE, AS THE DESK EDITS IT: the articles, the editor
 * (Markdown beside the help centre's own renderer, so a Tip reads as a
 * customer will see it), the categories in their help-centre order, and the
 * searches that found nothing.
 *
 * One column says who reads an article: a draft is nobody's, and its
 * audience is chosen when it is published. Writing is the knowledge role's
 * and the desk admin's; everyone else on the desk reads.
 */
import { ArrowDown, ArrowUp, Bold, GripVertical, Code, FileText, Heading, Lightbulb, Link, List as ListIcon, ListOrdered, Paperclip, Plus, SearchX, TriangleAlert } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from "react";

import { ArticleBlocks } from "../help/article-blocks.tsx";
import { iconOf } from "../help/icons.tsx";
import { articleBlocks } from "../help/markdown.ts";
import { LOCALE_TAGS, LOCALES } from "../i18n/locales.ts";
import { Blocks, Btn, Callout, Failed, Form, List, Mono, Pill, RadioField, Reading, Row, SelectField, SubTabs, Table, TextField, Two } from "./blocks.tsx";
import { useDeskI18n, type DeskI18n } from "./i18n.tsx";
import type { ArticleVisibility, KbArticle, KbArticleInput, KbArticleLine, KbCategory } from "./records-port.ts";
import { getRecords, readMay, setHeading, useRecords } from "./records-store.ts";
import { go, showToast, useDesk } from "./store.ts";
import { readOf, useRead, type Read } from "./use-read.ts";

const toKb = (...path: string[]) => go(path.length === 0 ? { screen: "section", section: "kb" } : { screen: "section", section: "kb", path });

export function KnowledgeSection({ path }: { path: string[] }): ReactNode {
  const { t } = useDeskI18n();
  const [first, second] = path;
  const current = first === "categories" ? "c" : first === "misses" ? "m" : "a";
  useEffect(() => {
    void readMay();
  }, []);
  return (
    <>
      <SubTabs
        label={t("navKb")}
        current={current}
        tabs={[
          { key: "a", label: t("tabArticles"), onClick: () => toKb() },
          { key: "c", label: t("tabCategories"), onClick: () => toKb("categories") },
          { key: "m", label: t("tabMisses"), onClick: () => toKb("misses") },
        ]}
      />
      {first === "categories" ? (
        <Categories />
      ) : first === "misses" ? (
        <Misses />
      ) : first === "new" ? (
        <Editor id={null} startTitle={second ?? ""} />
      ) : first === "articles" && second !== undefined ? (
        <Editor id={second} startTitle="" />
      ) : (
        <Articles />
      )}
    </>
  );
}

function Wait({ read, again }: { read: Read<unknown>; again: () => void }): ReactNode {
  const { t } = useDeskI18n();
  if (read.state === "loading") return <Reading />;
  if (read.state === "missing")
    return (
      <div className="q-empty">
        <h2>{t("kbMissing")}</h2>
        <button type="button" onClick={() => toKb()}>
          {t("tabArticles")}
        </button>
      </div>
    );
  return <Failed refused={read.state === "refused"} onRetry={again} />;
}

const audience = (v: ArticleVisibility, t: DeskI18n["t"]): ReactNode =>
  v === "draft" ? <Pill tone="neutral">{t("publicWhenPublished")}</Pill> : v === "internal" ? <Pill tone="neutral">{t("internal")}</Pill> : <Pill tone="info">{t("public")}</Pill>;

// ── articles ────────────────────────────────────────────────────────────

function Articles(): ReactNode {
  const i18n = useDeskI18n();
  const { t } = i18n;
  const mayKb = useRecords((s) => s.may?.kb === true);
  const { read, again } = useRead(() => Promise.all([getRecords().articles(), getRecords().categories()]), []);
  const counts = useMemo(() => {
    if (read.state !== "ready") return null;
    const arts = read.data[0];
    return { n: arts.length, p: arts.filter((a) => a.visibility === "public").length, d: arts.filter((a) => a.visibility === "draft").length, i: arts.filter((a) => a.visibility === "internal").length };
  }, [read]);
  useEffect(() => {
    setHeading(t("kbTitle"), counts === null ? "" : t("kbSub", { p: i18n.number(counts.p), d: i18n.number(counts.d), i: i18n.number(counts.i) }, counts.n));
  }, [counts, t, i18n]);
  if (read.state !== "ready") return <Wait read={read} again={again} />;
  const [arts, cats] = read.data;
  const catName = (id: string) => cats.find((c) => c.id === id)?.name ?? "";
  return (
    <Blocks>
      {arts.length === 0 ? (
        <Callout tone="neutral" icon={FileText} title={t("kbNone")} actions={mayKb ? [{ label: t("newArticle"), icon: Plus, primary: true, onClick: () => toKb("new") }] : []} />
      ) : (
        <Table
          label={t("tabArticles")}
          actions={mayKb ? [{ label: t("newArticle"), icon: Plus, primary: true, onClick: () => toKb("new") }] : []}
          columns={[{ label: t("aTitle") }, { label: t("aCat"), width: "150px" }, { label: t("d_state"), width: "110px" }, { label: t("aVis"), width: "170px" }, { label: t("aHelpful"), width: "120px" }, { label: t("cUpdated"), width: "120px" }]}
          rows={arts.map((a: KbArticleLine) => ({
            key: a.id,
            onOpen: () => toKb("articles", a.id),
            cells: [
              <Two key="t" text={a.title} strong />,
              <Two key="c" text={catName(a.categoryId)} />,
              <Pill key="s" tone={a.visibility === "draft" ? "warn" : "pos"}>
                {a.visibility === "draft" ? t("draft") : t("published")}
              </Pill>,
              <span key="v">{audience(a.visibility, t)}</span>,
              <Mono key="h">{t("yesNo", { y: i18n.number(a.helpful.yes), n: i18n.number(a.helpful.no) })}</Mono>,
              <Mono key="u">{i18n.day(a.updatedAt)}</Mono>,
            ],
          }))}
        />
      )}
    </Blocks>
  );
}

// ── the editor ──────────────────────────────────────────────────────────

const TOOLS: { key: string; icon: typeof Bold; label: "tHeading" | "tBold" | "tList" | "tNumbered" | "tLink" | "tTip" | "tWarn"; before: string; after?: string; line?: boolean }[] = [
  { key: "h", icon: Heading, label: "tHeading", before: "## ", line: true },
  { key: "b", icon: Bold, label: "tBold", before: "**", after: "**" },
  { key: "l", icon: ListIcon, label: "tList", before: "- ", line: true },
  { key: "o", icon: ListOrdered, label: "tNumbered", before: "1. ", line: true },
  { key: "a", icon: Link, label: "tLink", before: "[", after: "](https://)" },
  { key: "tip", icon: Lightbulb, label: "tTip", before: "> **Tip:** ", line: true },
  { key: "w", icon: TriangleAlert, label: "tWarn", before: "> **Warning:** ", line: true },
];

interface Draft {
  title: string;
  categoryId: string;
  body: string;
  /** Who reads it once published. */
  audience: "public" | "internal";
  language: string;
}

const draftOf = (a: KbArticle | null, cats: KbCategory[], startTitle: string, locale: string): Draft => ({
  title: a?.title ?? startTitle,
  categoryId: a?.categoryId ?? cats[0]?.id ?? "",
  body: a?.body ?? "",
  audience: a?.visibility === "internal" ? "internal" : "public",
  language: a?.language ?? locale,
});
const sameDraft = (x: Draft, y: Draft) => x.title === y.title && x.categoryId === y.categoryId && x.body === y.body && x.audience === y.audience && x.language === y.language;

function Editor({ id, startTitle }: { id: string | null; startTitle: string }): ReactNode {
  const i18n = useDeskI18n();
  const { t } = i18n;
  const may = useRecords((s) => s.may);
  const { read, again, set } = useRead(async () => {
    const [article, cats] = await Promise.all([id === null ? Promise.resolve(null) : getRecords().article(id), getRecords().categories()]);
    return { article, cats };
  }, [id]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const area = useRef<HTMLTextAreaElement>(null);
  const loaded = read.state === "ready" ? read.data : null;
  const saved = useMemo(() => (loaded === null ? null : draftOf(loaded.article, loaded.cats, startTitle, i18n.locale)), [loaded, startTitle, i18n.locale]);
  useEffect(() => {
    if (saved !== null) setDraft(saved);
  }, [saved]);
  const unsaved = draft !== null && saved !== null && (!sameDraft(draft, saved) || (id === null && draft.body !== ""));
  useEffect(() => {
    if (!unsaved) return;
    const hold = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", hold);
    return () => window.removeEventListener("beforeunload", hold);
  }, [unsaved]);
  const article = loaded?.article ?? null;
  useEffect(() => {
    if (article !== null) setHeading(article.title, t("edSub", { d: i18n.day(article.updatedAt) }));
    else setHeading(id === null ? t("newArticle") : t("kbTitle"), id === null ? t("edNewSub") : "");
  }, [article, id, t, i18n]);
  if (loaded === null || draft === null || may === null) return <Wait read={read} again={again} />;
  const writes = may.kb;

  const tool = (k: (typeof TOOLS)[number]): void => {
    const el = area.current;
    const start = el?.selectionStart ?? draft.body.length;
    const end = el?.selectionEnd ?? draft.body.length;
    const before = draft.body.slice(0, start);
    const picked = draft.body.slice(start, end);
    const lead = k.line === true && before !== "" && !before.endsWith("\n") ? "\n\n" : "";
    const body = `${before}${lead}${k.before}${picked}${k.after ?? ""}${draft.body.slice(end)}`;
    setDraft({ ...draft, body });
    useDesk.setState({ said: t(k.label) });
    requestAnimationFrame(() => {
      const at = start + lead.length + k.before.length + picked.length;
      el?.focus();
      el?.setSelectionRange(at, at);
    });
  };

  const save = (visibility: ArticleVisibility): void => {
    if (draft.title.trim() === "") {
      setError(t("errTitle"));
      return;
    }
    setError("");
    setSaving(true);
    const input: KbArticleInput = { title: draft.title, categoryId: draft.categoryId, body: draft.body, visibility, language: draft.language };
    getRecords()
      .saveArticle(id, input)
      .then(
        (a) => {
          set({ article: a, cats: loaded.cats });
          showToast(visibility === "draft" ? t("draftSaved") : t("artPublished"));
          if (id === null) toKb("articles", a.id);
        },
        (e: unknown) => showToast(readOf(e).state === "refused" ? t("kbRefused") : t("saveLost")),
      )
      .finally(() => setSaving(false));
  };
  const published = article !== null && article.visibility !== "draft";
  const blocks = articleBlocks(draft.body);

  return (
    <Blocks>
      {!writes && <Callout tone="neutral" icon={FileText} title={t("kbReadOnly")} />}
      <section className="bk-editor bk-full" aria-label={t("edEditor")}>
        {writes && (
          <div className="bk-tools" role="toolbar" aria-label={t("edTools")}>
            {TOOLS.map((k) => (
              <button key={k.key} type="button" aria-label={t(k.label)} title={t(k.label)} onClick={() => tool(k)}>
                <k.icon size={16} aria-hidden />
              </button>
            ))}
            {unsaved && <span className="bk-unsaved">{t("unsaved")}</span>}
          </div>
        )}
        <div className="bk-split">
          {writes && (
            <label className="bk-md">
              <span className="bk-pane-l">{t("markdown")}</span>
              <textarea ref={area} value={draft.body} dir="auto" rows={18} onChange={(e) => setDraft({ ...draft, body: e.target.value })} />
            </label>
          )}
          <div className="bk-pv">
            <span className="bk-pane-l" style={{ padding: 0 }}>
              {t("preview")}
            </span>
            <h2 className="bk-pv-title" dir="auto">
              {draft.title}
            </h2>
            {blocks.length === 0 ? <p className="bk-hint">{t("edEmpty")}</p> : <ArticleBlocks blocks={blocks} labels={{ tip: t("tTip"), warning: t("tWarn") }} className="bk-prose" />}
            <span className="bk-raw">
              <Code size={13} aria-hidden />
              {t("rawNote")}
            </span>
          </div>
        </div>
      </section>
      {writes && (
        <Form
          title={t("edSettings")}
          actions={
            published
              ? [
                  { label: t("unpublish"), disabled: saving, onClick: () => save("draft") },
                  { label: t("save"), primary: true, disabled: saving || !unsaved, onClick: () => save(draft.audience) },
                ]
              : [
                  { label: t("saveDraft"), disabled: saving, onClick: () => save("draft") },
                  { label: t("publish"), primary: true, disabled: saving, onClick: () => save(draft.audience) },
                ]
          }
        >
          <TextField label={t("aTitle")} value={draft.title} error={error} onChange={(title) => setDraft({ ...draft, title })} />
          <SelectField label={t("aCat")} value={draft.categoryId} onChange={(categoryId) => setDraft({ ...draft, categoryId })} options={loaded.cats.map((c) => ({ value: c.id, label: c.name }))} />
          <SelectField label={t("aLang")} value={draft.language} onChange={(language) => setDraft({ ...draft, language })} options={LOCALE_TAGS.map((tag) => ({ value: tag, label: LOCALES[tag].native }))} />
          <RadioField
            label={published ? t("aVis") : t("aVisOnPublish")}
            value={draft.audience}
            onChange={(v) => setDraft({ ...draft, audience: v === "internal" ? "internal" : "public" })}
            options={[
              { value: "public", label: t("public"), sub: t("publicHint") },
              { value: "internal", label: t("internal"), sub: t("internalHint") },
            ]}
          />
        </Form>
      )}
      {article !== null && article.files.length > 0 && (
        <List title={t("attachments")}>
          {article.files.map((f) => (
            <Row key={f.id} icon={Paperclip} title={f.name} meta={t("kib", { n: i18n.number(Math.max(1, Math.round(f.size / 1024))) })} />
          ))}
        </List>
      )}
    </Blocks>
  );
}

// ── categories ──────────────────────────────────────────────────────────

const moveIn = <T,>(list: T[], from: number, to: number): T[] => {
  const out = list.slice();
  const [x] = out.splice(from, 1);
  out.splice(to, 0, x!);
  return out;
};

function Categories(): ReactNode {
  const i18n = useDeskI18n();
  const { t } = i18n;
  const mayKb = useRecords((s) => s.may?.kb === true);
  const { read, again, set } = useRead(() => Promise.all([getRecords().categories(), getRecords().articles()]), []);
  const dragFrom = useRef<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  useEffect(() => {
    setHeading(t("catTitle"), t("catSub"));
  }, [t]);
  if (read.state !== "ready") return <Wait read={read} again={again} />;
  const [cats, arts] = read.data;

  const move = (from: number, to: number): void => {
    if (to < 0 || to >= cats.length || from === to) return;
    const order = moveIn(cats, from, to);
    set([order.map((c, i) => ({ ...c, position: i + 1 })), arts]);
    useDesk.setState({ said: t("moved", { name: cats[from]!.name, n: i18n.number(to + 1) }) });
    getRecords()
      .reorderCategories(order.map((c) => c.id))
      .catch(() => {
        showToast(t("orderLost"));
        again();
      });
  };
  const drag = (i: number) =>
    mayKb
      ? {
          draggable: true as const,
          onDragStart: (e: DragEvent) => {
            dragFrom.current = i;
            e.dataTransfer.effectAllowed = "move";
            e.dataTransfer.setData("text/plain", String(i));
          },
          onDragOver: (e: DragEvent) => {
            e.preventDefault();
            setOver(i);
          },
          onDrop: (e: DragEvent) => {
            e.preventDefault();
            setOver(null);
            const from = dragFrom.current ?? Number(e.dataTransfer.getData("text/plain"));
            dragFrom.current = null;
            if (Number.isInteger(from)) move(from, i);
          },
        }
      : undefined;

  return (
    <Blocks>
      <List hint={mayKb ? t("dragHint") : undefined} ordered>
        {cats.map((c, i) => {
          const Icon = iconOf(c.icon);
          return (
            <li key={c.id} className="bk-row" data-over={over === i ? "true" : undefined} onDragLeave={() => setOver(null)} {...drag(i)}>
              {mayKb && (
                <span className="bk-grip" aria-hidden>
                  <GripVertical size={16} />
                </span>
              )}
              <span className="bk-row-icon" aria-hidden>
                <Icon size={16} />
              </span>
              <div className="bk-row-body">
                <div className="bk-row-line">
                  <strong dir="auto">{c.name}</strong>
                  <span className="bk-row-meta">{t("nArticles", {}, arts.filter((a) => a.categoryId === c.id).length)}</span>
                </div>
                {c.blurb !== null && (
                  <span className="bk-row-sub" dir="auto">
                    {c.blurb}
                  </span>
                )}
                {mayKb && (
                  <div className="bk-actions">
                    <Btn small a={{ label: t("moveUp"), name: t("moveUpOf", { name: c.name }), icon: ArrowUp, disabled: i === 0, onClick: () => move(i, i - 1) }} />
                    <Btn small a={{ label: t("moveDown"), name: t("moveDownOf", { name: c.name }), icon: ArrowDown, disabled: i === cats.length - 1, onClick: () => move(i, i + 1) }} />
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </List>
    </Blocks>
  );
}

// ── searches with no result ─────────────────────────────────────────────

function Misses(): ReactNode {
  const i18n = useDeskI18n();
  const { t } = i18n;
  const mayKb = useRecords((s) => s.may?.kb === true);
  const { read, again } = useRead(() => getRecords().misses(), []);
  useEffect(() => {
    setHeading(t("missTitle"), t("missSub"));
  }, [t]);
  if (read.state !== "ready") return <Wait read={read} again={again} />;
  if (read.data.length === 0)
    return (
      <Blocks>
        <Callout tone="neutral" icon={SearchX} title={t("missNone")} />
      </Blocks>
    );
  return (
    <Blocks>
      <Table
        label={t("missTitle")}
        columns={[{ label: t("mQuery") }, { label: t("mCount"), width: "90px" }, { label: t("mLast"), width: "150px" }, { label: t("mLang"), width: "110px" }, ...(mayKb ? [{ label: "", width: "190px", end: true }] : [])]}
        rows={read.data.map((m) => ({
          key: m.id,
          cells: [
            <Two key="q" text={m.query} strong />,
            <Mono key="c">{i18n.number(m.count)}</Mono>,
            <Mono key="l">{i18n.stamp(m.lastAt)}</Mono>,
            <Mono key="g">{m.language ?? ""}</Mono>,
            ...(mayKb ? [<Btn key="w" small a={{ label: t("writeArticle"), name: t("writeArticleFor", { q: m.query }), onClick: () => toKb("new", m.query) }} />] : []),
          ],
        }))}
      />
    </Blocks>
  );
}
