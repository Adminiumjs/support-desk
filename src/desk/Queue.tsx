/**
 * THE QUEUE: the tabs and their whole counts, the filter
 * panel and saved views, the lines with their target chips, the live bars,
 * and the bulk toolbar. Loading, offline and empty each draw their own state;
 * no count shows while the queue is loading or unreachable.
 */
import {
  ArrowUp,
  Bookmark,
  CalendarClock,
  Check,
  CircleAlert,
  CircleDot,
  Clock,
  Coffee,
  FilterX,
  MessagesSquare,
  Pause,
  ShieldAlert,
  SlidersHorizontal,
  Tag,
  Timer,
  UserPlus,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";

import { bulk } from "./Dialogs.tsx";
import { useDeskI18n, type DeskKey } from "./i18n.tsx";
import { DESK_STATES, FILTER_KEYS, PRIORITIES, QUEUE_TABS, type FilterKey, type Line, type QueueTab } from "./port.ts";
import {
  applyView,
  clearFilters,
  clearSelection,
  getPort,
  isUnread,
  loadMore,
  openDialog,
  openTicket,
  removeView,
  retry,
  runBulk,
  selectPage,
  setCursor,
  setFilter,
  setTab,
  showNew,
  showToast,
  toggleFilters,
  toggleSelect,
  useDesk,
} from "./store.ts";
import { ticketName } from "./ticket-read.ts";
import { chipOf, refusedWhy, STATE_TONE, type ChipIcon } from "./words.ts";

const CHIP_ICON: Record<ChipIcon, ReactNode> = {
  missed: <CircleAlert size={12} aria-hidden />,
  paused: <Pause size={12} aria-hidden />,
  risk: <Timer size={12} aria-hidden />,
  clock: <Clock size={12} aria-hidden />,
  due: <CalendarClock size={12} aria-hidden />,
  chat: <MessagesSquare size={12} aria-hidden />,
  none: <Check size={12} aria-hidden />,
};

function useNames() {
  const setup = useDesk((s) => s.setup);
  const { t } = useDeskI18n();
  const find = (list: { id: string; name: string }[] | undefined, id: string) => list?.find((x) => x.id === id)?.name ?? id;
  return {
    agent: (id: string | null) => (id === null ? null : (setup?.agents.find((a) => a.id === id) ?? null)),
    value: (key: FilterKey, v: string): string => {
      switch (key) {
        case "inbox":
          return find(setup?.inboxes, v);
        case "team":
          return find(setup?.teams, v);
        case "assignee":
          return v === "none" ? t("fNobody") : find(setup?.agents, v);
        case "state":
          return t(`st_${v}` as DeskKey);
        case "priority":
          return t(`pr_${v}` as DeskKey);
        case "topic":
          return find(setup?.topics, v);
        case "tag":
          return find(setup?.tags, v);
        case "product":
          return find(setup?.products, v);
      }
    },
  };
}

export function Queue(): ReactNode {
  const i18n = useDeskI18n();
  const { t } = i18n;
  const s = useDesk();
  const names = useNames();
  const filtersBtn = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(s.filtersOpen);
  // Focus goes back to the Filters button when its panel closes.
  useEffect(() => {
    if (wasOpen.current && !s.filtersOpen) filtersBtn.current?.focus();
    wasOpen.current = s.filtersOpen;
  }, [s.filtersOpen]);

  const counted = s.status === "ready" && s.counts !== null;
  const active = FILTER_KEYS.filter((k) => s.filters[k] !== undefined);
  const view = s.views.find((v) => v.id === s.activeView) ?? null;
  const tabs = QUEUE_TABS.filter((tab) => tab !== "unconfirmed" || (s.counts?.unconfirmed ?? 0) > 0 || s.tab === "unconfirmed");
  const doneState = s.filters.state === "solved" || s.filters.state === "closed";

  return (
    <div className="q">
      <div className="q-head">
        <div role="tablist" aria-label={t("tabsLabel")} className="q-tabs">
          {tabs.map((tab) => (
            <QueueTabButton key={tab} tab={tab} on={s.tab === tab && !doneState} count={counted ? s.counts![tab] : null} />
          ))}
        </div>
        {view !== null && (
          <span className="q-saved">
            <Bookmark size={14} aria-hidden />
            {view.name}
          </span>
        )}
        <button ref={filtersBtn} type="button" className="q-filters-btn" aria-expanded={s.filtersOpen} aria-controls="q-panel" onClick={toggleFilters}>
          <SlidersHorizontal size={15} aria-hidden />
          {t("filters")}
          {active.length > 0 && <span className="n">{i18n.number(active.length)}</span>}
        </button>
      </div>

      {s.filtersOpen && <FilterPanel />}

      {active.length > 0 && (
        <div className="q-chips">
          {active.map((key) => (
            <span key={key} className="q-chip">
              {t(`f_${key}` as DeskKey)}: {names.value(key, s.filters[key]!)}
              <button type="button" aria-label={t("removeFilter", { f: t(`f_${key}` as DeskKey) })} onClick={() => setFilter(key, null)}>
                <X size={14} aria-hidden />
              </button>
            </span>
          ))}
        </div>
      )}

      <div className="q-body">
        {s.liveNew > 0 && s.status === "ready" && (
          <div className="q-live" role="status">
            <div className="q-live-new">
              <ArrowUp size={14} aria-hidden />
              {t("newTickets", {}, s.liveNew)}
              <button type="button" onClick={showNew}>
                {t("showThem")}
              </button>
            </div>
          </div>
        )}
        {s.liveBack && s.status === "ready" && s.liveNew === 0 && (
          <div className="q-live" role="status">
            <div className="q-live-back">
              <Wifi size={14} aria-hidden />
              {t("reconnected")}
            </div>
          </div>
        )}

        {s.status === "ready" && s.lines.length > 0 && <Lines lines={s.lines} />}
        {s.status === "ready" && s.next !== null && (
          <div className="q-more">
            <button type="button" className="q-plain" onClick={() => void loadMore()}>
              {t("loadMore")}
            </button>
          </div>
        )}

        {s.status === "loading" && (
          <div role="status" aria-label={t("loading")}>
            {[1, 2, 3, 4, 5, 6, 7].map((n) => (
              <div key={n} className="q-skel-row" aria-hidden>
                <span className="skel box" />
                <span className="skel lines">
                  <span className="skel l1" />
                  <span className="skel l2" />
                </span>
                <span className="skel pill" />
              </div>
            ))}
          </div>
        )}

        {s.status === "offline" && (
          <div role="alert" className="q-empty near">
            <span className="q-empty-icon tone-danger">
              <WifiOff size={22} aria-hidden />
            </span>
            <h2>{t("offline")}</h2>
            <p>{t("offlineText")}</p>
            <button type="button" onClick={retry}>
              {t("retry")}
            </button>
          </div>
        )}

        {s.status === "ready" && s.lines.length === 0 && active.length === 0 && (
          <div className="q-empty">
            <span className="q-empty-icon big tone-pos">
              <Coffee size={24} aria-hidden />
            </span>
            <h2 className="big">{t("caughtTitle")}</h2>
            <p>{t("caughtText")}</p>
          </div>
        )}
        {s.status === "ready" && s.lines.length === 0 && active.length > 0 && (
          <div className="q-empty">
            <span className="q-empty-icon tone-neutral">
              <FilterX size={22} aria-hidden />
            </span>
            <h2>{t("noResTitle")}</h2>
            <p>{t("noResText")}</p>
            <button type="button" onClick={clearFilters}>
              {t("clearFilters")}
            </button>
          </div>
        )}
      </div>

      {s.selected.length > 0 && <BulkBar />}
    </div>
  );
}

function QueueTabButton({ tab, on, count }: { tab: QueueTab; on: boolean; count: number | null }): ReactNode {
  const { t, number } = useDeskI18n();
  return (
    <button
      type="button"
      role="tab"
      aria-selected={on}
      className={tab === "unconfirmed" ? "q-tab waiting" : "q-tab"}
      title={tab === "unconfirmed" ? t("tabUnconfirmedTip") : undefined}
      onClick={() => {
        if (useDesk.getState().filters.state === "solved" || useDesk.getState().filters.state === "closed") setFilter("state", null);
        setTab(tab);
      }}
    >
      {t(`tab_${tab}` as DeskKey)}
      {count !== null && <span className="n">{number(count)}</span>}
    </button>
  );
}

function FilterPanel(): ReactNode {
  const { t } = useDeskI18n();
  const s = useDesk();
  const setup = s.setup;
  const me = s.me;
  // An agent filters by their own teams and the people in them; a desk admin with no team, by every one.
  const teams = (setup?.teams ?? []).filter((team) => me === null || me.teams.length === 0 || me.teams.includes(team.id));
  const people = (setup?.agents ?? []).filter((a) => me === null || me.teams.length === 0 || a.teams.some((team) => me.teams.includes(team)));
  const options: Record<FilterKey, [string, string][]> = {
    inbox: (setup?.inboxes ?? []).map((x) => [x.id, x.name]),
    team: teams.map((x) => [x.id, x.name]),
    assignee: [["none", t("fNobody")], ...people.map((a): [string, string] => [a.id, a.name])],
    // The state filter asks the server for that state: Solved and Closed are found too.
    state: DESK_STATES.map((st) => [st, t(`st_${st}` as DeskKey)]),
    priority: PRIORITIES.map((p) => [p, t(`pr_${p}` as DeskKey)]),
    topic: (setup?.topics ?? []).map((x) => [x.id, x.name]),
    tag: (setup?.tags ?? []).map((x) => [x.id, x.name]),
    product: (setup?.products ?? []).map((x) => [x.id, x.name]),
  };
  return (
    <div id="q-panel" className="q-panel">
      {FILTER_KEYS.map((key) => (
        <label key={key} className="q-field">
          {t(`f_${key}` as DeskKey)}
          <select value={s.filters[key] ?? ""} onChange={(e) => setFilter(key, e.target.value)}>
            <option value="">{t("fAny")}</option>
            {options[key].map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </label>
      ))}
      <div className="q-views">
        <span className="q-views-label">{t("savedViews")}</span>
        {s.views.map((view) => (
          <span key={view.id} className="q-view" data-on={s.activeView === view.id}>
            <button type="button" aria-pressed={s.activeView === view.id} onClick={() => applyView(view)}>
              <Bookmark size={14} aria-hidden />
              {view.name}
            </button>
            <button
              type="button"
              className="x"
              aria-label={t("removeView", { name: view.name })}
              onClick={() => void removeView(view.id).then((ok) => ok && showToast(t("viewRemoved", { name: view.name })))}
            >
              <X size={13} aria-hidden />
            </button>
          </span>
        ))}
        <span className="q-spacer" />
        <button type="button" className="q-link" onClick={clearFilters}>
          {t("clearFilters")}
        </button>
        <button type="button" className="q-plain" onClick={() => openDialog({ kind: "saveView" })}>
          {t("saveView")}
        </button>
      </div>
    </div>
  );
}

function Lines({ lines }: { lines: Line[] }): ReactNode {
  const i18n = useDeskI18n();
  const { t } = i18n;
  const s = useDesk();
  const all = lines.length > 0 && lines.every((l) => s.selected.includes(l.id));
  return (
    <>
      <table className="q-table">
        <caption className="sr">{t("queueTitle")}</caption>
        <thead>
          <tr>
            <th scope="col" className="c-pick">
              <input type="checkbox" className="pick" checked={all} aria-label={t("selectPage")} onChange={(e) => selectPage(e.target.checked)} />
            </th>
            <th scope="col" className="c-prio">
              <span className="sr">{t("f_priority")}</span>
            </th>
            <th scope="col">{t("colSubject")}</th>
            <th scope="col" className="c-state">
              {t("colState")}
            </th>
            <th scope="col" className="c-target">
              {t("colTarget")}
            </th>
            <th scope="col" className="c-who">
              <span className="sr">{t("colAssignee")}</span>
            </th>
            <th scope="col" className="c-opened">
              {t("colOpened")}
            </th>
          </tr>
        </thead>
        <tbody>
          {lines.map((line, index) => (
            <Row key={line.id} line={line} index={index} />
          ))}
        </tbody>
      </table>
      <ul className="q-cards">
        {lines.map((line, index) => (
          <Card key={line.id} line={line} index={index} />
        ))}
      </ul>
    </>
  );
}

function useLine(line: Line) {
  const i18n = useDeskI18n();
  const selected = useDesk((s) => s.selected.includes(line.id));
  // Read so the line draws again once it is opened (its dot goes).
  useDesk((s) => s.seen[line.id]);
  return { i18n, selected, unread: isUnread(line), opened: i18n.opened(line.createdAt, getPort().now()) };
}

function TargetChip({ line }: { line: Line }): ReactNode {
  const i18n = useDeskI18n();
  const chip = chipOf(line, i18n);
  const id = useId();
  return (
    <span className="chip-wrap">
      <span className={`chip tone-${chip.tone}`} tabIndex={0} aria-describedby={id}>
        {CHIP_ICON[chip.icon]}
        {chip.label}
      </span>
      <span role="tooltip" id={id} className="chip-why">
        {chip.why}
      </span>
    </span>
  );
}

function Who({ line, small = false }: { line: Line; small?: boolean }): ReactNode {
  const { t } = useDeskI18n();
  const names = useNames();
  const who = names.agent(line.assigneeId);
  const label = who === null ? t("unassigned") : t("assignedTo", { name: who.name });
  return (
    <span className={`who${small ? " s24" : ""}${who === null ? " none" : ""}`} data-tint={who === null ? undefined : who.tint} title={label} role="img" aria-label={label}>
      {who?.initials ?? ""}
    </span>
  );
}

function Row({ line, index }: { line: Line; index: number }): ReactNode {
  const { i18n, selected, unread, opened } = useLine(line);
  const { t } = i18n;
  const cursor = useDesk((s) => s.cursor === index);
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (cursor && document.activeElement?.closest(".q-table") !== null && document.activeElement !== ref.current) ref.current?.focus({ preventScroll: false });
  }, [cursor]);
  return (
    <tr className="q-row" data-selected={selected} data-cursor={cursor}>
      <td>
        <input type="checkbox" className="pick" checked={selected} aria-label={t("selectRow", { code: line.code })} onChange={() => toggleSelect(line.id)} />
      </td>
      <td>
        <span className={`prio prio-${line.priority}`} title={t("prioLabel", { p: t(`pr_${line.priority}`) })} role="img" aria-label={t("prioLabel", { p: t(`pr_${line.priority}`) })} />
      </td>
      <td>
        <button ref={ref} type="button" id={`row-${String(index)}`} className="q-open" onFocus={() => setCursor(index)} onClick={() => openTicket(line)}>
          <span className="q-line1">
            {unread && <span className="unread" title={t("unreadTip")} role="img" aria-label={t("unreadTip")} />}
            <span className="q-subject" dir="auto">
              {line.subject}
            </span>
            <span className="q-code">{line.code}</span>
          </span>
          <span className="q-line2" dir="auto">
            <span className="q-name">{ticketName(line.name, line.erased, t)}</span> · {line.snippet}
          </span>
        </button>
      </td>
      <td>
        <span className={`pill tone-${STATE_TONE[line.state]}`}>{t(`st_${line.state}`)}</span>
      </td>
      <td>
        <TargetChip line={line} />
      </td>
      <td>
        <Who line={line} />
      </td>
      <td>
        <span className="q-opened">{opened}</span>
      </td>
    </tr>
  );
}

function Card({ line, index }: { line: Line; index: number }): ReactNode {
  const { i18n, selected, unread, opened } = useLine(line);
  const { t } = i18n;
  return (
    <li className="q-card" data-selected={selected}>
      <label>
        <input type="checkbox" className="pick" checked={selected} aria-label={t("selectRow", { code: line.code })} onChange={() => toggleSelect(line.id)} />
      </label>
      <button type="button" className="q-open" onFocus={() => setCursor(index)} onClick={() => openTicket(line)}>
        <span className="q-line1">
          <span className={`prio prio-${line.priority}`} role="img" aria-label={t("prioLabel", { p: t(`pr_${line.priority}`) })} />
          <span className="q-subject" dir="auto">
            {line.subject}
          </span>
          {unread && <span className="unread" role="img" aria-label={t("unreadTip")} />}
        </span>
        <span className="q-card-meta">
          <span className="mono">{line.code}</span> · <span dir="auto">{ticketName(line.name, line.erased, t)}</span> · <span className="mono">{opened}</span>
        </span>
        <span className="q-card-tags">
          <span className={`pill tone-${STATE_TONE[line.state]}`}>{t(`st_${line.state}`)}</span>
          <TargetChip line={line} />
          <Who line={line} small />
        </span>
      </button>
    </li>
  );
}

function BulkBar(): ReactNode {
  const { t } = useDeskI18n();
  const s = useDesk();
  const n = s.selected.length;
  const canAssign = s.me?.rights.assign === true;
  const canRelease = s.me?.rights.release === true;
  const canTake = !canAssign && s.me?.agentId !== null && s.me?.works === true;
  return (
    <div role="toolbar" aria-label={t("bulkBar")} className="q-bulk">
      <span className="q-bulk-count" aria-live="polite">
        {t("nSelected", {}, n)}
      </span>
      {canAssign && (
        <button type="button" onClick={() => openDialog({ kind: "assign" })}>
          <UserPlus size={15} aria-hidden />
          {t("bAssign")}
        </button>
      )}
      {canTake && (
        <button type="button" onClick={() => openDialog({ kind: "assign" })}>
          <UserPlus size={15} aria-hidden />
          {t("bTake")}
        </button>
      )}
      <button type="button" onClick={() => openDialog({ kind: "state" })}>
        <CircleDot size={15} aria-hidden />
        {t("bState")}
      </button>
      <button type="button" onClick={() => openDialog({ kind: "tag" })}>
        <Tag size={15} aria-hidden />
        {t("bTag")}
      </button>
      <button
        type="button"
        onClick={() =>
          void bulk(
            { kind: "spam" },
            (done) => t("toastBulkSpam", {}, done),
            t,
            // Undo is Not spam, which only a person who may let held mail in can say.
            canRelease
              ? (ids) =>
                  void runBulk({ kind: "not_spam", always: false }, ids).then((back) => {
                    if (back.lost) showToast(t("bulkLost"));
                    else if (back.done > 0) showToast(t("toastBulkNotSpam", {}, back.done));
                    else if (back.refused.length > 0) showToast(t("refusedLine", { why: refusedWhy(back.refused[0]!.code, back.refused[0]!.outcome, t) }));
                  })
              : undefined,
          )
        }
      >
        <ShieldAlert size={15} aria-hidden />
        {t("bSpam")}
      </button>
      <button type="button" className="x" aria-label={t("clearSel")} onClick={clearSelection}>
        <X size={16} aria-hidden />
      </button>
    </div>
  );
}

