/**
 * The help centre's frame: the header (name and logo, search, language,
 * the reader's requests, New request), the incident band, the footer (status,
 * preferences, support hours) and the sheets they open. Drawn from the P8
 * Shell board; on a phone the header folds into a menu.
 */
import { Check, ChevronDown, Globe, House, Inbox, LogIn, LogOut, Megaphone, Menu, PenLine, Search, X } from "lucide-react";
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { LOCALE_TAGS, LOCALES, type LocaleTag } from "../../i18n/locales.ts";
import { useHelpData } from "../data.tsx";
import { useHelpI18n } from "../i18n.tsx";
import type { HoursLine, Incident } from "../port.ts";
import { go, readerChanged, savePrefs, useHelp, usePort, type TextSize, type ThemeChoice } from "../store.ts";
import { Go, initialsOf } from "../ui.tsx";

const shortName = (tag: LocaleTag): string => LOCALES[tag].native;

/** A sheet from the side: focus moves in, Escape and the scrim close it, focus goes back where it was. */
export function Sheet({ title, onClose, children, footer }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  const { t } = useHelpI18n();
  const id = useId();
  const box = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    // The page behind can't be reached while the sheet is open, by pointer, keyboard or screen reader.
    const page = document.querySelector<HTMLElement>(".hc");
    page?.setAttribute("inert", "");
    box.current?.querySelector<HTMLElement>("h2")?.focus();
    return () => {
      page?.removeAttribute("inert");
      back?.focus();
    };
  }, []);
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") onClose();
    if (e.key !== "Tab" || box.current === null) return;
    const all = Array.from(box.current.querySelectorAll<HTMLElement>("a[href],button,input,[tabindex='0']"));
    const first = all[0];
    const last = all[all.length - 1];
    if (first === undefined || last === undefined) return;
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };
  return createPortal(
    <div className="hc-layer scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={box} className="sheet" role="dialog" aria-modal="true" aria-labelledby={id} onKeyDown={onKey}>
        <div className="sheet-h">
          <h2 id={id} tabIndex={-1}>
            {title}
          </h2>
          <button type="button" className="iconbtn" aria-label={t("close")} onClick={onClose}>
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        <div className="sheet-b">{children}</div>
        {footer === undefined ? null : <div className="sheet-f">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

function LanguageMenu({ compact }: { compact: boolean }) {
  const { t, locale, setLocale } = useHelpI18n();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const list = useRef<HTMLDivElement | null>(null);
  const button = useRef<HTMLButtonElement | null>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    setActive(Math.max(0, LOCALE_TAGS.indexOf(locale)));
    list.current?.focus();
    const away = (e: MouseEvent) => {
      if (!list.current?.parentElement?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [open, locale]);
  const pick = (tag: LocaleTag) => {
    setLocale(tag);
    setOpen(false);
    button.current?.focus();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      setOpen(false);
      button.current?.focus();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => (a + 1) % LOCALE_TAGS.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => (a - 1 + LOCALE_TAGS.length) % LOCALE_TAGS.length);
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      const tag = LOCALE_TAGS[active];
      if (tag !== undefined) pick(tag);
    } else if (e.key === "Tab") setOpen(false);
  };
  return (
    <div className="rel">
      <button
        ref={button}
        type="button"
        className={compact ? "iconbtn" : "navlink lang"}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={compact ? `${t("languageAria")}: ${shortName(locale)}` : undefined}
        data-slot-prop="language"
        onClick={() => setOpen((o) => !o)}
      >
        <Globe size={compact ? 20 : 17} aria-hidden="true" />
        {compact ? null : (
          <>
            <span className="sr">{t("languageAria")}: </span>
            <span>{shortName(locale)}</span>
            <ChevronDown size={15} aria-hidden="true" />
          </>
        )}
      </button>
      {open ? (
        <div
          ref={list}
          className="popover"
          role="listbox"
          tabIndex={-1}
          aria-label={t("languageAria")}
          aria-activedescendant={`${id}-${String(active)}`}
          onKeyDown={onKey}
        >
          {LOCALE_TAGS.map((tag, i) => (
            <div
              key={tag}
              id={`${id}-${String(i)}`}
              role="option"
              aria-selected={tag === locale}
              lang={LOCALES[tag].tag}
              dir={LOCALES[tag].dir}
              className={i === active ? "active" : undefined}
              onClick={() => pick(tag)}
            >
              <span>{LOCALES[tag].native}</span>
              {tag === locale ? <Check size={16} aria-hidden="true" /> : null}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function PhoneMenu({ onClose, onPrefs }: { onClose: () => void; onPrefs: () => void }) {
  const { t } = useHelpI18n();
  const port = usePort();
  const reader = port.reader();
  const { settings } = useHelpData();
  const to = (fn: () => void) => () => {
    onClose();
    fn();
  };
  return (
    <Sheet title={t("menu")} onClose={onClose}>
      <nav className="menu-list" aria-label={t("help")}>
        <button type="button" onClick={to(() => go({ view: "home" }))}>
          <House size={19} aria-hidden="true" />
          {t("help")}
        </button>
        <button type="button" onClick={to(() => go(reader.kind === "guest" ? { view: "signin" } : { view: "mine" }))}>
          {reader.kind === "guest" ? <LogIn size={19} aria-hidden="true" /> : <Inbox size={19} aria-hidden="true" />}
          {reader.kind === "guest" ? t("signIn") : t("myRequests")}
        </button>
        {settings.statusOn ? (
          <button type="button" onClick={to(() => go({ view: "status" }))}>
            <Megaphone size={19} aria-hidden="true" />
            {t("footerStatus")}
          </button>
        ) : null}
        <button type="button" onClick={to(onPrefs)}>
          <Menu size={19} aria-hidden="true" />
          {t("preferences")}
        </button>
        {reader.kind === "customer" ? <SignOutButton after={onClose} /> : null}
        {settings.webFormOn ? (
          <button type="button" className="primary" onClick={to(() => go({ view: "new", topic: null }))}>
            <PenLine size={18} aria-hidden="true" />
            {t("newRequest")}
          </button>
        ) : null}
      </nav>
    </Sheet>
  );
}

function SignOutButton({ after }: { after?: () => void }) {
  const { t } = useHelpI18n();
  const port = usePort();
  return (
    <button
      type="button"
      onClick={() => {
        void port.signOut().finally(() => {
          readerChanged();
          after?.();
          go({ view: "home" });
        });
      }}
    >
      <LogOut size={19} aria-hidden="true" />
      {t("signOut")}
    </button>
  );
}

export function Header() {
  const { t } = useHelpI18n();
  const port = usePort();
  useHelp((s) => s.readerVersion);
  const view = useHelp((s) => s.route.view);
  const [menu, setMenu] = useState(false);
  const [prefs, setPrefs] = useState(false);
  const { settings } = useHelpData();
  const reader = port.reader();
  const showSearch = settings.kbOn && view !== "home";
  const name = settings.name;
  return (
    <header className="hdr" data-slot="header">
      <div className="hdr-in">
        <Go to={{ view: "home" }} className="brand" aria-label={t("homeLink", { name })}>
          <span className="brand-logo" data-slot-prop="name-and-logo" aria-hidden="true">
            <House size={18} />
          </span>
          <span className="brand-name">{name}</span>
          <span className="brand-help">{t("help")}</span>
        </Go>
        <span className="hdr-gap" />
        <nav className="hdr-nav only-desk" aria-label={t("help")}>
          {showSearch ? (
            <Go to={{ view: "home" }} className="navlink">
              <Search size={17} aria-hidden="true" />
              {t("search")}
            </Go>
          ) : null}
          <LanguageMenu compact={false} />
          {reader.kind === "customer" || reader.kind === "link" ? (
            <>
              <Go to={{ view: "mine" }} className="navlink" aria-current={view === "mine" ? "page" : undefined}>
                <Inbox size={17} aria-hidden="true" />
                {t("myRequests")}
              </Go>
              {reader.kind === "customer" ? (
                <span className="initials" title={reader.name ?? reader.email ?? undefined} aria-hidden="true">
                  {initialsOf(reader.name ?? reader.email)}
                </span>
              ) : null}
            </>
          ) : (
            <Go to={{ view: "signin" }} className="navlink">
              <LogIn size={17} aria-hidden="true" />
              {t("signIn")}
            </Go>
          )}
          {settings.webFormOn ? (
            <Go to={{ view: "new", topic: null }} className="btn primary newreq">
              <PenLine size={17} aria-hidden="true" />
              {t("newRequest")}
            </Go>
          ) : null}
        </nav>
        <div className="hdr-nav only-phone">
          {showSearch ? (
            <Go to={{ view: "home" }} className="iconbtn" aria-label={t("search")}>
              <Search size={20} aria-hidden="true" />
            </Go>
          ) : null}
          <LanguageMenu compact />
          <button type="button" className="iconbtn" aria-label={t("menu")} aria-haspopup="dialog" aria-expanded={menu} onClick={() => setMenu(true)}>
            <Menu size={22} aria-hidden="true" />
          </button>
        </div>
      </div>
      {menu ? <PhoneMenu onClose={() => setMenu(false)} onPrefs={() => setPrefs(true)} /> : null}
      {prefs ? <PrefsSheet onClose={() => setPrefs(false)} /> : null}
    </header>
  );
}

const SEEN_KEY = "helpdesk-banner-hidden";

/** The newest live incident, in the band under the header, until the reader hides it for this visit. */
export function IncidentBand() {
  const { t, stamp } = useHelpI18n();
  const { incidents, settings } = useHelpData();
  const [hidden, setHidden] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem(SEEN_KEY);
    } catch {
      return null;
    }
  });
  const [said, setSaid] = useState(false);
  const live: Incident | undefined = settings.statusOn
    ? incidents.filter((i) => i.state !== "resolved").sort((a, b) => (b.startedAt ?? "").localeCompare(a.startedAt ?? ""))[0]
    : undefined;
  if (said) return <p className="sr" role="status">{t("bannerHiddenLive")}</p>;
  if (live === undefined || hidden === live.id) return null;
  const latest = live.updates[0];
  return (
    <div className="ann" data-slot="announcement" role="note" aria-label={t("announcement")}>
      <div className="ann-in">
        <span>
          <Megaphone size={17} aria-hidden="true" />
        </span>
        <div className="ann-text">
          <span>
            <strong dir="auto">{live.title}</strong>
            {" · "}
            {t(`inc_${live.state}` as "inc_identified")}
            {latest?.postedAt == null ? null : <> · <span dir="ltr">{stamp(latest.postedAt)}</span></>}
          </span>
          {latest === undefined ? null : (
            <span>
              {" — "}
              <bdi>{latest.body}</bdi>
            </span>
          )}
          <span className="ann-actions">
            <Go to={{ view: "status" }}>{t("bannerSee")}</Go>
            <button
              type="button"
              onClick={() => {
                try {
                  sessionStorage.setItem(SEEN_KEY, live.id);
                } catch {
                  // Hidden for this page.
                }
                setHidden(live.id);
                setSaid(true);
              }}
            >
              {t("bannerDismiss")}
            </button>
          </span>
        </div>
      </div>
    </div>
  );
}

export function PrefsSheet({ onClose }: { onClose: () => void }) {
  const { t, locale, setLocale } = useHelpI18n();
  const theme = useHelp((s) => s.theme);
  const textSize = useHelp((s) => s.textSize);
  const reduceMotion = useHelp((s) => s.reduceMotion);
  const set = (patch: Partial<{ theme: ThemeChoice; textSize: TextSize; reduceMotion: boolean }>) => {
    useHelp.setState(patch);
    savePrefs();
  };
  const group = useId();
  return (
    <Sheet
      title={t("prefsTitle")}
      onClose={onClose}
      footer={
        <button type="button" className="btn primary" onClick={onClose}>
          {t("done")}
        </button>
      }
    >
      <fieldset className="fs">
        <legend>{t("textSize")}</legend>
        <div className="radios">
          {(["normal", "large", "larger"] as const).map((v) => (
            <label key={v} className="radio">
              <input type="radio" name={`${group}-size`} checked={textSize === v} onChange={() => set({ textSize: v })} />
              {t(`size_${v}`)}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="switch-row">
        <label className="words" htmlFor={`${group}-motion`}>
          <span>{t("motion")}</span>
          <span className="hint">{t("motionHint")}</span>
        </label>
        <input id={`${group}-motion`} type="checkbox" role="switch" className="switch" checked={reduceMotion} onChange={(e) => set({ reduceMotion: e.target.checked })} />
      </div>
      <fieldset className="fs">
        <legend>{t("theme")}</legend>
        <div className="radios">
          {(["system", "light", "dark"] as const).map((v) => (
            <label key={v} className="radio">
              <input type="radio" name={`${group}-theme`} checked={theme === v} onChange={() => set({ theme: v })} />
              {t(`th_${v}`)}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="fs">
        <legend>{t("language")}</legend>
        <div className="radios">
          {LOCALE_TAGS.map((tag) => (
            <label key={tag} className="radio" lang={LOCALES[tag].tag} dir={LOCALES[tag].dir}>
              <input type="radio" name={`${group}-lang`} checked={locale === tag} onChange={() => setLocale(tag)} />
              {LOCALES[tag].native}
            </label>
          ))}
        </div>
      </fieldset>
    </Sheet>
  );
}

/** Times read left to right in every language: one isolate from the opening time to the closing one keeps "08:30–17:30" in order inside right-to-left text. */
const LRI = "\u2066";
const PDI = "\u2069";
/** How a language runs the day groups together. */
const listComma = (locale: string): string => (locale.startsWith("ar") ? "، " : locale.startsWith("zh") ? "，" : ", ");

function hoursText(lines: HoursLine[], weekday: (n: number) => string, t: ReturnType<typeof useHelpI18n>["t"], locale: string): string {
  return lines
    .map((l) => {
      const open = `${LRI}${l.open}`;
      const close = `${l.close}${PDI}`;
      return l.from === l.to ? t("hoursDay", { day: weekday(l.from), open, close }) : t("hoursRun", { from: weekday(l.from), to: weekday(l.to), open, close });
    })
    .join(listComma(locale));
}

export function Footer() {
  const { t, weekday, locale } = useHelpI18n();
  const { settings } = useHelpData();
  const [prefs, setPrefs] = useState(false);
  return (
    <footer className="ftr">
      <div className="ftr-in">
        <div className="ftr-top">
          <nav className="ftr-nav" aria-label={t("footerNav")}>
            {settings.statusOn ? <Go to={{ view: "status" }}>{t("footerStatus")}</Go> : null}
            <button type="button" aria-haspopup="dialog" onClick={() => setPrefs(true)}>
              {t("preferences")}
            </button>
          </nav>
          {settings.hours === null ? null : (
            <div className="hours" data-slot="footer">
              <span>{t("footerHours")}</span>
              <span className="mono">{hoursText(settings.hours, weekday, t, locale)}</span>
            </div>
          )}
        </div>
      </div>
      {prefs ? <PrefsSheet onClose={() => setPrefs(false)} /> : null}
    </footer>
  );
}

export { SignOutButton };
