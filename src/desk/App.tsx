/**
 * THE DESK'S SHELL: the sidebar with the person's sections and
 * tile, the sticky top bar (title, search, shortcuts, New ticket), the screen,
 * and on a phone the bar of four at the foot. Keys: `/` searches, `j`/`k`
 * walk the lines the filters left, `x` picks one, Enter opens it, `?` lists
 * them all; single letters can be switched off. On a ticket `j`/`k` open the
 * next and previous one, `a` assigns, `e` solves, `r` and `n` write.
 */
import { ArrowLeft, BookOpen, House, Inbox, Menu, Plus, Search, Users } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { Dialogs, Toast } from "./Dialogs.tsx";
import { useDeskI18n } from "./i18n.tsx";
import { useNavGroups } from "./nav.tsx";
import type { Line, SearchHit } from "./port.ts";
import { CustomersSection } from "./Customers.tsx";
import { KnowledgeSection } from "./Knowledge.tsx";
import { Queue } from "./Queue.tsx";
import { useRecords } from "./records-store.ts";
import { RepliesSection } from "./Replies.tsx";
import { InboxesSection } from "./Inboxes.tsx";
import { ReportsSection } from "./Reports.tsx";
import { TargetsSection } from "./Targets.tsx";
import { TicketScreen, useTicketTitle } from "./Ticket.tsx";
import { ticketActions } from "./ticket-read.ts";
import { closeTicketDialog, openTicketDialog, useTicket } from "./ticket-store.ts";
import { closeDialog, closeFilters, getPort, go, moveCursor, openDialog, openTicket, showToast, toggleSelect, useDesk, type Route, type Section } from "./store.ts";

const SECTION_LABEL: Record<Section, "navQueue" | "navCustomers" | "navKb" | "navReplies" | "navInboxes" | "navTargets" | "navReports"> = {
  queue: "navQueue",
  customers: "navCustomers",
  kb: "navKb",
  replies: "navReplies",
  inboxes: "navInboxes",
  targets: "navTargets",
  reports: "navReports",
};

const sectionOf = (route: Route): Section => (route.screen === "section" ? route.section : "queue");

export function DeskApp(): ReactNode {
  const { t } = useDeskI18n();
  const s = useDesk();
  const groups = useNavGroups();
  const section = sectionOf(s.route);
  const [phoneSearch, setPhoneSearch] = useState(false);
  useKeys();

  const teams = (s.me?.teams ?? []).map((id) => s.setup?.teams.find((team) => team.id === id)?.name ?? id).join(", ");
  const counted = s.status === "ready" && s.counts !== null;
  const ticketTitle = useTicketTitle();
  const onTicket = s.route.screen === "ticket" && ticketTitle !== null && useTicket.getState().code === s.route.code;
  const heading = useRecords();
  const onRecords = s.route.screen === "section" && heading.title !== null;
  const title = s.route.screen === "ticket" ? (onTicket ? ticketTitle.title : s.route.code) : onRecords ? heading.title! : t(SECTION_LABEL[section]);
  const sub =
    s.route.screen === "ticket" ? (onTicket ? ticketTitle.sub : "") : onRecords ? heading.sub : s.route.screen !== "queue" ? "" : counted ? (teams === "" ? t("queueSubAll", {}, s.counts!.all) : t("queueSub", { teams }, s.counts!.all)) : teams;
  const routeKey = s.route.screen === "section" ? [s.route.section, ...(s.route.path ?? [])].join("/") : s.route.screen;

  if (s.ready && s.me !== null && !s.me.works && section === "queue" && s.route.screen === "queue") return <NoDesk />;

  return (
    <div className="dk">
      <a className="skip" href="#dk-main">
        {t("skip")}
      </a>
      <aside className="side">
        <div className="brand">
          <span className="brand-tile">
            <House size={17} aria-hidden />
          </span>
          <span className="brand-name">{s.setup?.business ?? ""}</span>
          <span className="brand-desk">{t("brandDesk")}</span>
        </div>
        <nav aria-label={t("mainNav")} className="nav">
          {groups.map((g) => (
            <div key={g.label}>
              <div className="nav-group">{g.label}</div>
              {g.items.map((item) => (
                <button
                  key={item.section}
                  type="button"
                  className="nav-item"
                  aria-current={section === item.section ? "page" : undefined}
                  onClick={() => go(item.section === "queue" ? { screen: "queue" } : { screen: "section", section: item.section })}
                >
                  {item.icon}
                  <span>{item.label}</span>
                  {item.section === "queue" && counted && <span className="nav-count">{s.counts!.all}</span>}
                </button>
              ))}
            </div>
          ))}
        </nav>
        {s.me !== null && <MeTile />}
      </aside>

      <div className="main">
        <header className="top">
          {s.route.screen === "ticket" && (
            <button type="button" className="top-back" aria-label={t("backToQueue")} onClick={() => go({ screen: "queue" })}>
              <ArrowLeft size={18} aria-hidden className="flip" />
            </button>
          )}
          <div className="top-text">
            <h1 dir="auto">{title}</h1>
            {sub !== "" && <span className="top-sub">{sub}</span>}
          </div>
          <SearchBox />
          <button type="button" className="btn-key" aria-label={t("shortcuts")} title={t("shortcuts")} onClick={() => openDialog({ kind: "shortcuts" })}>
            ?
          </button>
          <button type="button" className="icon-btn phone-only" aria-label={t("search")} aria-expanded={phoneSearch} onClick={() => setPhoneSearch((v) => !v)}>
            <Search size={19} aria-hidden />
          </button>
          {s.me?.works === true && (
            <button type="button" className="btn-new" aria-disabled="true" title={t("soonText")} onClick={() => showToast(t("soonText"))}>
              <Plus size={16} aria-hidden />
              <span className="btn-new-text">{t("newTicket")}</span>
            </button>
          )}
        </header>
        <div>{phoneSearch && <PhoneSearch />}</div>

        <main id="dk-main" className={s.route.screen === "ticket" ? "screen on-ticket" : "screen"} tabIndex={-1} key={routeKey}>
          {s.route.screen === "queue" && <Queue />}
          {s.route.screen === "ticket" && <TicketScreen code={s.route.code} />}
          {s.route.screen === "section" && <SectionScreen route={s.route} />}
        </main>

        <nav className="bottom" aria-label={t("mainNav")}>
          {s.me?.works === true && (
            <>
              <button type="button" aria-current={section === "queue" && s.route.screen !== "ticket" ? "page" : undefined} onClick={() => go({ screen: "queue" })}>
                <Inbox size={19} aria-hidden />
                {t("navQueue")}
              </button>
              <button type="button" aria-current={section === "customers" ? "page" : undefined} onClick={() => go({ screen: "section", section: "customers" })}>
                <Users size={19} aria-hidden />
                {t("navCustomers")}
              </button>
            </>
          )}
          <button type="button" aria-current={section === "kb" ? "page" : undefined} onClick={() => go({ screen: "section", section: "kb" })}>
            <BookOpen size={19} aria-hidden />
            {t("navKnowledge")}
          </button>
          <button type="button" aria-current={!["queue", "customers", "kb"].includes(section) ? "page" : undefined} onClick={() => openDialog({ kind: "more" })}>
            <Menu size={19} aria-hidden />
            {t("navMore")}
          </button>
        </nav>
      </div>
      <div className="sr" aria-live="polite">
        {s.said}
      </div>
      <Toast />
      <Dialogs />
    </div>
  );
}

function MeTile(): ReactNode {
  const { t } = useDeskI18n();
  const me = useDesk((s) => s.me)!;
  const agent = useDesk((s) => s.setup?.agents.find((a) => a.id === me.agentId) ?? null);
  return (
    <div className="me" title={t("signedInAs", { name: me.name })}>
      <span className="who s32" data-tint={agent?.tint} aria-hidden>
        {agent?.initials ?? me.name.slice(0, 2).toUpperCase()}
      </span>
      <div className="me-text">
        <span className="me-name">{agent?.name ?? me.name}</span>
        <span className="me-role">{me.role}</span>
      </div>
    </div>
  );
}

function useSearch(): { q: string; setQ: (q: string) => void; hits: SearchHit[] | null } {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  useEffect(() => {
    if (q.trim().length < 2) {
      setHits(null);
      return;
    }
    let live = true;
    const timer = setTimeout(() => {
      void getPort()
        .search(q)
        .then((found) => live && setHits(found))
        .catch(() => live && setHits([]));
    }, 180);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [q]);
  return { q, setQ, hits };
}

const openHit = (hit: SearchHit): void => {
  if (hit.kind === "ticket") {
    const line = useDesk.getState().lines.find((l) => l.id === hit.id);
    if (line !== undefined) openTicket(line);
    else go({ screen: "ticket", code: hit.meta, id: hit.id });
  } else go({ screen: "section", section: "customers", path: [hit.id] });
};

function SearchBox(): ReactNode {
  const { t } = useDeskI18n();
  const { q, setQ, hits } = useSearch();
  const box = useRef<HTMLDivElement>(null);
  return (
    <div className="search" ref={box} onKeyDown={(e) => e.key === "Escape" && setQ("")}>
      <label className="search-box">
        <Search size={16} aria-hidden />
        <input
          id="dk-search"
          type="search"
          value={q}
          placeholder={t("search")}
          aria-label={t("search")}
          aria-expanded={hits !== null}
          aria-controls="dk-search-r"
          autoComplete="off"
          onChange={(e) => setQ(e.target.value)}
        />
        <kbd className="kbd" aria-hidden>
          /
        </kbd>
      </label>
      {hits !== null && (
        <div id="dk-search-r" role="listbox" aria-label={t("search")} className="search-list">
          {hits.map((hit) => (
            <button
              key={`${hit.kind}:${hit.id}`}
              type="button"
              role="option"
              aria-selected={false}
              className="search-hit"
              onClick={() => {
                setQ("");
                openHit(hit);
              }}
            >
              {hit.kind === "ticket" ? <Inbox size={15} aria-hidden /> : <Users size={15} aria-hidden />}
              <span className="search-hit-text">
                <span className="search-hit-title" dir="auto">
                  {hit.title}
                </span>
                <span className="search-hit-sub" dir="auto">
                  {hit.kind === "ticket" ? hit.sub : t("navCustomers")}
                </span>
              </span>
              <span className="search-hit-meta">{hit.meta}</span>
            </button>
          ))}
          {hits.length === 0 && <span className="search-none">{t("searchNone")}</span>}
        </div>
      )}
    </div>
  );
}

function PhoneSearch(): ReactNode {
  const { t } = useDeskI18n();
  const { q, setQ, hits } = useSearch();
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);
  return (
    <div className="phone-search">
      <input ref={input} type="search" value={q} placeholder={t("search")} aria-label={t("search")} onChange={(e) => setQ(e.target.value)} />
      {hits?.map((hit) => (
        <button key={`${hit.kind}:${hit.id}`} type="button" className="search-hit" onClick={() => openHit(hit)}>
          {hit.kind === "ticket" ? <Inbox size={15} aria-hidden /> : <Users size={15} aria-hidden />}
          <span className="search-hit-text">
            <span className="search-hit-title" dir="auto">
              {hit.title}
            </span>
          </span>
          <span className="search-hit-meta">{hit.meta}</span>
        </button>
      ))}
      {hits !== null && hits.length === 0 && <span className="search-none">{t("searchNone")}</span>}
    </div>
  );
}

function SectionScreen({ route }: { route: Extract<Route, { screen: "section" }> }): ReactNode {
  const path = route.path ?? [];
  if (route.section === "customers") return <CustomersSection path={path} />;
  if (route.section === "kb") return <KnowledgeSection path={path} />;
  if (route.section === "replies") return <RepliesSection path={path} />;
  if (route.section === "inboxes") return <InboxesSection path={path} />;
  if (route.section === "targets") return <TargetsSection path={path} />;
  if (route.section === "reports") return <ReportsSection path={path} />;
  return <Soon />;
}

function Soon(): ReactNode {
  const { t } = useDeskI18n();
  return (
    <div className="soon">
      <p>{t("soonText")}</p>
      <button type="button" className="btn" onClick={() => go({ screen: "queue" })}>
        {t("backToQueue")}
      </button>
    </div>
  );
}

function NoDesk(): ReactNode {
  const { t } = useDeskI18n();
  return (
    <div className="dk">
      <main className="screen" id="dk-main">
        <div className="q-empty">
          <h2 className="big">{t("noDeskTitle")}</h2>
          <p>{t("noDeskText")}</p>
        </div>
      </main>
    </div>
  );
}

/** On a ticket: j and k open the next and previous ticket of the queue, a assigns, e solves, ? lists the keys. */
function ticketKey(e: KeyboardEvent, lines: Line[], code: string): void {
  const view = useTicket.getState().view;
  const me = useDesk.getState().me;
  const at = lines.findIndex((l) => l.code === code);
  const actions = view === null ? [] : ticketActions(view, me);
  switch (e.key) {
    case "?":
      e.preventDefault();
      openDialog({ kind: "shortcuts" });
      return;
    case "/":
      e.preventDefault();
      document.getElementById("dk-search")?.focus();
      return;
    case "j":
    case "k": {
      const next = lines[at === -1 ? 0 : at + (e.key === "j" ? 1 : -1)];
      if (next === undefined) return;
      e.preventDefault();
      go({ screen: "ticket", code: next.code, id: next.id });
      return;
    }
    case "a":
      if (actions.includes("assign")) {
        e.preventDefault();
        openTicketDialog({ kind: "assign" });
      }
      return;
    case "e":
      if (actions.includes("solve")) {
        e.preventDefault();
        document.querySelector<HTMLButtonElement>(".tk-act[data-act='solve']")?.click();
      }
      return;
    default:
      return;
  }
}

/** The desk's keys: nothing fires while a field has the focus, single letters only while they are on. */
function useKeys(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      const s = useDesk.getState();
      const target = e.target as HTMLElement | null;
      const typing = target !== null && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
      const tk = useTicket.getState();
      if (e.key === "Escape") {
        if (s.dialog !== null) closeDialog();
        else if (tk.dialog !== null) closeTicketDialog();
        else if (s.filtersOpen) closeFilters();
        return;
      }
      if (typing || s.dialog !== null || tk.dialog !== null || !s.keysOn) return;
      if (s.route.screen === "ticket") {
        ticketKey(e, s.lines, s.route.code);
        return;
      }
      if (s.route.screen !== "queue") return;
      const line = s.lines[s.cursor];
      const focusRow = (at: number) => document.getElementById(`row-${String(at)}`)?.focus();
      switch (e.key) {
        case "/":
          e.preventDefault();
          document.getElementById("dk-search")?.focus();
          return;
        case "?":
          e.preventDefault();
          openDialog({ kind: "shortcuts" });
          return;
        case "j":
          e.preventDefault();
          moveCursor(1);
          focusRow(useDesk.getState().cursor);
          return;
        case "k":
          e.preventDefault();
          moveCursor(-1);
          focusRow(useDesk.getState().cursor);
          return;
        case "x":
          if (line !== undefined) {
            e.preventDefault();
            toggleSelect(line.id);
          }
          return;
        default:
          return;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
