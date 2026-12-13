/**
 * THE DESK'S WORDS, from `translations/staff/<tag>.json`.
 *
 * The staff part of the app's words, in the folder Adminium reads so an owner
 * can change a word. English decides the keys; a key another language lacks
 * is a test failure, never a silent English word. Plurals are `|`-separated
 * in the language's CLDR order. Dates and times are the desk's own zone (the
 * install's), figures go through `Intl`, Arabic with Western digits as the
 * comps draw it. A minute count is a duration ("4 h 30 min"), worded here so
 * the server only ever sends numbers.
 */
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

import ar from "../../translations/staff/ar-EG.json" with { type: "json" };
import cs from "../../translations/staff/cs-CZ.json" with { type: "json" };
import da from "../../translations/staff/da-DK.json" with { type: "json" };
import de from "../../translations/staff/de-DE.json" with { type: "json" };
import en from "../../translations/staff/en-US.json" with { type: "json" };
import fr from "../../translations/staff/fr-FR.json" with { type: "json" };
import zhCn from "../../translations/staff/zh-CN.json" with { type: "json" };
import zhTw from "../../translations/staff/zh-TW.json" with { type: "json" };
import { dirFor, isLocaleTag, LOCALES, resolveLocale, type LocaleTag } from "../i18n/locales.ts";

export type DeskKey = keyof typeof en;
export type Words = Readonly<Record<string, string>>;

export const DESK_WORDS: Record<LocaleTag, Words> = {
  "en-US": en,
  "de-DE": de,
  "fr-FR": fr,
  "da-DK": da,
  "cs-CZ": cs,
  "ar-EG": ar,
  "zh-CN": zhCn,
  "zh-TW": zhTw,
};

const CLDR_ORDER: readonly Intl.LDMLPluralRule[] = ["zero", "one", "two", "few", "many", "other"];
export const pluralOrder = (tag: string): Intl.LDMLPluralRule[] => {
  const has = new Intl.PluralRules(tag).resolvedOptions().pluralCategories;
  return CLDR_ORDER.filter((category) => has.includes(category));
};

const STORAGE_KEY = "helpdesk-desk-locale";

export type T = (key: DeskKey, params?: Record<string, string | number>, count?: number) => string;

export interface DeskI18n {
  locale: LocaleTag;
  dir: "ltr" | "rtl";
  setLocale(tag: LocaleTag): void;
  t: T;
  /** A count in the reader's figures. */
  number(n: number): string;
  /** Minutes as a duration: "45 min", "4 h", "26 h 10 min". The sign is the caller's. */
  minutes(n: number): string;
  /** "Tue 17 Nov" in the desk's zone. */
  day(iso: string | null): string;
  /** "17 Nov" in the desk's zone: a chart's axis, where a weekday would crowd its neighbours. */
  short(iso: string | null): string;
  /** A share as a percent in the reader's figures: 77 is "77%". */
  percent(n: number): string;
  /** "10:40" in the desk's zone. */
  time(iso: string | null): string;
  /** "Tue 17 Nov · 10:40". */
  stamp(iso: string | null): string;
  /** When a ticket was opened, as the queue's column shows it: the time today, otherwise the day. */
  opened(iso: string | null, now: number): string;
}

export const intlTag = (tag: LocaleTag): string => (tag === "ar-EG" ? "ar-EG-u-nu-latn" : LOCALES[tag].tag);

export function makeT(locale: LocaleTag, served?: Words): T {
  const words = DESK_WORDS[locale];
  const pr = new Intl.PluralRules(LOCALES[locale].tag);
  const order = pluralOrder(LOCALES[locale].tag);
  const nf = new Intl.NumberFormat(intlTag(locale));
  return (key, params, count) => {
    let raw = served?.[key] ?? words[key] ?? (DESK_WORDS["en-US"] as Words)[key] ?? key;
    if (count !== undefined && raw.includes("|")) {
      const variants = raw.split("|");
      const at = order.indexOf(pr.select(count));
      raw = variants[at === -1 ? variants.length - 1 : Math.min(at, variants.length - 1)] ?? raw;
    }
    const all = count === undefined ? params : { count: nf.format(count), ...params };
    if (all === undefined) return raw;
    return raw.replace(/\{(\w+)\}/g, (m: string, name: string) => (name in all ? String(all[name]) : m));
  };
}

export function makeI18n(locale: LocaleTag, zone: string, setLocale: (tag: LocaleTag) => void, served?: Words): DeskI18n {
  const tag = intlTag(locale);
  const t = makeT(locale, served);
  const fmt = (opts: Intl.DateTimeFormatOptions) => {
    try {
      return new Intl.DateTimeFormat(tag, { ...opts, timeZone: zone });
    } catch {
      return new Intl.DateTimeFormat(tag, opts);
    }
  };
  const dayF = fmt({ weekday: "short", day: "numeric", month: "short" });
  const shortF = fmt({ day: "numeric", month: "short" });
  const timeF = fmt({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const ymd = fmt({ year: "numeric", month: "2-digit", day: "2-digit" });
  const nf = new Intl.NumberFormat(tag);
  const pf = new Intl.NumberFormat(tag, { style: "percent", maximumFractionDigits: 0 });
  const when = (iso: string | null, f: Intl.DateTimeFormat) => {
    if (iso === null || iso === "") return "";
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? "" : f.format(d);
  };
  return {
    locale,
    dir: dirFor(locale),
    setLocale,
    t,
    number: (n) => nf.format(n),
    minutes: (n) => {
      const all = Math.round(Math.abs(n));
      const h = Math.floor(all / 60);
      const m = all % 60;
      if (h === 0) return t("dur_m", { m: nf.format(m) });
      if (m === 0) return t("dur_h", { h: nf.format(h) });
      return t("dur_hm", { h: nf.format(h), m: nf.format(m) });
    },
    day: (iso) => when(iso, dayF),
    short: (iso) => when(iso, shortF),
    percent: (n) => pf.format(n / 100),
    time: (iso) => when(iso, timeF),
    stamp: (iso) => (iso === null ? "" : `${when(iso, dayF)} · ${when(iso, timeF)}`),
    opened: (iso, now) => (iso !== null && when(iso, ymd) === ymd.format(new Date(now)) ? when(iso, timeF) : when(iso, dayF)),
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

const Ctx = createContext<DeskI18n | null>(null);

/**
 * `initial`: the language the signed-in person chose in Adminium (a hosted page), which wins over the browser's.
 * `changed`: the words people changed on the server for a language (none in the demo).
 */
export function DeskI18nProvider({ children, zone, initial, changed }: { children: ReactNode; zone: string; initial?: LocaleTag | null; changed?: (tag: LocaleTag) => Promise<Words> }): ReactNode {
  const [locale, setLocale] = useState<LocaleTag>(() => initial ?? initialLocale());
  const [served, setServed] = useState<{ tag: LocaleTag; words: Words } | null>(null);
  useEffect(() => {
    if (changed === undefined) return;
    let live = true;
    void changed(locale)
      .then((words) => live && setServed({ tag: locale, words }))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [locale, changed]);
  const words = served?.tag === locale ? served.words : undefined;
  const value = useMemo(
    () =>
      makeI18n(
        locale,
        zone,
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
    [locale, zone, words],
  );
  useEffect(() => {
    document.documentElement.setAttribute("lang", LOCALES[locale].tag);
    document.documentElement.setAttribute("dir", value.dir);
  }, [locale, value.dir]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useDeskI18n(): DeskI18n {
  const v = useContext(Ctx);
  if (v === null) throw new Error("useDeskI18n outside DeskI18nProvider");
  return v;
}
