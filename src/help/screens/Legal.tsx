/**
 * The help centre's legal pages and band (product research, not legal advice).
 *
 *   - Legal notice and Privacy: the owner's own texts as Adminium keeps them, drawn through legal-kit's small
 *     Markdown as text, never markup; the version line from the published version; the legal notice adds the
 *     business as Adminium serves it.
 *   - The accessibility statement: the app's own page, written on the desk. Empty, it is not linked; opened anyway
 *     it says "not found" to a customer, and "hidden until you write it" in Preview.
 *   - The band: after the footer, outside every slot, linking only the written pages.
 *
 * These pages are rules screens: a skin package draws only the announcement, header and footer round them.
 */
import { parse, type Block, type Inline } from "@adminiumjs/legal-kit";
import { ArrowLeft, Eye, Languages, Scale } from "lucide-react";
import { Fragment, type ReactNode } from "react";

import { useHelpData } from "../data.tsx";
import { useHelpI18n } from "../i18n.tsx";
import { bandPages, KIND_OF, otherLanguage, serverPageName, written, type LegalPage as Page } from "../legal.ts";
import type { LegalIdentity } from "../port.ts";
import { useHelp, usePort } from "../store.ts";
import { Go, useFocusHeading } from "../ui.tsx";
import { NotFound } from "./Misc.tsx";

/** A page's name in the reader's language: Studio's words for the server's texts, the app's for its own. */
export function usePageName(): (page: Page, place?: "band" | "title") => string {
  const { t, locale } = useHelpI18n();
  return (page, place = "title") => (page === "accessibility" ? t(place === "band" ? "bandA11y" : "a11yTitle") : serverPageName(page, locale));
}

/** A line's words, its links as real links (a web address in a new tab). */
function Words({ parts }: { parts: readonly Inline[] }) {
  return (
    <>
      {parts.map((part, i) =>
        part.kind === "link" ? (
          <a key={i} href={part.href} {...(/^https?:/.test(part.href) ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
            {part.text}
          </a>
        ) : (
          <Fragment key={i}>{part.text}</Fragment>
        ),
      )}
    </>
  );
}

/** The small Markdown as text: the text's own headings sit one level under the page's title. */
export function LegalBlocks({ blocks }: { blocks: readonly Block[] }) {
  return (
    <>
      {blocks.map((block, i) => {
        switch (block.kind) {
          case "heading": {
            const H = `h${String(Math.min(4, 1 + Math.max(1, block.level - 1)))}` as "h2" | "h3" | "h4";
            return <H key={i}>{block.text}</H>;
          }
          case "para":
            return (
              <p key={i}>
                <Words parts={block.text} />
              </p>
            );
          case "list": {
            const L = block.ordered ? "ol" : "ul";
            return (
              <L key={i}>
                {block.items.map((item, j) => (
                  <li key={j}>
                    <Words parts={item} />
                  </li>
                ))}
              </L>
            );
          }
        }
      })}
    </>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="legal-row">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/** The business the texts name, after the legal notice, as Adminium serves it. */
function Business({ identity }: { identity: LegalIdentity | null }) {
  const { t } = useHelpI18n();
  if (identity === null) return null;
  const lines = [identity.name, identity.address].filter((x): x is string => typeof x === "string" && x.trim() !== "");
  const rows: [string, ReactNode][] = [];
  if (identity.representative) rows.push([t("bizRepresentative"), identity.representative]);
  if (identity.email)
    rows.push([
      t("bizEmail"),
      <a key="e" href={`mailto:${identity.email}`}>
        {identity.email}
      </a>,
    ]);
  if (identity.phone)
    rows.push([
      t("bizPhone"),
      <a key="p" href={`tel:${identity.phone.replace(/[^\d+]/g, "")}`}>
        <bdi>{identity.phone}</bdi>
      </a>,
    ]);
  if (identity.vatId) rows.push([t("bizVat"), identity.vatId]);
  if (identity.register) rows.push([t("bizRegister"), identity.register]);
  if (lines.length === 0 && rows.length === 0) return null;
  return (
    <section className="card legal-doc" aria-labelledby="lg-business" data-legal="business">
      <h2 id="lg-business">{t("business")}</h2>
      {lines.map((line, i) => (
        <p key={i}>{line}</p>
      ))}
      {rows.length === 0 ? null : (
        <dl>
          {rows.map(([label, value]) => (
            <Row key={label} label={label}>
              {value}
            </Row>
          ))}
        </dl>
      )}
    </section>
  );
}

export function LegalPage({ page }: { page: Page }) {
  const { t, longDate, locale, dir } = useHelpI18n();
  const data = useHelpData();
  const preview = usePort().kind === "sample";
  const name = usePageName();
  const heading = useFocusHeading<HTMLHeadingElement>();
  const has = written(page, data.legal, data.settings);
  const back = (
    <Go to={{ view: "home" }} className="backlink">
      <ArrowLeft size={16} aria-hidden="true" className="flip" />
      {t("helpHome")}
    </Go>
  );

  if (!has) {
    // A customer never meets an empty page; the owner, in Preview, learns why it is hidden.
    if (page !== "accessibility" || !preview) return <NotFound />;
    return (
      <div className="page w780 legal">
        <h1 ref={heading} tabIndex={-1} className="h1">
          {name(page)}
        </h1>
        <div className="state dashed">
          <span className="tile s46 plain" aria-hidden="true">
            <Eye size={22} />
          </span>
          <h2>{t("a11yEmptyTitle")}</h2>
          <p>{t("a11yEmptyLead")}</p>
        </div>
      </div>
    );
  }

  const body = page === "accessibility" ? (data.settings.accessibility?.body ?? "") : (data.legal.texts[KIND_OF[page]] ?? "");
  const version = page === "accessibility" || data.legal.version === null ? null : { n: String(data.legal.version), date: longDate(data.legal.publishedAt) };
  const updated = page === "accessibility" ? (data.settings.accessibility?.updatedAt ?? null) : null;
  // The language the owner wrote the text in (Studio's "Written in"): the text is marked up as it, and a reader in
  // another language is told, before the text, that it shows as the business wrote it.
  const textLanguage = page === "accessibility" ? undefined : data.legal.languages[KIND_OF[page]];
  const other = otherLanguage(textLanguage, locale);
  return (
    <div className="page w780 legal">
      {back}
      <div className="legal-head">
        <h1 ref={heading} tabIndex={-1} className="h1">
          {name(page)}
        </h1>
        {version === null ? null : (
          <p className="legal-meta" data-legal="version">
            <Scale size={14} aria-hidden="true" />
            <span>{t("versionLabel")}</span>
            {/* The number and the date each in their own isolate: an Arabic month keeps its year after it. */}
            <span className="mono">
              <bdi dir="ltr">{version.n}</bdi> · <bdi>{version.date}</bdi>
            </span>
          </p>
        )}
        {updated === null ? null : <p className="legal-meta">{t("a11yUpdated", { date: longDate(updated) })}</p>}
      </div>
      {other === null ? null : (
        <p className="legal-lang-note" data-legal="language-note">
          <Languages size={16} aria-hidden="true" />
          <span>{t("textLanguage", { language: other.theirs })}</span>
        </p>
      )}
      <article className="card legal-doc" dir="auto" {...(textLanguage === undefined ? {} : { lang: textLanguage })} data-legal={page === "accessibility" ? "accessibility" : KIND_OF[page]}>
        {other === null ? null : (
          // The chip is the reader's words: their language and direction, inside the text's.
          <span className="legal-lang-chip" lang={locale} dir={dir} data-legal="language">
            <span className="dot" aria-hidden="true" />
            {`${other.own} · ${other.theirs}`}
          </span>
        )}
        <LegalBlocks blocks={parse(body)} />
      </article>
      {page === "legal-notice" ? <Business identity={data.legal.identity} /> : null}
    </div>
  );
}

/** The legal band: after the footer, outside every slot, on every screen; only the written pages. */
export function LegalBand() {
  const { t } = useHelpI18n();
  const data = useHelpData();
  const name = usePageName();
  const route = useHelp((s) => s.route);
  const pages = bandPages(data.legal, data.settings);
  if (pages.length === 0) return null;
  return (
    <nav className="band" aria-label={t("bandLabel")} data-kit-band="" data-legal="band">
      {pages.map((page) => (
        <Go key={page} to={{ view: "legal", page }} {...(route.view === "legal" && route.page === page ? { "aria-current": "page" as const } : {})}>
          {name(page, "band")}
        </Go>
      ))}
    </nav>
  );
}
