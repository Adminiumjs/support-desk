/**
 * TARGETS AND HOURS: how long each priority may wait, the hours the clocks
 * count in and the days they skip, how one clock was worked out, the service
 * status customers read, the people and their teams, and the desk's own
 * settings (Desk settings stays the last tab).
 *
 * Everything here is the desk admin's. A clock's working-out is read by
 * anybody who reaches the ticket: the ticket's rail links to it.
 */
import { CalendarOff, Check, Clock, Info, Pause, Pencil, Play, Plus, Timer, Trash2, Users, X } from "lucide-react";
import { legalNeedLines } from "@adminiumjs/legal-kit";
import { useEffect, useMemo, useState, type ReactNode } from "react";

import { ArticleBlocks } from "../help/article-blocks.tsx";
import { articleBlocks } from "../help/markdown.ts";

import { AreaField, Blocks, Btn, Callout, Form, List, Mono, Pill, RadioField, Row, SelectField, SubTabs, Table, TextField, TimeField, ToggleField, DateField, Two } from "./blocks.tsx";
import { Frame } from "./Dialogs.tsx";
import { useDeskI18n, type DeskI18n } from "./i18n.tsx";
import { Wait } from "./Inboxes.tsx";
import { LookPane } from "./Look.tsx";
import type { ComponentState, DeskSettings, IncidentState, PersonRow, SettingsPatch, TargetRow, Weekday } from "./setup-port.ts";
import { setHeading } from "./records-store.ts";
import { getSetup } from "./setup-store.ts";
import { go, showToast, useDesk } from "./store.ts";
import { readOf, useRead } from "./use-read.ts";
import type { DeskState } from "./port.ts";

const toTargets = (...path: string[]) => go(path.length === 0 ? { screen: "section", section: "targets" } : { screen: "section", section: "targets", path });
const WEEKDAYS: readonly Weekday[] = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const DESK_STATES: readonly DeskState[] = ["new", "open", "waiting", "on_hold", "solved", "closed"];

export function TargetsSection({ path }: { path: string[] }): ReactNode {
  const { t } = useDeskI18n();
  const me = useDesk((s) => s.me);
  const [first, second, third] = path;
  // A clock's working-out is anybody's who reaches the ticket; the rest of the section is the desk admin's.
  if (first === "clock" && second !== undefined) return <ClockExplain code={second} clock={third === "next" || third === "resolution" ? third : "first"} />;
  if (me === null) return <Wait read={{ state: "loading" }} again={() => undefined} />;
  if (me.rights.settings !== true) return <Wait read={{ state: "refused", code: "FORBIDDEN" }} again={() => undefined} />;
  const current = first === "hours" ? "h" : first === "status" ? "st" : first === "people" ? "p" : first === "settings" ? "s" : "t";
  return (
    <>
      <SubTabs
        label={t("navTargets")}
        current={current}
        tabs={[
          { key: "t", label: t("tabTargets"), onClick: () => toTargets() },
          { key: "h", label: t("tabHours"), onClick: () => toTargets("hours") },
          { key: "st", label: t("tabStatus"), onClick: () => toTargets("status") },
          { key: "p", label: t("tabPeople"), onClick: () => toTargets("people") },
          { key: "s", label: t("tabSettings"), onClick: () => toTargets("settings") },
        ]}
      />
      {current === "h" ? <Hours /> : current === "st" ? <Status /> : current === "p" ? <People /> : current === "s" ? <Settings /> : <Targets />}
    </>
  );
}

/** Minutes as hours and minutes to type: "4:30", "0:45". */
export const hmOf = (n: number): string => `${String(Math.floor(n / 60))}:${String(n % 60).padStart(2, "0")}`;
/** "4:30", "4" or "4h 30m" back to minutes; null when it isn't a whole, positive time. */
export function minutesOf(text: string): number | null {
  const s = text.trim();
  const colon = /^(\d{1,4}):([0-5]\d)$/.exec(s);
  const plain = /^(\d{1,4})$/.exec(s);
  const words = /^(?:(\d{1,4})\s*h)?\s*(?:(\d{1,2})\s*m(?:in)?)?$/i.exec(s);
  const n = colon !== null ? Number(colon[1]) * 60 + Number(colon[2]) : plain !== null ? Number(plain[1]) * 60 : words !== null && s !== "" ? Number(words[1] ?? 0) * 60 + Number(words[2] ?? 0) : null;
  return n === null || n <= 0 || (words !== null && colon === null && plain === null && Number(words[2] ?? 0) > 59) ? null : n;
}

// ── targets ─────────────────────────────────────────────────────────────

function Targets(): ReactNode {
  const i18n = useDeskI18n();
  const { t } = i18n;
  const { read, again, set } = useRead(() => Promise.all([getSetup().targets(), getSetup().settings(), getSetup().hoursSets()]), []);
  const [edit, setEdit] = useState<Record<string, string> | null>(null);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const hoursName = read.state === "ready" ? (read.data[2][0]?.name ?? "") : "";
  useEffect(() => {
    setHeading(t("tgTitle"), hoursName === "" ? "" : t("tgSub", { hours: hoursName }));
  }, [t, hoursName]);
  if (read.state !== "ready") return <Wait read={read} again={again} />;
  const [targets, settings, sets] = read.data;
  const KINDS = ["first", "next", "resolution"] as const;
  const keyOf = (r: TargetRow, k: (typeof KINDS)[number]) => `${r.priority}_${k}`;
  const start = () => setEdit(Object.fromEntries(targets.flatMap((r) => KINDS.map((k) => [keyOf(r, k), hmOf(r[k])]))));
  const bad = edit === null ? [] : Object.entries(edit).filter(([, v]) => minutesOf(v) === null);
  const save = () => {
    setTried(true);
    if (edit === null) return;
    if (bad.length > 0) {
      useDesk.setState({ said: t("minutesErr") });
      return;
    }
    const next = targets.map((r) => ({ ...r, first: minutesOf(edit[keyOf(r, "first")]!)!, next: minutesOf(edit[keyOf(r, "next")]!)!, resolution: minutesOf(edit[keyOf(r, "resolution")]!)! }));
    setBusy(true);
    getSetup()
      .saveTargets(next)
      .then(
        () => {
          setBusy(false);
          setEdit(null);
          setTried(false);
          set([next, settings, sets]);
          showToast(t("saved"));
        },
        (e: unknown) => {
          setBusy(false);
          showToast(readOf(e).state === "refused" ? t("setupRefused") : t("saveLost"));
        },
      );
  };
  return (
    <Blocks>
      <Table
        label={t("tgTitle")}
        actions={[edit === null ? { label: t("edit"), icon: Pencil, onClick: start } : { label: t("cancel"), icon: X, onClick: () => setEdit(null) }]}
        columns={[{ label: t("d_priority") }, { label: t("clk_first"), width: "150px" }, { label: t("clk_next"), width: "150px" }, { label: t("clk_resolution"), width: "150px" }]}
        rows={targets.map((r) => ({ key: r.id, cells: [<Two key="p" strong text={t(`pr_${r.priority}`)} />, <Mono key="f">{i18n.minutes(r.first)}</Mono>, <Mono key="n">{i18n.minutes(r.next)}</Mono>, <Mono key="r">{i18n.minutes(r.resolution)}</Mono>] }))}
      />
      {edit !== null && (
        <Form title={t("editTargetsTitle")} sub={t("minutesHint")} actions={[{ label: t("cancel"), onClick: () => setEdit(null) }, { label: t("save"), primary: true, onClick: save, disabled: busy }]} onSubmit={save}>
          <div className="bk-grid3">
            {targets.flatMap((r) =>
              KINDS.map((k) => {
                const key = keyOf(r, k);
                const v = edit[key] ?? "";
                const n = minutesOf(v);
                return <TextField key={key} label={`${t(`pr_${r.priority}`)} · ${t(`clk_${k}`)}`} value={v} mono onChange={(x) => setEdit({ ...edit, [key]: x })} hint={n === null ? undefined : i18n.minutes(n)} error={tried && n === null ? t("minutesErr") : ""} />;
              }),
            )}
          </div>
        </Form>
      )}
      <List title={t("pauseRules")}>
        <Row icon={Pause} title={t("pr1", { st: t("st_waiting") })} />
        <Row icon={Play} title={t("pr2", { st: t("st_on_hold") })} />
        <Row icon={Check} title={t("pr3")} />
        <Row icon={Clock} title={t("pr4", { hours: sets[0]?.name ?? "" })} />
        <Row icon={Timer} title={t("pr5", { n: i18n.number(settings.atRiskShare) })} />
        <Row icon={Info} title={t("prPrivacy")} />
        <Row icon={Info} title={t("prGuest")} />
      </List>
    </Blocks>
  );
}

// ── hours and closed days ───────────────────────────────────────────────

const PAGE = 10;
const okTime = (s: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
/** Whether any two of a day's spans share a minute. */
export function spansOverlap(spans: { starts: string; ends: string }[]): boolean {
  const sorted = [...spans].sort((a, b) => a.starts.localeCompare(b.starts));
  return sorted.some((s, i) => i > 0 && s.starts < (sorted[i - 1]?.ends ?? ""));
}
/** A new span for a day: an hour after the last one closes, for two hours, or the morning when it has none. */
export function nextSpan(spans: { starts: string; ends: string }[]): { starts: string; ends: string } {
  const last = [...spans].filter((s) => okTime(s.ends)).sort((a, b) => a.ends.localeCompare(b.ends)).at(-1);
  if (last === undefined) return { starts: "09:00", ends: "17:00" };
  const [h = 0, m = 0] = last.ends.split(":").map(Number);
  const at = (n: number) => `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;
  const from = Math.min(h * 60 + m + 60, 22 * 60);
  return { starts: at(from), ends: at(Math.min(from + 120, 23 * 60 + 55)) };
}

/** "Fri 25 Dec 2026": the weekday and the month always shown. */
const longDate = (day: string, i18n: DeskI18n): string => new Intl.DateTimeFormat(i18n.locale === "ar-EG" ? "ar-EG-u-nu-latn" : i18n.locale, { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${day}T12:00:00Z`));

function Hours(): ReactNode {
  const i18n = useDeskI18n();
  const { t } = i18n;
  const sets = useRead(() => getSetup().hoursSets(), []);
  const [chosen, setChosen] = useState<string | null>(null);
  const hoursId = chosen ?? (sets.read.state === "ready" ? (sets.read.data[0]?.id ?? null) : null);
  if (sets.read.state !== "ready") return <Wait read={sets.read} again={sets.again} />;
  if (hoursId === null) return <Wait read={{ state: "missing" }} again={sets.again} />;
  const teams = useDesk.getState().setup?.teams ?? [];
  return (
    <Blocks>
      {sets.read.data.length > 1 && (
        <Form span="full">
          <SelectField
            label={t("hSet")}
            value={hoursId}
            onChange={setChosen}
            options={sets.read.data.map((h) => ({ value: h.id, label: h.teams.length === 0 ? t("hSetNoTeam", { name: h.name }) : t("hSetTeams", { name: h.name, teams: h.teams.map((x) => teams.find((y) => y.id === x)?.name ?? x).join(", ") }) }))}
          />
        </Form>
      )}
      <HoursOf key={hoursId} hoursId={hoursId} />
    </Blocks>
  );
}

function HoursOf({ hoursId }: { hoursId: string }): ReactNode {
  const i18n = useDeskI18n();
  const { t } = i18n;
  const { read, again, set } = useRead(() => Promise.all([getSetup().hours(hoursId), getSetup().closedDays(hoursId), getSetup().holidayCalendars()]), [hoursId]);
  const [day, setDay] = useState<{ day: Weekday; closed: boolean; spans: { starts: string; ends: string }[] } | null>(null);
  const [dayTried, setDayTried] = useState(false);
  const [page, setPage] = useState(0);
  const [cd, setCd] = useState({ day: "", name: "" });
  const [cdTried, setCdTried] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (read.state === "ready") setHeading(t("hoursTitle"), t("hoursSub", { name: read.data[0].name, zone: read.data[0].zone }));
  }, [read, t]);
  if (read.state !== "ready") return <Wait read={read} again={again} />;
  const [hours, closed, addon] = read.data;
  const failed = (e: unknown) => {
    setBusy(false);
    showToast(readOf(e).state === "refused" ? t("setupRefused") : t("saveLost"));
  };

  const spanBad = (s: { starts: string; ends: string }) => !okTime(s.starts) || !okTime(s.ends) || s.starts >= s.ends;
  // Two spans of one day may touch but never overlap: a minute is counted once.
  const overlaps = day !== null && !day.closed && spansOverlap(day.spans);
  const dayBad = day !== null && !day.closed && (day.spans.length === 0 || day.spans.some(spanBad) || overlaps);
  const saveDay = () => {
    setDayTried(true);
    if (day === null) return;
    if (dayBad) {
      useDesk.setState({ said: overlaps ? t("spanOverlapErr") : t("timeErr") });
      return;
    }
    setBusy(true);
    const spans = day.closed ? [] : [...day.spans].sort((a, b) => a.starts.localeCompare(b.starts));
    getSetup()
      .saveDay(hoursId, day.day, spans)
      .then(() => {
        setBusy(false);
        setDay(null);
        setDayTried(false);
        set([{ ...hours, week: { ...hours.week, [day.day]: spans.map((s, i) => ({ id: `new-${String(i)}`, ...s })) } }, closed, addon]);
        showToast(t("saved"));
      }, failed);
  };
  const today = new Date().toISOString().slice(0, 10);
  const dateOk = /^\d{4}-\d{2}-\d{2}$/.test(cd.day) && !Number.isNaN(Date.parse(`${cd.day}T12:00:00Z`));
  const addClosed = () => {
    setCdTried(true);
    if (!dateOk || cd.name.trim() === "") {
      useDesk.setState({ said: !dateOk ? t("dateErr") : t("nameErr") });
      return;
    }
    setBusy(true);
    getSetup()
      .addClosedDay(hoursId, cd.day, cd.name)
      .then((row) => {
        setBusy(false);
        setCd({ day: "", name: "" });
        setCdTried(false);
        set([hours, { ...closed, lines: [...closed.lines, row].sort((a, b) => a.day.localeCompare(b.day)) }, addon]);
        showToast(t("closedAdded", { day: longDate(row.day, i18n) }));
      }, failed);
  };
  const remove = (id: string, day: string) => {
    setBusy(true);
    getSetup()
      .removeClosedDay(id)
      .then(() => {
        setBusy(false);
        set([hours, { ...closed, lines: closed.lines.filter((c) => c.id !== id) }, addon]);
        showToast(t("closedRemoved", { day: longDate(day, i18n) }));
      }, failed);
  };
  const pages = Math.max(1, Math.ceil(closed.lines.length / PAGE));
  const shown = closed.lines.slice(page * PAGE, page * PAGE + PAGE);
  return (
    <>
      <Table
        title={t("hWeek")}
        label={t("hWeek")}
        span="half"
        columns={[{ label: t("hDay"), width: "130px" }, { label: t("hOpen") }, { label: "", width: "100px", end: true }]}
        rows={WEEKDAYS.map((d) => ({
          key: d,
          cells: [
            <Two key="d" strong text={t(`day_${d}`)} />,
            hours.week[d].length === 0 ? <Pill key="o" tone="neutral">{t("closed")}</Pill> : <Mono key="o">{hours.week[d].map((s) => `${s.starts}–${s.ends}`).join(", ")}</Mono>,
            <Btn key="e" small a={{ label: t("edit"), name: t("editOf", { name: t(`day_${d}`) }), icon: Pencil, onClick: () => setDay({ day: d, closed: hours.week[d].length === 0, spans: hours.week[d].length === 0 ? [{ starts: "09:00", ends: "17:00" }] : hours.week[d].map((s) => ({ starts: s.starts, ends: s.ends })) }) }} />,
          ],
        }))}
      />
      {day !== null && (
        <Form
          title={t("editDayTitle", { day: t(`day_${day.day}`) })}
          span="half"
          actions={[
            ...(day.closed ? [] : [{ label: t("addSpan"), icon: Plus, onClick: () => setDay({ ...day, spans: [...day.spans, nextSpan(day.spans)] }) }]),
            { label: t("cancel"), onClick: () => setDay(null) },
            { label: t("save"), primary: true, onClick: saveDay, disabled: busy },
          ]}
          onSubmit={saveDay}
        >
          <ToggleField label={t("closed")} on={day.closed} onChange={(on) => setDay({ ...day, closed: on })} />
          {!day.closed &&
            day.spans.map((s, i) => (
              <div key={i} className="bk-span">
                <TimeField label={t("dayOpen")} hint={t("timeHint")} value={s.starts} onChange={(v) => setDay({ ...day, spans: day.spans.map((x, j) => (j === i ? { ...x, starts: v } : x)) })} error={dayTried && spanBad(s) ? t("timeErr") : ""} />
                <TimeField label={t("dayClose")} hint={t("timeHint")} error={dayTried && !spanBad(s) && overlaps ? t("spanOverlapErr") : ""} value={s.ends} onChange={(v) => setDay({ ...day, spans: day.spans.map((x, j) => (j === i ? { ...x, ends: v } : x)) })} />
                {day.spans.length > 1 && <Btn small a={{ label: t("removeSpan"), icon: X, onClick: () => setDay({ ...day, spans: day.spans.filter((_, j) => j !== i) }) }} />}
              </div>
            ))}
        </Form>
      )}
      {!addon && <Callout tone="neutral" icon={CalendarOff} title={t("noAddon")} text={t("noAddonText")} span="half" />}
      <Table
        title={t("hClosed")}
        label={t("hClosed")}
        span="half"
        columns={[{ label: t("hDate"), width: "150px" }, { label: t("hName") }, { label: t("hSource"), width: "170px" }]}
        rows={shown.map((c) => ({
          key: c.id,
          cells: [
            <Mono key="d">{longDate(c.day, i18n)}</Mono>,
            <Two key="n" text={c.name} />,
            // A typed day can be taken back where its source is named; a calendar's day comes back with the calendar.
            <span key="s" className="bk-stack">
              <Pill tone={c.source === "holiday-calendars" ? "info" : "neutral"}>{c.source === "holiday-calendars" ? t("srcAddon") : t("srcTyped")}</Pill>
              {c.source === "typed" && <Btn small a={{ label: t("remove"), name: t("removeOf", { name: c.name }), icon: Trash2, onClick: () => remove(c.id, c.day), disabled: busy }} />}
            </span>,
          ],
        }))}
        foot={
          closed.lines.length === 0 ? (
            t("hClosedNone")
          ) : (
            <>
              <span>{t("pageOf", { n: i18n.number(page + 1), of: i18n.number(pages) })}</span>
              <span className="bk-pager">
                <Btn small a={{ label: t("previous"), disabled: page === 0, onClick: () => setPage(page - 1) }} />
                <Btn small a={{ label: t("next"), disabled: page >= pages - 1, onClick: () => setPage(page + 1) }} />
              </span>
              {closed.more && <span>{t("hClosedMore")}</span>}
            </>
          )
        }
      />
      <Form title={t("hAdd")} span="half" actions={[{ label: t("hAddBtn"), primary: true, onClick: addClosed, disabled: busy }]} onSubmit={addClosed}>
        <DateField label={t("hDate")} value={cd.day} min={today} onChange={(v) => setCd({ ...cd, day: v })} error={cdTried && !dateOk ? t("dateErr") : ""} hint={dateOk ? longDate(cd.day, i18n) : undefined} />
        <TextField label={t("hName")} value={cd.name} onChange={(v) => setCd({ ...cd, name: v })} error={cdTried && cd.name.trim() === "" ? t("nameErr") : ""} />
      </Form>
    </>
  );
}

// ── how a clock was worked out ──────────────────────────────────────────

function ClockExplain({ code, clock }: { code: string; clock: "first" | "next" | "resolution" }): ReactNode {
  const i18n = useDeskI18n();
  const { t } = i18n;
  const { read, again } = useRead(() => getSetup().explainClock(code, clock), [code, clock]);
  useEffect(() => {
    if (read.state === "ready" && read.data !== null) setHeading(t("clockTitle"), t("clockSub", { code: read.data.code, subject: read.data.subject }));
    else setHeading(t("clockTitle"), code);
  }, [read, t, code]);
  if (read.state !== "ready") return <Wait read={read} again={again} />;
  const c = read.data;
  if (c === null) return <Wait read={{ state: "missing" }} again={again} />;
  const back = { label: t("backToTicket", { code: c.code }), onClick: () => go({ screen: "ticket", code: c.code, id: c.code }) };
  const tabs = (["first", "next", "resolution"] as const).map((k) => ({ key: k, label: t(`clk_${k}`), onClick: () => toTargets("clock", c.code, k) }));
  const sum = c.days.filter((d) => d.minutes > 0).map((d) => `${i18n.day(`${d.day}T12:00:00Z`)} ${i18n.number(d.minutes)}`);
  return (
    <>
      <SubTabs label={t("clockTitle")} current={clock} tabs={tabs} />
      <Blocks>
        {c.basis === "calendar" ? (
          <Callout tone="neutral" icon={Info} title={t("clockCalendar")} text={t("clockCalendarText", { used: i18n.minutes(c.used), target: i18n.minutes(c.target) })} actions={[back]} />
        ) : (
          <Table
            title={t(`clk_${clock}`)}
            label={t(`clk_${clock}`)}
            columns={[{ label: t("hDay"), width: "130px" }, { label: t("hOpen") }, { label: t("clockSpan"), width: "150px" }, { label: t("bizMin"), width: "100px", end: true }]}
            rows={c.days.map((d) => ({
              key: d.day,
              cells: [
                <Mono key="d">{i18n.day(`${d.day}T12:00:00Z`)}</Mono>,
                <Two key="o" text={d.closedName !== null ? t("closedDay", { name: d.closedName }) : d.open.length === 0 ? t("closed") : d.open.join(", ")} />,
                <Mono key="c">{d.counted.length === 0 ? t("noneCounted") : d.counted.join(", ")}</Mono>,
                <Mono key="m">{i18n.number(d.minutes)}</Mono>,
              ],
            }))}
            foot={t("clockSum", { parts: sum.length === 0 ? "0" : sum.join(" + "), sum: i18n.number(c.used), target: i18n.number(c.target) })}
          />
        )}
        <Callout tone={c.outcome === "missed" ? "danger" : c.outcome === "met" ? "pos" : "neutral"} icon={Clock} title={t(`clockOutcome_${c.outcome}`)} text={c.basis === "calendar" ? undefined : t("clockNote")} actions={c.basis === "calendar" ? [] : [back]} />
        {c.paused.length > 0 && (
          <List title={t("clockPaused")} hint={t("clockPausedHint")}>
            {c.paused.map((p) => (
              <Row key={p.from} icon={Pause} title={p.to === null ? t("pausedSince", { from: i18n.stamp(p.from) }) : t("pausedFromTo", { from: i18n.stamp(p.from), to: i18n.stamp(p.to) })} />
            ))}
          </List>
        )}
      </Blocks>
    </>
  );
}

// ── service status ──────────────────────────────────────────────────────

const COMPONENT_STATES: readonly ComponentState[] = ["working", "degraded", "outage", "maintenance"];
const UPDATE_STATES: readonly IncidentState[] = ["investigating", "identified", "monitoring", "resolved"];
const csTone = (s: ComponentState) => (s === "working" ? "pos" : s === "degraded" || s === "maintenance" ? "warn" : "danger");

function Status(): ReactNode {
  const i18n = useDeskI18n();
  const { t } = i18n;
  const { read, again } = useRead(() => getSetup().status(), []);
  const [pending, setPending] = useState<Record<string, ComponentState>>({});
  const [upd, setUpd] = useState<Record<string, { state: IncidentState; body: string }>>({});
  const [inc, setInc] = useState<{ title: string; componentId: string; impact: "degraded" | "outage" | "maintenance"; body: string } | null>(null);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setHeading(t("statTitle"), t("statSub"));
  }, [t]);
  if (read.state !== "ready") return <Wait read={read} again={again} />;
  const s = read.data;
  const failed = (e: unknown) => {
    setBusy(false);
    showToast(readOf(e).state === "refused" ? t("setupRefused") : t("saveLost"));
  };
  const changed = Object.entries(pending).filter(([id, st]) => s.components.find((c) => c.id === id)?.state !== st);
  const publishStates = () => {
    setBusy(true);
    getSetup()
      .setComponents(Object.fromEntries(changed))
      .then(() => {
        setBusy(false);
        setPending({});
        showToast(t("toastPublished"));
        again();
      }, failed);
  };
  const open = s.incidents.filter((i) => i.state !== "resolved");
  const post = (id: string) => {
    const u = upd[id];
    if (u === undefined) return;
    setBusy(true);
    getSetup()
      .postUpdate(id, u)
      .then(() => {
        setBusy(false);
        setUpd({ ...upd, [id]: { ...u, body: "" } });
        showToast(t("toastPublished"));
        again();
      }, failed);
  };
  const postNew = () => {
    setTried(true);
    if (inc === null || inc.title.trim() === "" || inc.body.trim() === "") return;
    setBusy(true);
    getSetup()
      .postIncident({ ...inc, componentId: inc.componentId === "" ? null : inc.componentId })
      .then(() => {
        setBusy(false);
        setInc(null);
        setTried(false);
        showToast(t("toastPublished"));
        again();
      }, failed);
  };
  return (
    <Blocks>
      <Callout
        tone={s.on ? "pos" : "neutral"}
        icon={s.on ? Check : Info}
        title={s.on ? t("statOn") : t("statOff")}
        text={s.on ? t("statOnText") : t("statOffText")}
        actions={[{ label: t("tabSettings"), onClick: () => toTargets("settings") }]}
      />
      <Table
        title={t("statComponents")}
        label={t("statComponents")}
        span="half"
        columns={[{ label: t("statComp") }, { label: t("d_state"), width: "190px" }]}
        rows={s.components.map((c) => {
          const now = pending[c.id] ?? c.state;
          return {
            key: c.id,
            cells: [
              <span key="n" className="bk-stack">
                <Two strong text={c.name} />
                <Pill tone={csTone(c.state)}>{t(`cs_${c.state}`)}</Pill>
              </span>,
              <SelectField key="s" quiet label={t("statStateOf", { name: c.name })} value={now} onChange={(v) => setPending({ ...pending, [c.id]: v as ComponentState })} options={COMPONENT_STATES.map((x) => ({ value: x, label: t(`cs_${x}`) }))} />,
            ],
          };
        })}
        foot={
          <>
            <span>{changed.length === 0 ? t("statNoChange") : t("statChanged", { n: i18n.number(changed.length) }, changed.length)}</span>
            <Btn a={{ label: t("publish"), primary: true, disabled: changed.length === 0 || busy, onClick: publishStates }} />
          </>
        }
      />
      {open.map((i) => {
        const u = upd[i.id] ?? { state: i.state, body: "" };
        return (
          <div key={i.id} className="bk-half bk-col">
            <List title={t("statIncident", { title: i.title })}>
              {i.updates.map((x) => (
                <Row key={x.id} icon={Info} title={i18n.stamp(x.postedAt)} sub={x.body} />
              ))}
            </List>
            <Form
              title={t("statUpdate")}
              actions={[{ label: t("publish"), primary: true, onClick: () => post(i.id), disabled: busy || (u.body.trim() === "" && u.state === i.state) }]}
              onSubmit={() => post(i.id)}
            >
              <SelectField label={t("d_state")} value={u.state} onChange={(v) => setUpd({ ...upd, [i.id]: { ...u, state: v as IncidentState } })} options={UPDATE_STATES.map((x) => ({ value: x, label: t(`is_${x}`) }))} />
              <AreaField label={t("statMsg")} value={u.body} onChange={(v) => setUpd({ ...upd, [i.id]: { ...u, body: v } })} hint={t("statMsgHint")} rows={3} />
            </Form>
          </div>
        );
      })}
      {inc === null ? (
        <Callout tone="neutral" icon={Plus} text={open.length === 0 ? t("statNoIncident") : t("statNewHint")} actions={[{ label: t("statNew"), icon: Plus, onClick: () => setInc({ title: "", componentId: s.components[0]?.id ?? "", impact: "degraded", body: "" }) }]} span="half" />
      ) : (
        <Form title={t("newIncTitle")} span="half" actions={[{ label: t("cancel"), onClick: () => setInc(null) }, { label: t("publish"), primary: true, onClick: postNew, disabled: busy }]} onSubmit={postNew}>
          <TextField label={t("incTitle")} value={inc.title} onChange={(v) => setInc({ ...inc, title: v })} error={tried && inc.title.trim() === "" ? t("nameErr") : ""} />
          <SelectField label={t("statComp")} value={inc.componentId} onChange={(v) => setInc({ ...inc, componentId: v })} options={s.components.map((c) => ({ value: c.id, label: c.name }))} />
          <RadioField label={t("incImpact")} value={inc.impact} onChange={(v) => setInc({ ...inc, impact: v as "degraded" | "outage" | "maintenance" })} options={(["degraded", "outage", "maintenance"] as const).map((x) => ({ value: x, label: t(`cs_${x}`) }))} />
          <AreaField label={t("incFirst")} value={inc.body} onChange={(v) => setInc({ ...inc, body: v })} hint={t("statMsgHint")} error={tried && inc.body.trim() === "" ? t("incFirstErr") : ""} rows={3} />
        </Form>
      )}
    </Blocks>
  );
}

// ── people ──────────────────────────────────────────────────────────────

function People(): ReactNode {
  const { t } = useDeskI18n();
  const { read, again } = useRead(() => getSetup().people(), []);
  const [editing, setEditing] = useState<PersonRow | null>(null);
  useEffect(() => {
    setHeading(t("peopleTitle"), t("peopleSub"));
  }, [t]);
  if (read.state !== "ready") return <Wait read={read} again={again} />;
  const { people, teams } = read.data;
  const teamName = (id: string) => teams.find((x) => x.id === id)?.name ?? id;
  return (
    <Blocks>
      <Table
        label={t("peopleTitle")}
        columns={[{ label: t("wlPerson") }, { label: t("peopleTeams") }, { label: "", width: "110px", end: true }]}
        rows={people.map((p) => ({
          key: p.agentId,
          cells: [
            <span key="n" className="bk-stack">
              <Two strong text={p.name} />
              {!p.active && <Pill tone="neutral">{t("inactive")}</Pill>}
            </span>,
            <Two key="t" text={p.teams.length === 0 ? t("peopleNoTeam") : p.teams.map((x) => (x.lead ? t("leadOf", { team: teamName(x.teamId) }) : teamName(x.teamId))).join(", ")} />,
            <Btn key="e" small a={{ label: t("edit"), name: t("editOf", { name: p.name }), icon: Pencil, onClick: () => setEditing(p) }} />,
          ],
        }))}
      />
      <Callout tone="neutral" icon={Users} text={t("peopleNote")} />
      {editing !== null && <PersonDialog person={editing} teams={teams} onClose={() => setEditing(null)} onSaved={again} />}
    </Blocks>
  );
}

function PersonDialog({ person, teams, onClose, onSaved }: { person: PersonRow; teams: { id: string; name: string }[]; onClose: () => void; onSaved: () => void }): ReactNode {
  const { t } = useDeskI18n();
  const [mine, setMine] = useState(person.teams);
  const [busy, setBusy] = useState(false);
  const save = () => {
    setBusy(true);
    getSetup()
      .setPerson(person.agentId, { teams: mine })
      .then(
        () => {
          showToast(t("saved"));
          onClose();
          onSaved();
        },
        (e: unknown) => {
          setBusy(false);
          showToast(readOf(e).state === "refused" ? t("setupRefused") : t("saveLost"));
        },
      );
  };
  return (
    <Frame title={t("personTitle", { name: person.name })} onClose={onClose}>
      {teams.map((team) => {
        const at = mine.find((x) => x.teamId === team.id);
        return (
          <fieldset key={team.id} className="bk-cond">
            <legend>{team.name}</legend>
            <ToggleField label={t("inTeam")} on={at !== undefined} onChange={(on) => setMine(on ? [...mine, { teamId: team.id, lead: false }] : mine.filter((x) => x.teamId !== team.id))} />
            <ToggleField label={t("leadsTeam")} on={at?.lead === true} disabled={at === undefined} onChange={(lead) => setMine(mine.map((x) => (x.teamId === team.id ? { ...x, lead } : x)))} />
          </fieldset>
        );
      })}
      <div className="dialog-actions">
        <Btn a={{ label: t("cancel"), onClick: onClose }} />
        <Btn a={{ label: t("save"), primary: true, onClick: save, disabled: busy }} />
      </div>
    </Frame>
  );
}

// ── desk settings ───────────────────────────────────────────────────────

/** Days as a whole number from 1 to 365; null otherwise. */
const daysOf = (s: string): number | null => (/^\d{1,3}$/.test(s.trim()) && Number(s) >= 1 && Number(s) <= 365 ? Number(s) : null);

function Settings(): ReactNode {
  const { t } = useDeskI18n();
  const { read, again, set } = useRead(() => Promise.all([getSetup().settings(), getSetup().worn(), getSetup().legalNeeds().catch(() => null)]), []);
  useEffect(() => {
    setHeading(t("setTitle"), t("setSub"));
  }, [t]);
  if (read.state !== "ready") return <Wait read={read} again={again} />;
  const [settings, worn, needs] = read.data;
  const saved = (next: DeskSettings) => set([next, worn, needs]);
  return (
    <Blocks>
      <StateNames settings={settings} onSaved={saved} />
      <Timing settings={settings} onSaved={saved} />
      <LegalNeeds needs={needs} />
      <Accessibility settings={settings} onSaved={saved} />
      <LookPane settings={settings} worn={worn} onSaved={saved} />
    </Blocks>
  );
}

function useSave(onSaved: (s: DeskSettings) => void): { busy: boolean; save: (patch: SettingsPatch, said?: string) => void } {
  const { t } = useDeskI18n();
  const [busy, setBusy] = useState(false);
  return {
    busy,
    save: (patch, said) => {
      setBusy(true);
      getSetup()
        .saveSettings(patch)
        .then(
          (next) => {
            setBusy(false);
            onSaved(next);
            showToast(said ?? t("saved"));
          },
          (e: unknown) => {
            setBusy(false);
            showToast(readOf(e).state === "refused" ? t("setupRefused") : t("saveLost"));
          },
        );
    },
  };
}

/** What a customer reads for a state: their own words, never On hold. */
const customerWord = (st: DeskState): string => (st === "on_hold" ? "st_open" : st === "waiting" ? "waitingForYou" : `st_${st}`);

function StateNames({ settings, onSaved }: { settings: DeskSettings; onSaved: (s: DeskSettings) => void }): ReactNode {
  const { t } = useDeskI18n();
  const [names, setNames] = useState<Record<string, string>>(settings.stateNames);
  const { busy, save } = useSave(onSaved);
  return (
    <Form title={t("setStates")} sub={t("setStatesHint")} span="half" actions={[{ label: t("save"), primary: true, disabled: busy, onClick: () => save({ stateNames: names }) }]} onSubmit={() => save({ stateNames: names })}>
      {DESK_STATES.map((st) => (
        <TextField key={st} label={t(`st_${st}`)} value={names[st] ?? ""} onChange={(v) => setNames({ ...names, [st]: v })} hint={t("custSees", { w: t(customerWord(st) as never) })} />
      ))}
    </Form>
  );
}

function Timing({ settings, onSaved }: { settings: DeskSettings; onSaved: (s: DeskSettings) => void }): ReactNode {
  const i18n = useDeskI18n();
  const { t } = i18n;
  const [f, setF] = useState({ reopen: String(settings.reopenDays), close: String(settings.closeAfterDays), unconfirmed: String(settings.unconfirmedDays), risk: String(settings.atRiskShare) });
  const [on, setOn] = useState({ ratingsOn: settings.ratingsOn, statusOn: settings.statusOn, kbOn: settings.kbOn, webFormOn: settings.webFormOn });
  const [tried, setTried] = useState(false);
  const { busy, save } = useSave(onSaved);
  const reopen = daysOf(f.reopen);
  const close = daysOf(f.close);
  const unconfirmed = daysOf(f.unconfirmed);
  const risk = /^\d{1,2}$/.test(f.risk.trim()) && Number(f.risk) >= 1 && Number(f.risk) <= 90 ? Number(f.risk) : null;
  // A reply after the ticket closed opens a new one: the reopen window can't outlast "Close after".
  const reopenErr = reopen === null ? t("daysErr") : close !== null && reopen > close ? t("reopenLongErr") : "";
  const go = () => {
    setTried(true);
    if (reopenErr !== "" || close === null || unconfirmed === null || risk === null) {
      useDesk.setState({ said: reopenErr || t("daysErr") });
      return;
    }
    save({ reopenDays: reopen!, closeAfterDays: close, unconfirmedDays: unconfirmed, atRiskShare: risk, ...on });
  };
  return (
    <Form title={t("setTiming")} span="half" actions={[{ label: t("save"), primary: true, disabled: busy, onClick: go }]} onSubmit={go}>
      <TextField label={t("setReopen")} value={f.reopen} mono onChange={(v) => setF({ ...f, reopen: v })} hint={t("daysHint")} error={tried ? reopenErr : ""} />
      <TextField label={t("setClose")} value={f.close} mono onChange={(v) => setF({ ...f, close: v })} hint={t("setCloseHint")} error={tried && close === null ? t("daysErr") : ""} />
      <TextField label={t("setUnconfirmed")} value={f.unconfirmed} mono onChange={(v) => setF({ ...f, unconfirmed: v })} hint={t("setUnconfirmedHint")} error={tried && unconfirmed === null ? t("daysErr") : ""} />
      <TextField label={t("setRisk")} value={f.risk} mono onChange={(v) => setF({ ...f, risk: v })} hint={t("setRiskHint")} error={tried && risk === null ? t("riskErr") : ""} />
      <ToggleField label={t("setRating")} on={on.ratingsOn} onChange={(v) => setOn({ ...on, ratingsOn: v })} hint={t("setRatingHint")} />
      <ToggleField label={t("setStatus")} on={on.statusOn} onChange={(v) => setOn({ ...on, statusOn: v })} hint={t("setStatusHint")} />
      <ToggleField label={t("setKb")} on={on.kbOn} onChange={(v) => setOn({ ...on, kbOn: v })} hint={t("setKbHint")} />
      <ToggleField label={t("setWebForm")} on={on.webFormOn} onChange={(v) => setOn({ ...on, webFormOn: v })} hint={t("setWebFormHint")} />
    </Form>
  );
}

function LegalNeeds({ needs }: { needs: { missing: string[]; identityMissing?: boolean; importFailed?: boolean } | null }): ReactNode {
  const { locale } = useDeskI18n();
  const lines = useMemo(() => legalLines(needs, locale), [needs, locale]);
  if (lines === null) return null;
  return <Callout tone="warn" icon={Info} title={lines.title} text={<ul className="bk-plain">{[...lines.lines.map((l) => <li key={l.key}>{l.text}</li>), <li key="where">{lines.where}</li>]}</ul>} span="half" />;
}

const legalLines = (needs: Parameters<typeof legalNeedLines>[0], locale: string) => legalNeedLines(needs, locale);


function Accessibility({ settings, onSaved }: { settings: DeskSettings; onSaved: (s: DeskSettings) => void }): ReactNode {
  const i18n = useDeskI18n();
  const { t } = i18n;
  const [text, setText] = useState(settings.accessibility ?? "");
  const { busy, save } = useSave(onSaved);
  const blocks = useMemo(() => articleBlocks(text), [text]);
  const dirty = text !== (settings.accessibility ?? "");
  return (
    <Form
      title={t("a11yTitle")}
      sub={settings.accessibilityAt === null ? t("a11yNone") : t("a11yAt", { when: i18n.stamp(settings.accessibilityAt) })}
      actions={[{ label: t("publish"), primary: true, disabled: busy || !dirty, onClick: () => save({ accessibility: text }, t("toastPublished")) }]}
      onSubmit={() => save({ accessibility: text }, t("toastPublished"))}
    >
      <div className="bk-two-col">
        <AreaField label={t("a11yText")} value={text} onChange={setText} hint={t("a11yHint")} rows={10} />
        <section className="bk-preview" aria-label={t("preview")}>
          <span className="bk-hint">{t("preview")}</span>
          {blocks.length === 0 ? <p className="bk-hint">{t("a11yEmpty")}</p> : <ArticleBlocks blocks={blocks} labels={{ tip: t("tip"), warning: t("warning") }} />}
        </section>
      </div>
    </Form>
  );
}
