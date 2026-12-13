/**
 * The service status page: each service's state, the problems now and the
 * ones before, with their updates. No uptime figure: the desk keeps none.
 */
import { CircleCheck, TriangleAlert } from "lucide-react";

import { useHelpData } from "../data.tsx";
import { useHelpI18n, type HelpKey } from "../i18n.tsx";
import type { ComponentState, Incident } from "../port.ts";
import { usePort } from "../store.ts";
import { Offline, Skeleton, useFocusHeading, useLoad } from "../ui.tsx";
import { NotFound } from "./Misc.tsx";

const TONE: Record<ComponentState, string> = { working: "pos", degraded: "warn", outage: "danger", maintenance: "info" };

function IncidentCard({ incident, names }: { incident: Incident; names: Map<string, string> }) {
  const { t, stamp } = useHelpI18n();
  const affected = incident.componentId === null ? undefined : names.get(incident.componentId);
  return (
    <article className="card inc">
      <h3 dir="auto">{incident.title}</h3>
      <div className="meta">
        <span className="pill" data-tone={incident.state === "resolved" ? "pos" : "warn"}>
          {t(`inc_${incident.state}` as HelpKey)}
        </span>
        {affected === undefined ? null : <span>{t("affects", { list: affected })}</span>}
        {incident.startedAt === null ? null : <span>{t("startedAt", { when: stamp(incident.startedAt) })}</span>}
        {incident.resolvedAt === null ? null : <span>{t("resolvedAt", { when: stamp(incident.resolvedAt) })}</span>}
      </div>
      {incident.updates.length === 0 ? null : (
        <ol>
          {incident.updates.map((u) => (
            <li key={u.id}>
              {u.postedAt === null ? null : (
                <span className="mono" dir="ltr">
                  {stamp(u.postedAt)}
                </span>
              )}
              <span dir="auto">{u.body}</span>
            </li>
          ))}
        </ol>
      )}
    </article>
  );
}

export function Status() {
  const { t } = useHelpI18n();
  const port = usePort();
  const { settings } = useHelpData();
  const heading = useFocusHeading<HTMLHeadingElement>();
  const load = useLoad(() => Promise.all([port.components(), port.incidents()]), []);
  if (!settings.statusOn) return <NotFound />;
  if (load.state === "loading") return <Skeleton kind="list" />;
  if (load.state === "error") return <Offline onRetry={load.reload} />;
  const [components, incidents] = load.data;
  const names = new Map(components.map((c) => [c.id, c.name]));
  const now = incidents.filter((i) => i.state !== "resolved");
  const past = incidents.filter((i) => i.state === "resolved").sort((a, b) => (b.startedAt ?? "").localeCompare(a.startedAt ?? ""));
  const issues = components.some((c) => c.state !== "working") || now.length > 0;
  return (
    <div className="page w780">
      <h1 ref={heading} tabIndex={-1} className="h1">
        {t("statusTitle")}
      </h1>
      <div className="card status-sum" data-tone={issues ? "warn" : "pos"} role="status">
        <span>{issues ? <TriangleAlert size={22} aria-hidden="true" /> : <CircleCheck size={22} aria-hidden="true" />}</span>
        <span>{issues ? t("statusIssues") : t("statusOk")}</span>
      </div>
      {components.length === 0 ? null : (
        <section aria-labelledby="comp-h" className="form-head">
          <h2 className="sec-h" id="comp-h">
            {t("components")}
          </h2>
          <ul className="card list">
            {components.map((c) => (
              <li key={c.id} className="comp">
                <span className="name">{c.name}</span>
                <span className="pill" data-tone={TONE[c.state]}>
                  {t(`comp_${c.state}`)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section aria-labelledby="now-h" className="form-head">
        <h2 className="sec-h" id="now-h">
          {t("current")}
        </h2>
        {now.length === 0 ? <p className="lead">{t("nothingNow")}</p> : now.map((i) => <IncidentCard key={i.id} incident={i} names={names} />)}
      </section>
      {past.length === 0 ? null : (
        <section aria-labelledby="past-h" className="form-head">
          <h2 className="sec-h" id="past-h">
            {t("past")}
          </h2>
          {past.map((i) => (
            <IncidentCard key={i.id} incident={i} names={names} />
          ))}
        </section>
      )}
    </div>
  );
}
