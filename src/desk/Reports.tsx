/**
 * REPORTS: the whole team's figures over the last 7, 30 or 90 days, every
 * window with its totals, its weeks, its topics and its team split; and, only
 * while the desk admin has switched it on, how many open tickets each person
 * has now.
 *
 * Nothing here ranks a person. A rating is shown from enough answers; a team
 * too small to stay anonymous gets no row; a desk that small is told its
 * figures describe individuals. Only a desk admin turns the workload on or off,
 * and the change is kept in the audit log like every other setting.
 */
import { EyeOff, Info, Users } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

import { Bars, Blocks, Callout, Form, Mono, Stats, SubTabs, Table, Tile, ToggleField, Two } from "./blocks.tsx";
import { useDeskI18n, type DeskI18n } from "./i18n.tsx";
import { Wait } from "./Inboxes.tsx";
import { setHeading } from "./records-store.ts";
import type { Report, ReportFigures, ReportStat } from "./setup-port.ts";
import { getSetup } from "./setup-store.ts";
import { getPort, go, showToast, useDesk } from "./store.ts";
import { readOf, useRead } from "./use-read.ts";

const toReports = (...path: string[]) => go(path.length === 0 ? { screen: "section", section: "reports" } : { screen: "section", section: "reports", path });
const DAY = 86_400_000;

/** The sample's clock, or the real one: the sample's reports end at its own now. */
export const reportNow = (): number => getPort().now();

export function ReportsSection({ path }: { path: string[] }): ReactNode {
  const { t } = useDeskI18n();
  const me = useDesk((s) => s.me);
  const [first] = path;
  const current = first === "7" || first === "90" || first === "workload" ? first : "30";
  if (me === null) return <Wait read={{ state: "loading" }} again={() => undefined} />;
  if (me.rights.reports !== true) return <Wait read={{ state: "refused", code: "NO_DESK_REPORTS_ACCESS" }} again={() => undefined} />;
  return (
    <>
      <SubTabs
        label={t("navReports")}
        current={current}
        tabs={[
          { key: "30", label: t("days30"), onClick: () => toReports() },
          { key: "7", label: t("days7"), onClick: () => toReports("7") },
          { key: "90", label: t("days90"), onClick: () => toReports("90") },
          { key: "workload", label: t("tabWorkload"), onClick: () => toReports("workload") },
        ]}
      />
      {current === "workload" ? <Workload /> : <Window key={current} days={Number(current)} />}
    </>
  );
}

const metOf = (s: ReportStat, i18n: DeskI18n) => (s.count === 0 || s.metPct === null ? i18n.t("noneYet") : i18n.t("metOf", { a: i18n.number(s.met), b: i18n.number(s.count), p: i18n.number(s.metPct) }));
const median = (s: ReportStat, i18n: DeskI18n) => (s.medianMinutes === null ? i18n.t("noneYet") : i18n.minutes(s.medianMinutes));

function figures(f: ReportFigures, i18n: DeskI18n) {
  const { t } = i18n;
  return [
    { label: t("kCreated"), value: i18n.number(f.created) },
    { label: t("kSolved"), value: i18n.number(f.solved) },
    { label: t("kFirstMed"), value: median(f.firstReply, i18n) },
    { label: t("kFirstMet"), value: metOf(f.firstReply, i18n) },
    { label: t("kResMed"), value: median(f.resolution, i18n) },
    { label: t("kResMet"), value: metOf(f.resolution, i18n) },
    f.rating.shown && f.rating.pct !== null
      ? { label: t("kCsat"), value: `${i18n.number(f.rating.pct)}%`, sub: t("ofAnswers", { n: i18n.number(f.rating.answers) }, f.rating.answers) }
      : { label: t("kCsat"), value: t("hidden"), sub: t("csatFloor", { n: i18n.number(f.rating.answers) }, f.rating.answers) },
    ...(f.dataProtection.answered === 0 ? [] : [{ label: t("kPrivacy"), value: t("privacyMet", { a: i18n.number(f.dataProtection.met), b: i18n.number(f.dataProtection.answered) }) }]),
  ];
}

function Window({ days }: { days: number }): ReactNode {
  const i18n = useDeskI18n();
  const { t } = i18n;
  const [to] = useState(() => reportNow());
  const from = to - days * DAY;
  const { read, again } = useRead(() => getSetup().report(new Date(from).toISOString(), new Date(to).toISOString()), [days]);
  useEffect(() => {
    setHeading(t("repsTitle"), t("repsSub", { from: i18n.day(new Date(from).toISOString()), to: i18n.day(new Date(to).toISOString()) }));
  }, [t, i18n, from, to]);
  if (read.state !== "ready") return <Wait read={read} again={again} />;
  const r: Report = read.data;
  return (
    <Blocks>
      <Stats label={t("repsTitle")} stats={figures(r.figures, i18n)} />
      {r.describesIndividuals && <Callout tone="warn" icon={Users} title={t("fewPeople")} text={t("fewPeopleText")} />}
      <Bars
        title={t("perWeek")}
        series={[
          { label: t("kCreated"), tone: "accent" },
          { label: t("kSolved"), tone: "pos" },
        ]}
        // Each bar is the seven days up to its end; labelled by its own first day.
        points={r.weeks.map((w) => ({ key: w.from, label: i18n.day(new Date(Date.parse(w.from) + 1).toISOString()), a: w.created, b: w.solved }))}
      />
      <Table
        title={t("topTopics")}
        label={t("topTopics")}
        span="half"
        columns={[{ label: t("d_topic") }, { label: t("kCreated"), width: "100px", end: true }]}
        rows={r.byTopic.slice(0, 8).map((x) => ({ key: x.topic, cells: [<Two key="n" text={x.name} />, <Mono key="c">{i18n.number(x.count)}</Mono>] }))}
        foot={r.byTopic.length === 0 ? t("noneYet") : undefined}
      />
      <Table
        title={t("byTeam")}
        label={t("byTeam")}
        span="half"
        columns={[{ label: t("d_team") }, { label: t("kCreated"), width: "80px", end: true }, { label: t("kSolved"), width: "80px", end: true }, { label: t("kFirstMet"), width: "130px", end: true }]}
        rows={r.byTeam.map((b) => ({
          key: b.team,
          cells: [<Two key="n" strong text={b.name} />, <Mono key="c">{i18n.number(b.created)}</Mono>, <Mono key="s">{i18n.number(b.solved)}</Mono>, <Mono key="f">{b.firstReply.metPct === null ? "—" : `${i18n.number(b.firstReply.metPct)}%`}</Mono>],
        }))}
        foot={r.teamsWithheld > 0 ? t("teamsWithheld", { n: i18n.number(r.teamsWithheld) }, r.teamsWithheld) : undefined}
      />
      <Callout tone="neutral" icon={Users} text={t("teamOnly")} />
    </Blocks>
  );
}

function Workload(): ReactNode {
  const i18n = useDeskI18n();
  const { t } = i18n;
  const admin = useDesk((s) => s.me?.rights.settings === true);
  const [to] = useState(() => reportNow());
  const { read, again } = useRead(() => Promise.all([getSetup().report(new Date(to - DAY).toISOString(), new Date(to).toISOString()), getSetup().settings().catch(() => null)]), []);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setHeading(t("wlTitle"), t("wlSubNow"));
  }, [t]);
  if (read.state !== "ready") return <Wait read={read} again={again} />;
  const [r, settings] = read.data;
  const on = r.workload !== null;
  const turn = (next: boolean) => {
    setBusy(true);
    getSetup()
      .saveSettings({ perPerson: next })
      .then(
        () => {
          setBusy(false);
          showToast(next ? t("wlTurnedOn") : t("wlTurnedOff"));
          again();
        },
        (e: unknown) => {
          setBusy(false);
          showToast(readOf(e).state === "refused" ? t("setupRefused") : t("saveLost"));
        },
      );
  };
  return (
    <Blocks>
      <Form title={t("wlSwitchTitle")} sub={admin ? t("wlSub") : t("wlLeadSub")}>
        <ToggleField label={t("wlSwitch")} on={on} onChange={turn} disabled={!admin || busy || settings === null} hint={t("wlNotice")} />
      </Form>
      {on ? (
        <Table
          title={t("wlTable")}
          label={t("wlTable")}
          columns={[{ label: t("wlPerson") }, { label: t("wlOpen"), width: "140px", end: true }]}
          // In name order, as the server gives them: never sorted by the count.
          rows={r.workload!.map((p) => ({ key: p.agent, cells: [<Tile key="n" initials={initialsOf(p.name)} text={p.name} />, <Mono key="o">{i18n.number(p.open)}</Mono>] }))}
          foot={t("wlFoot")}
        />
      ) : (
        <Callout tone="neutral" icon={EyeOff} title={t("wlOff")} text={admin ? t("wlOffText") : t("wlOffLead")} />
      )}
      <Callout tone="neutral" icon={Info} text={t("teamOnly")} />
    </Blocks>
  );
}

const initialsOf = (name: string): string =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
