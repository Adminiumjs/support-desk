/**
 * SAVED REPLIES: the shared ones and the reader's own, never
 * another person's personal one; and the editor, with the placeholders the
 * server fills and what else a reply does when it is used.
 *
 * Anyone who answers tickets makes and changes their own; a shared one is
 * written only with the desk's saved-replies right (the server asks it for
 * every such write). Whether a placeholder can be filled is decided on a
 * real ticket, in the composer: here the editor warns of words in braces
 * that are no placeholder, and which ones can come out empty.
 */
import { CircleAlert, MessageSquareText, Plus, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";

import { fillPlaceholders } from "../desk-core/index.ts";
import { Blocks, Callout, Failed, Form, List, Pill, RadioField, Reading, Row, SelectField, Table, TextField, AreaField, Two } from "./blocks.tsx";
import { useDeskI18n, type DeskI18n } from "./i18n.tsx";
import { DeskError, DESK_STATES, PRIORITIES, isDeskState, isPriority, type Me, type Setup } from "./port.ts";
import { DESK_PLACEHOLDERS, type ReplyActions, type ReplyInput, type ReplyRecord } from "./records-port.ts";
import { getRecords, setHeading } from "./records-store.ts";
import { go, showToast, useDesk } from "./store.ts";
import { readOf, useRead, type Read } from "./use-read.ts";

const toReplies = (...path: string[]) => go(path.length === 0 ? { screen: "section", section: "replies" } : { screen: "section", section: "replies", path });

export function RepliesSection({ path }: { path: string[] }): ReactNode {
  const [first] = path;
  if (first === undefined) return <ReplyList />;
  return <ReplyEditor id={first === "new" ? null : first} />;
}

function Wait({ read, again }: { read: Read<unknown>; again: () => void }): ReactNode {
  const { t } = useDeskI18n();
  if (read.state === "loading") return <Reading />;
  if (read.state === "missing")
    return (
      <div className="q-empty">
        <h2>{t("repMissing")}</h2>
        <button type="button" onClick={() => toReplies()}>
          {t("repTitle")}
        </button>
      </div>
    );
  return <Failed refused={read.state === "refused"} onRetry={again} />;
}

/** Whose a reply is to this reader: everyone's, theirs, or (never listed) another person's. */
const visible = (r: ReplyRecord, me: Me | null): boolean => r.scope === "shared" || (me?.agentId !== null && r.ownerAgentId === me?.agentId);

/** What a reply does besides its words, worded. */
export function replyDoes(a: ReplyActions, setup: Setup | null, t: DeskI18n["t"]): string[] {
  const out: string[] = [];
  if (a.state !== null) out.push(t("doState", { st: t(`st_${a.state}`) }));
  if (a.priority !== null) out.push(t("doPriority", { p: t(`pr_${a.priority}`) }));
  if (a.assignee !== null) out.push(t("doAssign", { who: setup?.agents.find((x) => x.id === a.assignee)?.name ?? a.assignee }));
  if (a.team !== null) out.push(t("doTeam", { team: setup?.teams.find((x) => x.id === a.team)?.name ?? a.team }));
  if (a.tag !== null) out.push(t("doTag", { tag: setup?.tags.find((x) => x.id === a.tag)?.name ?? a.tag }));
  return out;
}

// ── the list ────────────────────────────────────────────────────────────

function ReplyList(): ReactNode {
  const { t } = useDeskI18n();
  const me = useDesk((s) => s.me);
  const setup = useDesk((s) => s.setup);
  const { read, again } = useRead(() => getRecords().replies(), []);
  const mine = useMemo(() => (read.state === "ready" ? read.data.filter((r) => visible(r, me)) : null), [read, me]);
  useEffect(() => {
    setHeading(t("repTitle"), mine === null ? "" : t("repSub", {}, mine.length));
  }, [mine, t]);
  if (mine === null) return <Wait read={read} again={again} />;
  const add = me?.works === true ? [{ label: t("newReply"), icon: Plus, primary: true, onClick: () => toReplies("new") }] : [];
  if (mine.length === 0)
    return (
      <Blocks>
        <Callout tone="neutral" icon={MessageSquareText} title={t("repNone")} text={t("repNoneText")} actions={add} />
      </Blocks>
    );
  return (
    <Blocks>
      <Table
        label={t("repTitle")}
        actions={add}
        columns={[{ label: t("rName") }, { label: t("rScope"), width: "140px" }, { label: t("rDoes") }]}
        rows={mine.map((r) => {
          const does = replyDoes(r.actions, setup, t);
          return {
            key: r.id,
            onOpen: () => toReplies(r.id),
            cells: [
              <Two key="n" text={r.name} sub={r.body} strong />,
              <span key="s" className="bk-pills">
                <Pill tone={r.scope === "shared" ? "info" : "neutral"}>{r.scope === "shared" ? t("shared") : t("yours")}</Pill>
                {!r.active && <Pill tone="warn">{t("replyInactive")}</Pill>}
              </span>,
              <span key="d" className="bk-chips">
                {(does.length === 0 ? [t("nothingElse")] : does).map((d) => (
                  <span key={d} className="bk-chip">
                    {d}
                  </span>
                ))}
              </span>,
            ],
          };
        })}
        foot={t("repFoot")}
      />
    </Blocks>
  );
}

// ── the editor ──────────────────────────────────────────────────────────

const EMPTY: ReplyInput = { name: "", body: "", scope: "personal", active: true, actions: { state: null, priority: null, assignee: null, team: null, tag: null } };
const PH_WORD: Record<(typeof DESK_PLACEHOLDERS)[number], "ph_customer_name" | "ph_customer_first" | "ph_ticket_code" | "ph_ticket_subject" | "ph_agent_name" | "ph_business"> = {
  "customer.name": "ph_customer_name",
  "customer.first_name": "ph_customer_first",
  "ticket.code": "ph_ticket_code",
  "ticket.subject": "ph_ticket_subject",
  "agent.name": "ph_agent_name",
  business: "ph_business",
};
/** Empty on a ticket whose customer gave no name: sending is refused there until the placeholder is taken out. */
const MAY_BE_EMPTY = new Set(["customer.name", "customer.first_name"]);

function ReplyEditor({ id }: { id: string | null }): ReactNode {
  const { t } = useDeskI18n();
  const me = useDesk((s) => s.me);
  const setup = useDesk((s) => s.setup);
  const { read, again } = useRead(async () => (id === null ? null : ((await getRecords().replies()).find((r) => r.id === id) ?? Promise.reject(new DeskError(404, "NOT_FOUND")))), [id]);
  const was = read.state === "ready" ? read.data : null;
  const [draft, setDraft] = useState<ReplyInput | null>(id === null ? EMPTY : null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (was !== null) setDraft({ name: was.name, body: was.body, scope: was.scope, active: was.active, actions: was.actions });
  }, [was]);
  useEffect(() => {
    setHeading(was?.name ?? (id === null ? t("newReply") : t("repTitle")), t("macroSub"));
  }, [was, id, t]);
  const filled = useMemo(() => fillPlaceholders(draft?.body ?? "", Object.fromEntries(DESK_PLACEHOLDERS.map((p) => [p, "x"]))), [draft?.body]);

  if (id !== null && was === null) return <Wait read={read.state === "ready" ? { state: "missing" } : read} again={again} />;
  if (draft === null) return <Reading />;
  const mayShared = me?.rights.macros === true;
  const mine = was === null || (was.scope === "personal" && was.ownerAgentId !== null && was.ownerAgentId === me?.agentId);
  const writes = me?.works === true && (mine || mayShared) && (was === null || was.scope === "personal" ? true : mayShared);
  const used = DESK_PLACEHOLDERS.filter((p) => draft.body.includes(`{{${p}}}`) || new RegExp(`\\{\\{\\s*${p.replace(".", "\\.")}\\s*\\}\\}`).test(draft.body));
  const maybeEmpty = used.filter((p) => MAY_BE_EMPTY.has(p));
  const act = <K extends keyof ReplyActions>(k: K, v: ReplyActions[K]) => setDraft({ ...draft, actions: { ...draft.actions, [k]: v } });

  const save = (): void => {
    if (draft.name.trim() === "") {
      setError(t("errName"));
      return;
    }
    setError("");
    setSaving(true);
    getRecords()
      .saveReply(id, draft)
      .then(
        () => {
          showToast(t("replySaved", { name: draft.name.trim() }));
          toReplies();
        },
        (e: unknown) => showToast(readOf(e).state === "refused" ? t("replyRefused") : t("saveLost")),
      )
      .finally(() => setSaving(false));
  };
  const remove = (): void => {
    if (id === null || !window.confirm(t("replyRemoveAsk", { name: draft.name }))) return;
    getRecords()
      .removeReply(id)
      .then(
        () => {
          showToast(t("replyRemoved", { name: draft.name }));
          toReplies();
        },
        (e: unknown) => showToast(readOf(e).state === "refused" ? t("replyRefused") : t("saveLost")),
      );
  };
  const assignee = draft.actions.assignee !== null ? `a:${draft.actions.assignee}` : draft.actions.team !== null ? `t:${draft.actions.team}` : "";

  return (
    <Blocks>
      {!writes && <Callout tone="neutral" icon={MessageSquareText} title={was?.scope === "shared" ? t("replySharedReadOnly") : t("replyReadOnly")} />}
      {filled.unknown.length > 0 && <Callout tone="danger" icon={CircleAlert} title={t("phUnknownTitle")} text={t("phUnknown", { k: filled.unknown.map((u) => `{{${u}}}`).join(", ") })} />}
      <Form title={t("rBody")} span="half">
        <TextField label={t("rName")} value={draft.name} error={error} onChange={(name) => setDraft({ ...draft, name })} />
        <AreaField label={t("rBody")} value={draft.body} rows={8} hint={maybeEmpty.length > 0 ? t("phMayEmpty", { k: maybeEmpty.map((p) => `{{${p}}}`).join(", ") }) : t("rBodyHint")} onChange={(body) => setDraft({ ...draft, body })} />
        <RadioField
          label={t("rScope")}
          value={draft.scope}
          disabled={!writes || id !== null && !mayShared}
          onChange={(v) => setDraft({ ...draft, scope: v === "shared" ? "shared" : "personal" })}
          options={[
            ...(mayShared || draft.scope === "shared" ? [{ value: "shared", label: t("shared"), sub: t("sharedHint") }] : []),
            { value: "personal", label: t("personal"), sub: t("personalHint") },
          ]}
        />
        <label className="bk-check">
          <input type="checkbox" checked={draft.active} disabled={!writes} onChange={(e) => setDraft({ ...draft, active: e.target.checked })} />
          <span>{t("replyOn")}</span>
        </label>
      </Form>
      <List title={t("rPlaceholders")} span="half" hint={t("phHint")}>
        {DESK_PLACEHOLDERS.map((p) => (
          <Row
            key={p}
            title={<span className="mono">{`{{${p}}}`}</span>}
            sub={
              MAY_BE_EMPTY.has(p) ? (
                <>
                  {t(PH_WORD[p])}
                  <br />
                  {t("phCanBeEmpty")}
                </>
              ) : (
                t(PH_WORD[p])
              )
            }
            actions={writes ? [{ label: t("insert"), name: t("insertOf", { k: `{{${p}}}` }), onClick: () => { setDraft({ ...draft, body: `${draft.body}${draft.body === "" || draft.body.endsWith(" ") || draft.body.endsWith("\n") ? "" : " "}{{${p}}}` }); useDesk.setState({ said: t("insertedPh", { k: `{{${p}}}` }) }); } }] : []}
          />
        ))}
      </List>
      <Form
        title={t("rAlso")}
        actions={[
          ...(id !== null && writes ? [{ label: t("replyRemove"), icon: Trash2, danger: true, onClick: remove }] : []),
          { label: t("cancel"), onClick: () => toReplies() },
          ...(writes ? [{ label: t("save"), primary: true, disabled: saving, onClick: save }] : []),
        ]}
      >
        <SelectField
          label={t("d_state")}
          value={draft.actions.state ?? ""}
          onChange={(v) => act("state", isDeskState(v) ? v : null)}
          options={[{ value: "", label: t("dontChange") }, ...DESK_STATES.filter((s) => s !== "new" && s !== "closed").map((s) => ({ value: s, label: t(`st_${s}`) }))]}
        />
        <SelectField label={t("d_priority")} value={draft.actions.priority ?? ""} onChange={(v) => act("priority", isPriority(v) ? v : null)} options={[{ value: "", label: t("dontChange") }, ...PRIORITIES.map((p) => ({ value: p, label: t(`pr_${p}`) }))]} />
        <SelectField
          label={t("d_assignee")}
          value={assignee}
          onChange={(v) => setDraft({ ...draft, actions: { ...draft.actions, assignee: v.startsWith("a:") ? v.slice(2) : null, team: v.startsWith("t:") ? v.slice(2) : null } })}
          options={[{ value: "", label: t("dontChange") }]}
          groups={[
            { label: t("people"), options: (setup?.agents ?? []).filter((a) => a.active || `a:${a.id}` === assignee).map((a) => ({ value: `a:${a.id}`, label: a.name })) },
            { label: t("teamsLabel"), options: (setup?.teams ?? []).map((x) => ({ value: `t:${x.id}`, label: x.name })) },
          ]}
          hint={t("assigneeHint")}
        />
        <SelectField label={t("rTag")} value={draft.actions.tag ?? ""} onChange={(v) => act("tag", v === "" ? null : v)} options={[{ value: "", label: t("none") }, ...(setup?.tags ?? []).map((x) => ({ value: x.id, label: x.name }))]} />
      </Form>
    </Blocks>
  );
}
