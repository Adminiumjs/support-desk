/**
 * The help centre's legal parts (product research, not legal advice).
 *
 *   - THE TEXTS are the owner's own, kept by Adminium for this install and written in Studio › Legal texts: a legal
 *     notice and a privacy notice. Nothing is sold here, so there are no terms and no withdrawal page. Each is drawn
 *     through legal-kit's small Markdown as text, never as HTML.
 *   - THE ACCESSIBILITY STATEMENT is the app's own page, written on the desk; hidden and not linked while empty.
 *   - THE BAND, after the footer on every screen and never in a slot, links only the pages that are written. Nothing
 *     to link draws no band.
 *   - A PRIVACY LINE (the form, sign-in, the code, the confirm page) links Privacy only while it is written.
 */
import { labels, LOCALES as KIT_LOCALES, type Locale } from "@adminiumjs/legal-kit";

import type { LocaleTag } from "../i18n/locales.ts";
import { useHelpData } from "./data.tsx";
import type { DeskSettings, LegalKind, LegalTexts } from "./port.ts";

/** A legal page's address, and the route id a skin's link names it by. */
export const LEGAL_PAGES = ["legal-notice", "privacy", "accessibility"] as const;
export type LegalPage = (typeof LEGAL_PAGES)[number];

/** The kind of server text a page shows; the accessibility statement is the app's own. */
export const KIND_OF: Record<Exclude<LegalPage, "accessibility">, LegalKind> = { "legal-notice": "legal_notice", privacy: "privacy" };

/** The reader's language as the kit knows it (one of its eight; else US English). */
export const kitLocale = (locale: LocaleTag): Locale => ((KIT_LOCALES as readonly string[]).includes(locale) ? locale : "en-US") as Locale;

/** A server page's name in the reader's language: the same words as Adminium's Studio (the legal kit's). */
export function serverPageName(page: Exclude<LegalPage, "accessibility">, locale: LocaleTag): string {
  const words = labels(page === "legal-notice" ? "legalNotice" : "privacy");
  return words[kitLocale(locale)] ?? words["en-US"];
}

/** Whether a page has anything to show. */
export function written(page: LegalPage, legal: LegalTexts, settings: Pick<DeskSettings, "accessibility">): boolean {
  if (page === "accessibility") return settings.accessibility !== null;
  return (legal.texts[KIND_OF[page]] ?? "").trim() !== "";
}

/** The band's pages, in its order: each only once it is written. */
export const bandPages = (legal: LegalTexts, settings: Pick<DeskSettings, "accessibility">): LegalPage[] => LEGAL_PAGES.filter((page) => written(page, legal, settings));

/** Whether Privacy is written: a privacy line links it only then. */
export function usePrivacyWritten(): boolean {
  const data = useHelpData();
  return written("privacy", data.legal, data.settings);
}

/** A tag as a language is named, without its region: `de-DE` → `de`; Chinese by its script (`zh-TW` → `zh-Hant`). */
export function spokenOf(tag: string): string {
  try {
    const parsed = new Intl.Locale(tag);
    if (parsed.language === "zh") return parsed.script !== undefined ? `zh-${parsed.script}` : ["TW", "HK", "MO"].includes(parsed.region ?? "") ? "zh-Hant" : "zh-Hans";
    return parsed.script === undefined ? parsed.language : `${parsed.language}-${parsed.script}`;
  } catch {
    return tag;
  }
}

/** A language's name as `as` names it: `de` in Arabic is "الألمانية"; the tag itself when Intl has no name. */
function languageNamed(spoken: string, as: string): string {
  try {
    return new Intl.DisplayNames([as], { type: "language", fallback: "code" }).of(spoken) ?? spoken;
  } catch {
    return spoken;
  }
}

/**
 * What the page says of a text written in another language than the reader's: the language in the reader's words
 * (for the note) and in its own beside them (the chip, "Deutsch · الألمانية"). Null when it is the reader's language,
 * by language and not by region (a British text to an American reader), or when the server named none.
 */
export function otherLanguage(text: string | undefined, reader: LocaleTag): { tag: string; theirs: string; own: string } | null {
  if (text === undefined) return null;
  const spoken = spokenOf(text);
  if (spoken === spokenOf(reader)) return null;
  return { tag: text, theirs: languageNamed(spoken, reader), own: languageNamed(spoken, spoken) };
}
