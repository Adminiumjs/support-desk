/**
 * THE HELP CENTRE'S WORDS, from `translations/customer/<tag>.json`.
 *
 * The customer part of the app's words, in plan 87's folder shape, which
 * Adminium reads so an owner can change a word. English decides the keys:
 * a key missing from another language is a test failure here, never a
 * silent English word on that page. Plurals are `|`-separated in the
 * language's own CLDR order. Dates and figures go through `Intl`, Arabic
 * with Western digits (the comps' rule), in the reader's own zone.
 */
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

import ar from "../../translations/customer/ar-EG.json" with { type: "json" };
import cs from "../../translations/customer/cs-CZ.json" with { type: "json" };
import da from "../../translations/customer/da-DK.json" with { type: "json" };
import de from "../../translations/customer/de-DE.json" with { type: "json" };
import en from "../../translations/customer/en-US.json" with { type: "json" };
import fr from "../../translations/customer/fr-FR.json" with { type: "json" };
import zhCn from "../../translations/customer/zh-CN.json" with { type: "json" };
import zhTw from "../../translations/customer/zh-TW.json" with { type: "json" };
import { dirFor, isLocaleTag, LOCALES, resolveLocale, type LocaleTag } from "../i18n/locales.ts";

export type HelpKey = keyof typeof en;
export type Words = Readonly<Record<string, string>>;

export const HELP_WORDS: Record<LocaleTag, Words> = {
  "en-US": en,
  "de-DE": de,
  "fr-FR": fr,
  "da-DK": da,
  "cs-CZ": cs,
  "ar-EG": ar,
  "zh-CN": zhCn,
  "zh-TW": zhTw,
};

/** The plural forms a language writes, in CLDR order: the order Adminium's reader holds `pipe` words to. */
const CLDR_ORDER: readonly Intl.LDMLPluralRule[] = ["zero", "one", "two", "few", "many", "other"];
const pluralOrder = (tag: string): Intl.LDMLPluralRule[] => {
  const has = new Intl.PluralRules(tag).resolvedOptions().pluralCategories;
  return CLDR_ORDER.filter((category) => has.includes(category));
};

const STORAGE_KEY = "helpdesk-locale";

export type T = (key: HelpKey, params?: Record<string, string | number>, count?: number) => string;

export interface HelpI18n {
  locale: LocaleTag;
  dir: "ltr" | "rtl";
  setLocale(tag: LocaleTag): void;
  t: T;
  /** "Tue 17 Nov" */
  day(iso: string | null): string;
  /** "Tue 2 Jun 2026" */
  date(iso: string | null): string;
  /** "Fri 13 Nov · 18:40" */
  stamp(iso: string | null): string;
  /** "1 December 2026": a published text's date, no weekday. */
  longDate(iso: string | null): string;
  /** "09:00" in the reader's language. */
  time(hhmm: string): string;
  /** A weekday's short name, 1 = Monday. */
  weekday(n: number): string;
  number(n: number): string;
  bytes(n: number): string;
}

/** The `Intl` locale: Arabic keeps Western digits, as the comps draw it. */
export const intlTag = (tag: LocaleTag): string => (tag === "ar-EG" ? "ar-EG-u-nu-latn" : LOCALES[tag].tag);

export function makeT(locale: LocaleTag, served?: Words): T {
  const words = HELP_WORDS[locale];
  const pr = new Intl.PluralRules(LOCALES[locale].tag);
  const order = pluralOrder(LOCALES[locale].tag);
  return (key, params, count) => {
    let raw = served?.[key] ?? words[key] ?? (HELP_WORDS["en-US"] as Words)[key] ?? key;
    if (count !== undefined && raw.includes("|")) {
      const variants = raw.split("|");
      const at = order.indexOf(pr.select(count));
      raw = variants[at === -1 ? variants.length - 1 : Math.min(at, variants.length - 1)] ?? raw;
    }
    const all = count === undefined ? params : { count, ...params };
    if (all === undefined) return raw;
    return raw.replace(/\{(\w+)\}/g, (m: string, name: string) => (name in all ? String(all[name]) : m));
  };
}

export function makeI18n(locale: LocaleTag, setLocale: (tag: LocaleTag) => void, served?: Words): HelpI18n {
  const tag = intlTag(locale);
  const fmt = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(tag, opts);
  const day = fmt({ weekday: "short", day: "numeric", month: "short" });
  const date = fmt({ weekday: "short", day: "numeric", month: "short", year: "numeric" });
  const clock = fmt({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const nf = new Intl.NumberFormat(tag);
  const when = (iso: string | null, f: Intl.DateTimeFormat) => {
    if (iso === null) return "";
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? "" : f.format(d);
  };
  return {
    locale,
    dir: dirFor(locale),
    setLocale,
    t: makeT(locale, served),
    day: (iso) => when(iso, day),
    date: (iso) => when(iso, date),
    stamp: (iso) => (iso === null ? "" : `${when(iso, day)} · ${when(iso, clock)}`),
    longDate: (iso) => when(iso, fmt({ day: "numeric", month: "long", year: "numeric" })),
    // A working time is the calendar's own wall time ("08:30"): printed as it is, never moved to another zone.
    time: (hhmm) => hhmm,
    weekday: (n) => fmt({ weekday: "short" }).format(new Date(2026, 0, 4 + n)),
    number: (n) => nf.format(n),
    bytes: (n) =>
      n >= 1_048_576
        ? `${new Intl.NumberFormat(tag, { maximumFractionDigits: 1 }).format(n / 1_048_576)} MB`
        : `${new Intl.NumberFormat(tag, { maximumFractionDigits: 0 }).format(Math.max(1, Math.round(n / 1024)))} KB`,
  };
}

function initialLocale(): LocaleTag {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (isLocaleTag(stored)) return stored;
  } catch {
    // Storage off: the browser's languages decide.
  }
  return resolveLocale(navigator.languages ?? [navigator.language]);
}

const Ctx = createContext<HelpI18n | null>(null);

/** `changed`: the words people changed on the server for a language (none in the demo or a baked build). */
export function HelpI18nProvider({ children, changed }: { children: ReactNode; changed?: (tag: LocaleTag) => Promise<Words> }): ReactNode {
  const [locale, setLocale] = useState<LocaleTag>(initialLocale);
  const [served, setServed] = useState<{ tag: LocaleTag; words: Words } | null>(null);
  useEffect(() => {
    if (changed === undefined) return;
    let live = true;
    void changed(locale).then((words) => live && setServed({ tag: locale, words }));
    return () => {
      live = false;
    };
  }, [locale, changed]);
  const words = served?.tag === locale ? served.words : undefined;
  const value = useMemo(
    () =>
      makeI18n(
        locale,
        (tag) => {
          setLocale(tag);
          try {
            localStorage.setItem(STORAGE_KEY, tag);
          } catch {
            // Holds for this visit.
          }
        },
        words,
      ),
    [locale, words],
  );
  useEffect(() => {
    document.documentElement.setAttribute("lang", LOCALES[locale].tag);
    document.documentElement.setAttribute("dir", value.dir);
  }, [locale, value.dir]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useHelpI18n(): HelpI18n {
  const v = useContext(Ctx);
  if (v === null) throw new Error("useHelpI18n outside HelpI18nProvider");
  return v;
}
