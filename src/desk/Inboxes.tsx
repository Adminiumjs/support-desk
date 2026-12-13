/**
 * INBOXES AND ROUTING: where mail arrives, the mail held for a person to
 * decide, and the rules that send a new ticket on.
 *
 * Held mail is for whoever holds the release right; the inboxes and the rules
 * are the desk admin's. A team lead opens this section on Held mail, its only
 * tab. A held mail's reply address never reaches the screen: it came "to this
 * ticket's reply address". Mail whose sender may be forged asks again before
 * it joins anything, showing what it says; only a spam hold may be always
 * allowed, since an address proves nothing of who wrote.
 */
import { ArrowDown, ArrowUp, Ban, Check, ExternalLink, GripVertical, Mail, MailWarning, Pencil, Plus, Route, ShieldAlert, Users, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from "react";

import { Blocks, Btn, Callout, Failed, Form, List, Pill, Reading, Row, SelectField, SubTabs, TextField, ToggleField, type Action } from "./blocks.tsx";
import { Frame } from "./Dialogs.tsx";
import { useDeskI18n, type DeskI18n } from "./i18n.tsx";
import { DeskError, type Setup } from "./port.ts";
import { setHeading } from "./records-store.ts";
import { RULE_FIELDS, RULE_OPS, type HeldLine, type ReleaseAs, type RuleCondition, type RuleInput, type RuleRow, type RuleTest } from "./setup-port.ts";
import { dashboardHref, getSetup } from "./setup-store.ts";
import { go, showToast, useDesk } from "./store.ts";
import { readOf, useRead, type Read } from "./use-read.ts";

const toInboxes = (...path: string[]) => go(path.length === 0 ? { screen: "section", section: "inboxes" } : { screen: "section", section: "inboxes", path });

/** Mail that may not be from who it says: it asks again before it joins anything. */
export const mayBeForged = (h: HeldLine): boolean => h.senderTrust === "fail" || ((h.reason === "sender-check" || h.reason === "not-verified") && h.ticketId !== null);
/** Mail from somebody other than the ticket's customer: a note, unless the person says it is theirs. */
export const fromSomebodyElse = (h: HeldLine): boolean => h.reason === "different-sender" || h.reason === "from-cc";

export function InboxesSection({ path }: { path: string[] }): ReactNode {
  const { t } = useDeskI18n();
  const me = useDesk((s) => s.me);
  const admin = me?.rights.settings === true;
  const release = me?.rights.release === true;
  const [first, second] = path;
  const current = first === "held" || (!admin && release) ? "h" : first === "rules" ? "r" : "i";
  const tabs = [
    ...(admin ? [{ key: "i", label: t("tabInboxes"), onClick: () => toInboxes() }] : []),
    ...(release ? [{ key: "h", label: t("tabHeld"), onClick: () => toInboxes("held") }] : []),
    ...(admin ? [{ key: "r", label: t("tabRules"), onClick: () => toInboxes("rules") }] : []),
  ];
  if (me === null) return <Reading />;
  if (!admin && !release) return <Failed refused onRetry={() => undefined} />;
  return (
    <>
      {tabs.length > 1 && <SubTabs label={t("navInboxes")} current={current} tabs={tabs} />}
      {current === "h" ? (
        release ? (
          <HeldMail />
        ) : (
          <Failed refused onRetry={() => undefined} />
        )
      ) : current === "r" ? (
        second === undefined ? (
          <Rules />
        ) : (
          <RuleEditor id={second === "new" ? null : second} />
        )
      ) : (
        <InboxList />
      )}
    </>
  );
}

export function Wait({ read, again }: { read: Read<unknown>; again: () => void }): ReactNode {
  const { t } = useDeskI18n();
  if (read.state === "loading") return <Reading />;
  if (read.state === "missing")
    return (
      <div className="q-empty">
        <h2>{t("setupMissing")}</h2>
        <button type="button" onClick={() => go({ screen: "queue" })}>
          {t("backToQueue")}
        </button>
      </div>
    );
  return <Failed refused={read.state === "refused"} onRetry={again} />;
}

const named = (list: { id: string; name: string }[] | undefined, id: string | null): string | null => (id === null ? null : (list?.find((x) => x.id === id)?.name ?? id));

// ── inboxes ─────────────────────────────────────────────────────────────

function InboxList(): ReactNode {
  const { t } = useDeskI18n();
  const setup = useDesk((s) => s.setup);
  const { read, again } = useRead(() => getSetup().inboxes(), []);
  useEffect(() => {
    setHeading(t("inbTitle"), t("inbSub"));
  }, [t]);
  if (read.state !== "ready") return <Wait read={read} again={again} />;
  const href = dashboardHref("/settings/mailboxes");
  const open: Action = href === null ? { label: t("openMailboxes"), icon: ExternalLink, onClick: () => showToast(t("opensIn", { what: t("mailboxesConsole") })) } : { label: t("openMailboxes"), icon: ExternalLink, href, external: true };
  return (
    <Blocks>
      <List>
        {read.data.map((ib) => (
          <Row
            key={ib.id}
            icon={Mail}
            title={ib.name}
            meta={ib.address ?? t("inbNoAddress")}
            pills={
              <>
                {!ib.active && <Pill tone="neutral">{t("off")}</Pill>}
                {ib.webForm && <Pill tone="info">{t("inbWebForm")}</Pill>}
              </>
            }
            sub={t("inbTeamLine", { team: named(setup?.teams, ib.teamId) ?? t("noTeam"), p: t(`pr_${ib.priority}`) })}
            actions={[{ ...open, name: `${t("openMailboxes")}: ${ib.name}` }]}
          />
        ))}
      </List>
      <Callout tone="neutral" icon={Mail} text={t("inbNote")} />
    </Blocks>
  );
}

// ── held mail ───────────────────────────────────────────────────────────

type Asking = { kind: "forged"; line: HeldLine; as: ReleaseAs } | { kind: "theirs"; line: HeldLine };

export function heldText(h: HeldLine, i18n: DeskI18n): string {
  const { t } = i18n;
  const head = [
    t("hFrom", { v: h.address ?? "—" }),
    ...(h.ticketId === null ? [] : [t("hTo")]),
    t("hSubject", { v: h.subject ?? "—" }),
    t("hReceived", { v: i18n.stamp(h.receivedAt) }),
    ...(h.senderTrust === null ? [] : [t("hTrust", { v: t(`trust_${h.senderTrust}`) })]),
  ].join("\n");
  return h.body === "" ? head : `${head}\n\n${h.body}`;
}

function HeldMail(): ReactNode {
  const i18n = useDeskI18n();
  const { t } = i18n;
  const setup = useDesk((s) => s.setup);
  const admin = useDesk((s) => s.me?.rights.settings === true);
  const { read, again } = useRead(() => Promise.all([getSetup().held(), getSetup().allowed()]), []);
  const [asking, setAsking] = useState<Asking | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setHeading(t("tabHeld"), read.state === "ready" ? t("heldSub", { n: i18n.number(read.data[0].count) }, read.data[0].count) : "");
  }, [read, t, i18n]);
  if (read.state !== "ready") return <Wait read={read} again={again} />;
  const [page, allowed] = read.data;
  const who = (userId: string | null) => setup?.agents.find((a) => a.userId === userId)?.name ?? t("someone");

  const done = (text: string) => {
    setAsking(null);
    showToast(text);
    again();
  };
  const failed = (e: unknown) => {
    setBusy(false);
    setAsking(null);
    if (e instanceof DeskError && e.status !== 403) showToast(t(`held_${e.code}` as never) === `held_${e.code}` ? t("heldRefused") : t(`held_${e.code}` as never));
    else showToast(readOf(e).state === "refused" ? t("heldRefused") : t("saveLost"));
    again();
  };
  const release = (h: HeldLine, as: ReleaseAs, extra: { confirm?: boolean; always?: boolean } = {}) => {
    setBusy(true);
    getSetup()
      .release(h.id, { as, ...extra })
      .then(
        (r) => {
          setBusy(false);
          const code = h.ticketCode ?? r.ticketId;
          done(r.allowed ? t("toastAllowed", { from: h.address ?? "" }) : r.created ? t("toastHeldNew") : r.as === "note" ? t("toastHeldNote", { code }) : h.reason === "spam" ? t("toastNotSpam", { code }) : t("toastHeldAdded", { code }));
        },
        (e: unknown) => {
          // Its sender isn't the ticket's, whatever it was held for: ask, as for a mail from somebody else.
          if (e instanceof DeskError && e.code === "DESK_HELD_CONFIRM" && extra.confirm !== true && h.ticketId !== null) {
            setBusy(false);
            setAsking({ kind: "theirs", line: h });
            return;
          }
          failed(e);
        },
      );
  };
  const block = (h: HeldLine) => {
    setBusy(true);
    getSetup()
      .block(h.id)
      .then(() => {
        setBusy(false);
        done(t("toastBlocked", { from: h.address ?? "" }));
      }, failed);
  };
  const actionsOf = (h: HeldLine): Action[] => {
    const code = h.ticketCode ?? "";
    const forged = mayBeForged(h);
    const mine = (as: ReleaseAs) => () => (forged ? setAsking({ kind: "forged", line: h, as }) : release(h, as));
    const out: Action[] = [];
    if (h.ticketId !== null && h.reason !== "spam") {
      if (fromSomebodyElse(h)) {
        out.push({ label: t("addAsNote", { code }), icon: Plus, primary: true, onClick: () => release(h, "note"), disabled: busy });
        out.push({ label: t("addAsTheirs"), name: t("addAsTheirsOf", { code }), onClick: () => setAsking({ kind: "theirs", line: h }), disabled: busy });
      } else out.push({ label: t("addTo", { code }), icon: Plus, primary: true, onClick: mine("message"), disabled: busy });
    }
    if (h.reason === "spam") out.push({ label: t("notSpam"), primary: true, onClick: () => release(h, h.ticketId === null ? "new" : "message"), disabled: busy });
    if (!h.marked) out.push({ label: t("newTicketBtn"), name: t("newTicketOf", { subject: h.subject ?? "" }), onClick: mine("new"), disabled: busy });
    out.push({ label: t("block"), name: t("blockOf", { from: h.address ?? "" }), icon: Ban, onClick: () => block(h), disabled: busy });
    // Only a spam hold: every other reason is about who wrote, which an address can't prove.
    if (h.reason === "spam") out.push({ label: t("alwaysAllow"), name: t("alwaysAllowOf", { from: h.address ?? "" }), onClick: () => release(h, h.ticketId === null ? "new" : "message", { always: true }), disabled: busy });
    return out;
  };

  return (
    <Blocks>
      {page.lines.length === 0 ? (
        <Callout tone="neutral" icon={Check} title={t("heldNone")} text={t("heldNoneText")} />
      ) : (
        <List>
          {page.lines.map((h) => (
            <Row
              key={h.id}
              icon={h.reason === "from-cc" ? Users : h.senderTrust === "fail" ? ShieldAlert : h.reason === "spam" ? Ban : MailWarning}
              title={h.subject ?? t("noSubject")}
              meta={i18n.stamp(h.receivedAt)}
              pills={h.ticketCode === null ? undefined : <Pill tone="neutral">{t("forTicket", { code: h.ticketCode })}</Pill>}
              sub={t(`reason_${h.reason}` as never) === `reason_${h.reason}` ? h.reason : t(`reason_${h.reason}` as never)}
              pre={heldText(h, i18n)}
              actions={actionsOf(h)}
            />
          ))}
        </List>
      )}
      {allowed.length > 0 && (
        <List title={t("allowedTitle")} hint={t("allowedHint")}>
          {allowed.map((a) => (
            <Row
              key={a.id}
              icon={Check}
              title={a.address ?? "—"}
              sub={t("allowedLine", { who: who(a.decidedBy), when: i18n.stamp(a.decidedAt) })}
              actions={[
                {
                  label: t("stopAllowing"),
                  name: t("stopAllowingOf", { from: a.address ?? "" }),
                  icon: X,
                  onClick: () =>
                    void getSetup()
                      .stopAllowing(a.id)
                      .then(() => done(t("toastStopped", { from: a.address ?? "" })), failed),
                },
              ]}
            />
          ))}
        </List>
      )}
      {admin && page.decided.length > 0 && (
        <List title={t("decided")}>
          {page.decided.map((d) => (
            <Row key={d.id} icon={Check} title={d.subject ?? t("noSubject")} meta={d.address ?? undefined} sub={t(`decided_${d.state}`, { who: who(d.decidedBy), when: i18n.stamp(d.decidedAt) })} />
          ))}
        </List>
      )}
      {asking !== null && <HeldAsk asking={asking} busy={busy} onClose={() => setAsking(null)} onYes={() => (asking.kind === "theirs" ? release(asking.line, "message", { confirm: true }) : release(asking.line, asking.as))} />}
    </Blocks>
  );
}

/** The second question: a forged sender (for Add and for New), or another sender's words on the customer's thread. */
function HeldAsk({ asking, busy, onClose, onYes }: { asking: Asking; busy: boolean; onClose: () => void; onYes: () => void }): ReactNode {
  const i18n = useDeskI18n();
  const { t } = i18n;
  const h = asking.line;
  const code = h.ticketCode ?? "";
  const forgedNew = asking.kind === "forged" && asking.as === "new";
  const title = asking.kind === "theirs" ? t("theirsTitle", { code }) : forgedNew ? t("forgedNewTitle") : t("forgedTitle", { code });
  return (
    <Frame title={title} onClose={onClose} wide>
      <Callout
        tone={asking.kind === "theirs" ? "warn" : "danger"}
        icon={asking.kind === "theirs" ? Users : ShieldAlert}
        title={t(`reason_${h.reason}` as never) === `reason_${h.reason}` ? undefined : t(`reason_${h.reason}` as never)}
        text={asking.kind === "theirs" ? t("theirsText", { from: h.address ?? "" }) : t("forgedText", { from: h.address ?? "" })}
      />
      <p className="bk-hint">{t("plainText")}</p>
      <pre className="bk-pre" dir="ltr">
        {heldText(h, i18n)}
      </pre>
      <div className="dialog-actions">
        <Btn a={{ label: t("cancel"), onClick: onClose, primary: true }} />
        <Btn a={{ label: asking.kind === "theirs" ? t("theirsYes") : forgedNew ? t("forgedNewYes") : t("forgedYes", { code }), onClick: onYes, danger: true, disabled: busy }} />
      </div>
    </Frame>
  );
}

// ── routing rules ───────────────────────────────────────────────────────

const moveIn = <T,>(list: readonly T[], from: number, to: number): T[] => {
  const out = [...list];
  const [one] = out.splice(from, 1);
  out.splice(to, 0, one!);
  return out;
};

/** A condition in words: "Topic is Device trouble", "Subject contains “heating”". */
export function conditionWords(c: RuleCondition, setup: Setup | null, t: DeskI18n["t"]): string {
  const values = c.value === null ? [] : Array.isArray(c.value) ? c.value : [c.value];
  const nameOf = (v: string) => (c.field === "topic" ? named(setup?.topics, v) : c.field === "inbox" ? named(setup?.inboxes, v) : c.field === "priority" ? t(`pr_${v}` as never) : `“${v}”`) ?? v;
  const head = `${t(`rf_${c.field}` as never) === `rf_${c.field}` ? c.field : t(`rf_${c.field}` as never)} ${t(`op_${c.op}`)}`;
  return c.op === "empty" || c.op === "present" ? head : `${head} ${values.map(nameOf).join(", ")}`;
}

export function thenWords(r: Pick<RuleRow, "team" | "assignee" | "spread" | "priority" | "tag">, setup: Setup | null, t: DeskI18n["t"]): string[] {
  const out: string[] = [];
  if (r.team !== null) out.push(`${t("thenTeam")}: ${named(setup?.teams, r.team)}`);
  if (r.spread) out.push(`${t("thenAssignee")}: ${t("nextPerson")}`);
  else if (r.assignee !== null) out.push(`${t("thenAssignee")}: ${named(setup?.agents, r.assignee)}`);
  if (r.priority !== null) out.push(`${t("thenPriority")}: ${t(`pr_${r.priority}`)}`);
  if (r.tag !== null) out.push(`${t("rTag")}: ${named(setup?.tags, r.tag)}`);
  return out;
}

function Rules(): ReactNode {
  const i18n = useDeskI18n();
  const { t } = i18n;
  const setup = useDesk((s) => s.setup);
  const { read, again, set } = useRead(() => getSetup().rules(), []);
  const dragFrom = useRef<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  useEffect(() => {
    setHeading(t("rulesTitle"), t("rulesSub"));
  }, [t]);
  if (read.state !== "ready") return <Wait read={read} again={again} />;
  const rules = read.data;
  const add: Action = { label: t("newRule"), icon: Plus, primary: true, onClick: () => toInboxes("rules", "new") };

  const move = (from: number, to: number): void => {
    if (to < 0 || to >= rules.length || from === to) return;
    const order = moveIn(rules, from, to).map((r, i) => ({ ...r, position: i + 1 }));
    set(order);
    useDesk.setState({ said: t("moved", { name: rules[from]!.name, n: i18n.number(to + 1) }) });
    getSetup()
      .reorderRules(order.map((r) => r.id))
      .catch(() => {
        showToast(t("orderLost"));
        again();
      });
  };
  const turn = (r: RuleRow): void => {
    set(rules.map((x) => (x.id === r.id ? { ...x, active: !r.active } : x)));
    useDesk.setState({ said: `${r.name}: ${r.active ? t("off") : t("on")}` });
    getSetup()
      .setRuleOn(r.id, !r.active)
      .catch(() => {
        showToast(t("saveLost"));
        again();
      });
  };
  const drag = (i: number) => ({
    draggable: true as const,
    onDragStart: (e: DragEvent) => {
      dragFrom.current = i;
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", String(i));
    },
    onDragOver: (e: DragEvent) => {
      e.preventDefault();
      setOver(i);
    },
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      setOver(null);
      const from = dragFrom.current ?? Number(e.dataTransfer.getData("text/plain"));
      dragFrom.current = null;
      if (Number.isInteger(from)) move(from, i);
    },
  });

  return (
    <Blocks>
      <Callout tone="neutral" icon={Route} text={t("rulesOrder")} actions={[add]} />
      {rules.length === 0 ? (
        <Callout tone="neutral" icon={Route} title={t("rulesNone")} text={t("rulesNoneText")} />
      ) : (
        <List hint={t("dragHint")} ordered>
          {rules.map((r, i) => {
            const when = r.when.length === 0 ? [t("rAlways")] : r.when.map((c) => conditionWords(c, setup, t));
            const then = thenWords(r, setup, t);
            return (
              <li key={r.id} className="bk-row" data-over={over === i ? "true" : undefined} data-off={r.active ? undefined : "true"} onDragLeave={() => setOver(null)} {...drag(i)}>
                <span className="bk-grip" aria-hidden title={t("dragRule", { name: r.name })}>
                  <GripVertical size={16} />
                </span>
                <span className="bk-rule-pos" aria-hidden>
                  {i18n.number(i + 1)}
                </span>
                <div className="bk-row-body">
                  <div className="bk-row-line">
                    <strong dir="auto">{r.name}</strong>
                    <ToggleField label={r.active ? t("on") : t("off")} on={r.active} onChange={() => turn(r)} />
                  </div>
                  <div className="bk-rule-parts">
                    <div>
                      <b>{t("rWhen")}</b>
                      <ul>
                        {when.map((w) => (
                          <li key={w} dir="auto">
                            {w}
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <b>{t("rThen")}</b>
                      <ul>
                        {(then.length === 0 ? [t("rNothing")] : then).map((w) => (
                          <li key={w} dir="auto">
                            {w}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                  <div className="bk-actions">
                    <Btn small a={{ label: t("edit"), name: t("editOf", { name: r.name }), icon: Pencil, onClick: () => toInboxes("rules", r.id) }} />
                    <Btn small a={{ label: t("moveUp"), name: t("moveUpOf", { name: r.name }), icon: ArrowUp, disabled: i === 0, onClick: () => move(i, i - 1) }} />
                    <Btn small a={{ label: t("moveDown"), name: t("moveDownOf", { name: r.name }), icon: ArrowDown, disabled: i === rules.length - 1, onClick: () => move(i, i + 1) }} />
                  </div>
                </div>
              </li>
            );
          })}
        </List>
      )}
    </Blocks>
  );
}

type Draft = { field: string; op: RuleCondition["op"]; value: string };
const draftOf = (c: RuleCondition): Draft => ({ field: c.field, op: c.op, value: Array.isArray(c.value) ? c.value.join(", ") : (c.value ?? "") });
const listOps = (op: string) => op === "in" || op === "not_in";
export const conditionOf = (d: Draft): RuleCondition => ({
  field: d.field,
  op: d.op,
  value:
    d.op === "empty" || d.op === "present"
      ? null
      : listOps(d.op)
        ? d.value
            .split(",")
            .map((v) => v.trim())
            .filter(Boolean)
        : d.value.trim(),
});
const needsValue = (d: Draft) => d.op !== "empty" && d.op !== "present";

function RuleEditor({ id }: { id: string | null }): ReactNode {
  const { t } = useDeskI18n();
  const { read, again } = useRead(() => getSetup().rules(), []);
  if (read.state !== "ready") return <Wait read={read} again={again} />;
  const rule = id === null ? null : (read.data.find((r) => r.id === id) ?? null);
  if (id !== null && rule === null) return <Wait read={{ state: "missing" }} again={again} />;
  return <RuleForm key={id ?? "new"} rule={rule} count={read.data.length} t={t} />;
}

function RuleForm({ rule, count, t }: { rule: RuleRow | null; count: number; t: DeskI18n["t"] }): ReactNode {
  const i18n = useDeskI18n();
  const setup = useDesk((s) => s.setup);
  const [name, setName] = useState(rule?.name ?? "");
  const [active, setActive] = useState(rule?.active ?? true);
  const [conds, setConds] = useState<Draft[]>(rule === null || rule.when.length === 0 ? [{ field: "topic", op: "is", value: "" }] : rule.when.map(draftOf));
  const [team, setTeam] = useState(rule?.team ?? "");
  const [assignee, setAssignee] = useState(rule === null ? "" : rule.spread ? "@next" : (rule.assignee ?? ""));
  const [priority, setPriority] = useState(rule?.priority ?? "");
  const [tag, setTag] = useState(rule?.tag ?? "");
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState("");
  const [test, setTest] = useState<{ code: string; result: RuleTest | null } | null>(null);
  useEffect(() => {
    setHeading(rule?.name ?? t("newRule"), rule === null ? t("rulesSub") : t("ruleSub", { n: i18n.number(rule.position) }));
  }, [rule, t, i18n]);

  const valueOptions = (field: string) =>
    field === "topic" ? setup?.topics : field === "inbox" ? setup?.inboxes : field === "priority" ? ["urgent", "high", "normal", "low"].map((p) => ({ id: p, name: t(`pr_${p}` as never) })) : field === "source" ? ["email", "web", "chat", "staff"].map((s) => ({ id: s, name: t(`via_${s}` as never) })) : undefined;
  const set = (i: number, patch: Partial<Draft>) => setConds(conds.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  const nameErr = tried && name.trim() === "" ? t("rNameErr") : "";
  const doesNothing = team === "" && assignee === "" && priority === "" && tag === "";
  const valueErr = (d: Draft) => (tried && needsValue(d) && d.value.trim() === "" ? t("condValueErr") : "");
  const input = (): RuleInput => ({
    name: name.trim(),
    active,
    when: conds.map(conditionOf),
    team: team === "" ? null : team,
    assignee: assignee === "" || assignee === "@next" ? null : assignee,
    spread: assignee === "@next",
    priority: priority === "" ? null : (priority as RuleInput["priority"]),
    tag: tag === "" ? null : tag,
    ...(rule === null ? { position: count + 1 } : {}),
  });
  const save = () => {
    setTried(true);
    if (name.trim() === "" || doesNothing || conds.some((d) => needsValue(d) && d.value.trim() === "")) {
      useDesk.setState({ said: name.trim() === "" ? t("rNameErr") : doesNothing ? t("ruleNothingErr") : t("condValueErr") });
      return;
    }
    setBusy(true);
    getSetup()
      .saveRule(rule?.id ?? null, input())
      .then(
        (saved) => {
          showToast(t("ruleSaved", { name: saved.name }));
          toInboxes("rules");
        },
        (e: unknown) => {
          setBusy(false);
          showToast(readOf(e).state === "refused" ? t("setupRefused") : t("saveLost"));
        },
      );
  };
  const run = () => {
    const c = code.trim().toUpperCase();
    if (c === "") return;
    getSetup()
      .testRules(c)
      .then(
        (result) => {
          setTest({ code: c, result });
          useDesk.setState({ said: result === null ? t("noTicket", { code: c }) : t("testDone") });
        },
        () => showToast(t("saveLost")),
      );
  };
  const people = (setup?.agents ?? []).filter((a) => a.active && a.teams.length > 0);

  return (
    <Blocks>
      <Form title={t("rAbout")} span="half">
        <TextField label={t("rName")} value={name} onChange={setName} error={nameErr} />
        <ToggleField label={t("ruleOn")} on={active} onChange={setActive} />
      </Form>
      <Form
        title={t("rWhen")}
        sub={t("rWhenHint")}
        span="half"
        actions={[
          ...conds.map((_, i) => ({ label: t("removeCond", { n: i18n.number(i + 1) }), icon: X, disabled: conds.length < 2, onClick: () => setConds(conds.filter((__, j) => j !== i)) })),
          { label: t("addCondition"), icon: Plus, onClick: () => setConds([...conds, { field: "topic", op: "is", value: "" }]) },
        ]}
      >
        {conds.map((c, i) => {
          const n = i18n.number(i + 1);
          const opts = valueOptions(c.field);
          return (
            <fieldset key={i} className="bk-cond">
              <legend>{t("condN", { n })}</legend>
              <SelectField label={t("condField")} value={c.field} onChange={(v) => set(i, { field: v, value: "" })} options={RULE_FIELDS.map((f) => ({ value: f, label: t(`rf_${f}`) }))} />
              <SelectField label={t("condOp")} value={c.op} onChange={(v) => set(i, { op: v as Draft["op"] })} options={RULE_OPS.map((o) => ({ value: o, label: t(`op_${o}`) }))} />
              {needsValue(c) &&
                (opts !== undefined && !listOps(c.op) && c.op !== "contains" ? (
                  <SelectField label={t("condValue")} value={c.value} onChange={(v) => set(i, { value: v })} options={[{ value: "", label: t("pickOne") }, ...opts.map((o) => ({ value: o.id, label: o.name }))]} hint={valueErr(c) === "" ? undefined : valueErr(c)} />
                ) : (
                  <TextField label={t("condValue")} value={c.value} onChange={(v) => set(i, { value: v })} hint={listOps(c.op) ? t("condValuesHint") : undefined} error={valueErr(c)} mono={c.field === "serial" || c.field === "sender" || c.field === "domain"} />
                ))}
            </fieldset>
          );
        })}
      </Form>
      <Form title={t("rThen")} sub={t("rThenHint")} span="half">
        {tried && doesNothing && (
          <span className="bk-error" role="alert">
            {t("ruleNothingErr")}
          </span>
        )}
        <SelectField label={t("thenTeam")} value={team} onChange={setTeam} options={[{ value: "", label: t("thenKeep") }, ...(setup?.teams ?? []).map((x) => ({ value: x.id, label: x.name }))]} />
        <SelectField
          label={t("thenAssignee")}
          value={assignee}
          onChange={setAssignee}
          options={[{ value: "", label: t("thenKeep") }, { value: "@next", label: t("nextPerson") }, ...people.map((x) => ({ value: x.id, label: x.name }))]}
        />
        <SelectField label={t("thenPriority")} value={priority} onChange={setPriority} options={[{ value: "", label: t("thenKeep") }, ...["urgent", "high", "normal", "low"].map((p) => ({ value: p, label: t(`pr_${p}` as never) }))]} />
        <SelectField label={t("rTag")} value={tag} onChange={setTag} options={[{ value: "", label: t("none") }, ...(setup?.tags ?? []).map((x) => ({ value: x.id, label: x.name }))]} />
      </Form>
      <Form title={t("rTest")} sub={t("rTestHint")} span="half" actions={[{ label: t("rTestRun"), primary: true, onClick: run }]} onSubmit={run}>
        <TextField label={t("rTestLabel")} value={code} onChange={setCode} mono error={test !== null && test.result === null ? t("noTicket", { code: test.code }) : ""} />
      </Form>
      {test?.result != null && <TestResult result={test.result} />}
      <Form actions={[{ label: t("cancel"), onClick: () => toInboxes("rules") }, { label: t("save"), primary: true, onClick: save, disabled: busy }]} onSubmit={save}>
        {null}
      </Form>
    </Blocks>
  );
}

/** What the saved rules would do to a ticket that had just come in. Unsaved changes on the page aren't tested. */
function TestResult({ result }: { result: RuleTest }): ReactNode {
  const i18n = useDeskI18n();
  const { t } = i18n;
  const setup = useDesk((s) => s.setup);
  const rules = useRead(() => getSetup().rules(), []).read;
  const byId = useMemo(() => new Map(rules.state === "ready" ? rules.data.map((r) => [r.id, r]) : []), [rules]);
  const team = named(setup?.teams, result.team) ?? t("noTeam");
  const lines = [
    ...result.matched.map((id) => {
      const r = byId.get(id);
      return t("ruleHit", { n: i18n.number(r?.position ?? 0), name: r?.name ?? id });
    }),
    ...(result.priority === null ? [] : [t("testPriority", { p: t(`pr_${result.priority}` as never) })]),
    ...(result.spread ? [t("testSpread")] : result.assignee !== null ? [t("testAssignee", { who: named(setup?.agents, result.assignee) ?? "" })] : []),
    ...(result.tags.length === 0 ? [] : [t("testTags", { tags: result.tags.map((x) => named(setup?.tags, x)).join(", ") })]),
    ...(result.skipped.length === 0 ? [] : [t("testSkipped", { n: i18n.number(result.skipped.length) }, result.skipped.length)]),
  ];
  return (
    <Callout
      tone={result.matched.length === 0 ? "neutral" : "pos"}
      icon={Route}
      live
      title={result.matched.length === 0 ? t("wouldStay", { team }) : t("wouldGo", { team })}
      text={
        <ul className="bk-plain">
          {lines.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      }
    />
  );
}
