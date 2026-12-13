/**
 * The ticket's dialogs: assign, each rail row's list, the saved-reply picker
 * (filled by the server, inserted at the cursor), the chat it came from, and
 * merge (pick, preview, refused), and Mark as spam. A list offers only what the server would
 * take: the hand states, the people of the ticket's team.
 */
import { Check, CircleAlert, CircleCheck, Eye, OctagonAlert, UserMinus, Zap } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";

import { Frame } from "./Dialogs.tsx";
import { useDeskI18n, type DeskKey } from "./i18n.tsx";
import { HAND_STATES, PRIORITIES, type FilledReply, type PastTicket, type Priority, type TicketView } from "./port.ts";
import { getPort, showToast, useDesk } from "./store.ts";
import { notSpamSaying, whyOf } from "./Ticket.tsx";
import { initialsOf } from "./tiles.ts";
import { changeTicket, closeTicketDialog, insertReply, loadReplies, markSpam, mergeInto, openTicketDialog, useTicket, type TicketDialog } from "./ticket-store.ts";

export function TicketDialogs(): ReactNode {
  const dialog = useTicket((s) => s.dialog);
  const view = useTicket((s) => s.view);
  if (dialog === null || view === null) return null;
  switch (dialog.kind) {
    case "assign":
      return <AssignOne view={view} />;
    case "row":
      return <RowDialog view={view} row={dialog.row} />;
    case "picker":
      return <Picker view={view} />;
    case "chat":
      return <ChatSheet view={view} />;
    case "mergePick":
      return <MergePick view={view} />;
    case "mergePreview":
      return <MergePreview view={view} dialog={dialog} />;
    case "mergeRefused":
      return <MergeRefused view={view} dialog={dialog} />;
    case "spam":
      return <SpamDialog view={view} />;
  }
}

/** Mark as spam, said plainly: nobody is told and nothing goes. Undo is Not spam, for a person who may let mail back in. */
function SpamDialog({ view }: { view: TicketView }): ReactNode {
  const { t } = useDeskI18n();
  const me = useDesk((s) => s.me);
  const [busy, setBusy] = useState(false);
  const tk = view.ticket;
  const mark = async () => {
    setBusy(true);
    const code = await markSpam();
    setBusy(false);
    if (code !== null) {
      showToast(t("refusedLine", { why: whyOf(code, t) }));
      return;
    }
    const undo = me?.rights.release === true ? { label: t("undo"), on: () => void notSpamSaying(tk.code, false, tk.email, t) } : undefined;
    showToast(t("toastSpam", { code: tk.code }), undo);
  };
  return (
    <Frame title={t("spamTitle", { code: tk.code })} onClose={closeTicketDialog}>
      <p className="dialog-lead">{t("spamLead")}</p>
      <ul className="dialog-items">
        {(["spam1", "spam2", "spam3", me?.rights.release === true ? "spamSender" : "spamOnlyThis"] as const).map((k) => (
          <li key={k} className="dialog-item static">
            <Check size={16} aria-hidden />
            <span className="dialog-item-text">{t(k)}</span>
          </li>
        ))}
      </ul>
      <div className="dialog-actions">
        <button type="button" className="btn" onClick={closeTicketDialog}>
          {t("cancel")}
        </button>
        <button type="button" className="btn primary danger" disabled={busy} onClick={() => void mark()}>
          {t("bSpam")}
        </button>
      </div>
    </Frame>
  );
}

const said = (code: string | null, ok: string, t: ReturnType<typeof useDeskI18n>["t"]) => showToast(code === null ? ok : t("refusedLine", { why: whyOf(code, t) }));

function AssignOne({ view }: { view: TicketView }): ReactNode {
  const { t } = useDeskI18n();
  const me = useDesk((s) => s.me);
  const setup = useDesk((s) => s.setup);
  const tk = view.ticket;
  const people = (setup?.agents ?? []).filter((a) => a.active && (tk.teamId === null || a.teams.includes(tk.teamId)));
  return (
    <Frame title={`${t("assignTitle")} · ${tk.code}`} onClose={closeTicketDialog}>
      <p className="dialog-lead">{people.length === 0 ? t("assignNoOne") : t("assignOnlyTeam")}</p>
      <ul className="dialog-items">
        {people.map((a) => (
          <li key={a.id}>
            <button
              type="button"
              className="dialog-item"
              aria-current={a.id === tk.assigneeId ? "true" : undefined}
              onClick={() => void changeTicket(a.id === me?.agentId && me.rights.assign !== true ? { kind: "take" } : { kind: "assign", assignee: a.id }).then((code) => said(code, t("toastAssignedOne", { code: tk.code, who: a.name }), t))}
            >
              <span className="who" data-tint={a.tint} aria-hidden>
                {a.initials}
              </span>
              <span className="dialog-item-text">
                {a.name}
                {a.id === tk.assigneeId && <span className="sub">{t("d_assignee")}</span>}
              </span>
            </button>
          </li>
        ))}
        {tk.assigneeId !== null && (
          <li>
            <button type="button" className="dialog-item" onClick={() => void changeTicket({ kind: "assign", assignee: null }).then((code) => said(code, t("toastUnassignedOne", { code: tk.code }), t))}>
              <UserMinus size={16} aria-hidden />
              <span className="dialog-item-text">{t("nobodyUnassign")}</span>
            </button>
          </li>
        )}
      </ul>
      <div className="dialog-actions">
        <button type="button" className="btn" onClick={closeTicketDialog}>
          {t("cancel")}
        </button>
      </div>
    </Frame>
  );
}

function RowDialog({ view, row }: { view: TicketView; row: "state" | "priority" | "team" | "tags" }): ReactNode {
  const { t } = useDeskI18n();
  const setup = useDesk((s) => s.setup);
  const tk = view.ticket;
  const [tags, setTags] = useState<string[]>(view.tags);
  if (row === "state") {
    return (
      <Frame title={`${t("stateTitle")} · ${tk.code}`} onClose={closeTicketDialog}>
        <ul className="dialog-items">
          {HAND_STATES.map((st) => (
            <li key={st}>
              <button
                type="button"
                className="dialog-item"
                aria-current={tk.state === st ? "true" : undefined}
                onClick={() => void changeTicket({ kind: "state", state: st }).then((code) => said(code, t("toastStateOne", { code: tk.code, st: t(`st_${st}` as DeskKey) }), t))}
              >
                <span className="dialog-item-text">{t(`st_${st}` as DeskKey)}</span>
              </button>
            </li>
          ))}
        </ul>
        <div className="dialog-actions">
          <button type="button" className="btn" onClick={closeTicketDialog}>
            {t("cancel")}
          </button>
        </div>
      </Frame>
    );
  }
  if (row === "priority") {
    return (
      <Frame title={`${t("prioTitle")} · ${tk.code}`} onClose={closeTicketDialog}>
        <ul className="dialog-items">
          {PRIORITIES.map((p: Priority) => (
            <li key={p}>
              <button
                type="button"
                className="dialog-item"
                aria-current={tk.priority === p ? "true" : undefined}
                onClick={() => void changeTicket({ kind: "priority", priority: p }).then((code) => said(code, t("toastPrio", { p: t(`pr_${p}` as DeskKey) }), t))}
              >
                <span className={`prio prio-${p}`} aria-hidden />
                <span className="dialog-item-text">{t(`pr_${p}` as DeskKey)}</span>
              </button>
            </li>
          ))}
        </ul>
        <div className="dialog-actions">
          <button type="button" className="btn" onClick={closeTicketDialog}>
            {t("cancel")}
          </button>
        </div>
      </Frame>
    );
  }
  if (row === "team") {
    return (
      <Frame title={`${t("teamTitle")} · ${tk.code}`} onClose={closeTicketDialog}>
        <p className="dialog-lead">{t("teamLeaves")}</p>
        <ul className="dialog-items">
          {(setup?.teams ?? []).map((team) => (
            <li key={team.id}>
              <button
                type="button"
                className="dialog-item"
                aria-current={tk.teamId === team.id ? "true" : undefined}
                onClick={() => void changeTicket({ kind: "team", team: team.id }).then((code) => said(code, t("toastTeam", { team: team.name }), t))}
              >
                <span className="dialog-item-text">{team.name}</span>
              </button>
            </li>
          ))}
        </ul>
        <div className="dialog-actions">
          <button type="button" className="btn" onClick={closeTicketDialog}>
            {t("cancel")}
          </button>
        </div>
      </Frame>
    );
  }
  const add = tags.filter((g) => !view.tags.includes(g));
  const remove = view.tags.filter((g) => !tags.includes(g));
  return (
    <Frame title={`${t("tagsTitle")} · ${tk.code}`} onClose={closeTicketDialog}>
      <ul className="dialog-items">
        {(setup?.tags ?? []).map((g) => (
          <li key={g.id}>
            <label className="dialog-item check">
              <input type="checkbox" checked={tags.includes(g.id)} onChange={() => setTags((now) => (now.includes(g.id) ? now.filter((x) => x !== g.id) : [...now, g.id]))} />
              <span className="dialog-item-text">{g.name}</span>
            </label>
          </li>
        ))}
      </ul>
      <div className="dialog-actions">
        <button type="button" className="btn" onClick={closeTicketDialog}>
          {t("cancel")}
        </button>
        <button type="button" className="btn primary" disabled={add.length + remove.length === 0} onClick={() => void changeTicket({ kind: "tags", add, remove }).then((code) => said(code, t("toastTags"), t))}>
          {t("save")}
        </button>
      </div>
    </Frame>
  );
}

function Picker({ view }: { view: TicketView }): ReactNode {
  const { t } = useDeskI18n();
  const setup = useDesk((s) => s.setup);
  const replies = useTicket((s) => s.replies);
  const [q, setQ] = useState("");
  const [pick, setPick] = useState<string | null>(null);
  const [filled, setFilled] = useState<{ id: string; f: FilledReply } | null>(null);
  // Where the cursor was in the reply when the picker opened: the words go there.
  const [at] = useState(() => {
    const box = document.getElementById("hd-reply") as HTMLTextAreaElement | null;
    return box === null ? null : { start: box.selectionStart, end: box.selectionEnd };
  });
  useEffect(() => {
    void loadReplies();
  }, []);
  const list = useMemo(() => (replies ?? []).filter((r) => r.name.toLowerCase().includes(q.trim().toLowerCase())), [replies, q]);
  const cur = list.find((r) => r.id === pick) ?? list[0];
  useEffect(() => {
    if (cur === undefined) return;
    let live = true;
    void getPort()
      .fillReply(view.ticket.id, cur.id)
      .then((f) => live && setFilled({ id: cur.id, f }))
      .catch(() => live && setFilled(null));
    return () => {
      live = false;
    };
  }, [cur, view.ticket.id]);
  const f = filled !== null && cur !== undefined && filled.id === cur.id ? filled.f : null;
  const does: string[] = [];
  if (cur !== undefined) {
    const a = cur.actions;
    if (a.state !== null) does.push(t("doState", { st: t(`st_${a.state}` as DeskKey) }));
    if (a.priority !== null) does.push(t("doPriority", { p: t(`pr_${a.priority}` as DeskKey) }));
    if (a.team !== null) does.push(t("doTeam", { team: setup?.teams.find((x) => x.id === a.team)?.name ?? a.team }));
    if (a.assignee !== null) does.push(t("doAssign", { who: setup?.agents.find((x) => x.id === a.assignee)?.name ?? a.assignee }));
    if (a.tag !== null) does.push(t("doTag", { tag: setup?.tags.find((x) => x.id === a.tag)?.name ?? a.tag }));
  }
  const blocked = f === null || f.missing.length > 0 || f.unknown.length > 0;
  return (
    <Frame title={t("pickerTitle")} onClose={closeTicketDialog} wide>
      <label className="dialog-field">
        {t("pickerSearch")}
        <input id="pk-q" type="search" value={q} onChange={(e) => setQ(e.target.value)} />
      </label>
      {replies !== null && list.length === 0 && <p className="dialog-lead">{t("pickerNone")}</p>}
      <div className="picker">
        <ul className="dialog-items picker-list" role="radiogroup" aria-label={t("pickerTitle")}>
          {list.map((r) => (
            <li key={r.id}>
              <button type="button" role="radio" aria-checked={cur?.id === r.id} className="dialog-item" onClick={() => setPick(r.id)}>
                <span className="radio" aria-hidden />
                <span className="dialog-item-text">
                  {r.name}
                  <span className="sub">{t(r.scope === "shared" ? "shared" : "personal")}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
        {cur !== undefined && (
          <div className="picker-preview">
            <span className="picker-label">{t("previewFor", { code: view.ticket.code })}</span>
            <pre dir="auto">{f?.text ?? cur.body}</pre>
            <div className="callout tone-neutral">
              <Zap size={16} aria-hidden />
              <span>
                <strong>{t("alsoDoes")}</strong> {does.length > 0 ? does.join(" ") : t("nothingElse")}
              </span>
            </div>
            {f !== null && f.missing.length > 0 && (
              <div className="callout tone-danger" role="status">
                <CircleAlert size={16} aria-hidden />
                <span>{t("cantFill", { k: f.missing.join(", "), code: view.ticket.code })}</span>
              </div>
            )}
            {f !== null && f.unknown.length > 0 && (
              <div className="callout tone-danger" role="status">
                <CircleAlert size={16} aria-hidden />
                <span>{t("unknownPh", { k: f.unknown.join(", ") })}</span>
              </div>
            )}
          </div>
        )}
      </div>
      <div className="dialog-actions">
        <button type="button" className="btn" onClick={closeTicketDialog}>
          {t("cancel")}
        </button>
        <button
          type="button"
          className="btn primary"
          disabled={blocked}
          onClick={() => {
            if (cur === undefined || f === null) return;
            insertReply(cur, f, at);
            showToast(t("inserted", { name: cur.name }));
            setTimeout(() => document.getElementById("hd-reply")?.focus(), 0);
          }}
        >
          {t("insert")}
        </button>
      </div>
    </Frame>
  );
}

function ChatSheet({ view }: { view: TicketView }): ReactNode {
  const i18n = useDeskI18n();
  const { t } = i18n;
  const setup = useDesk((s) => s.setup);
  const id = view.events.find((e) => e.kind === "chat" || e.kind === "transcript")?.data["from"];
  const replyOn = !(view.ticket.source === "chat" && view.ticket.addressState === "unverified") && view.ticket.addressState !== "pending";
  const visitor = view.ticket.name ?? t("visitor");
  return (
    <Frame title={typeof id === "string" ? t("chatSheetTitle", { id }) : t("chatSheetTitleNoId")} onClose={closeTicketDialog} wide>
      <p className="dialog-lead">{t("chatSheetLead")}</p>
      <ul className="dialog-items chat-lines">
        {view.chat.map((line) => {
          const agent = line.side === "agent" ? setup?.agents.find((a) => a.id === view.ticket.assigneeId) : undefined;
          const name = line.side === "visitor" ? visitor : line.side === "agent" ? (agent?.name ?? t("someone")) : t("theDesk");
          return (
            <li key={line.id} className="chat-line">
              <span className={line.side === "visitor" ? "who customer" : "who"} data-tint={agent?.tint} aria-hidden>
                {line.side === "visitor" ? initialsOf(visitor) : (agent?.initials ?? "")}
              </span>
              <span className="dialog-item-text">
                <span className="chat-line-head">
                  <strong dir="auto">{name}</strong>
                  <span className="mono">{i18n.time(line.at)}</span>
                </span>
                <span dir="auto">{line.body}</span>
              </span>
            </li>
          );
        })}
      </ul>
      <div className="callout tone-neutral">
        <Eye size={16} aria-hidden />
        <span>{t(replyOn ? "readOnly" : "readOnlyOff")}</span>
      </div>
      <div className="dialog-actions">
        <button type="button" className="btn primary" onClick={closeTicketDialog}>
          {t("close")}
        </button>
      </div>
    </Frame>
  );
}

function MergePick({ view }: { view: TicketView }): ReactNode {
  const i18n = useDeskI18n();
  const { t } = i18n;
  const [list, setList] = useState<PastTicket[] | null>(null);
  const [q, setQ] = useState("");
  const [pick, setPick] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void getPort()
      .mergeCandidates(view.ticket.id)
      .then((l) => live && setList(l))
      .catch(() => live && setList([]));
    return () => {
      live = false;
    };
  }, [view.ticket.id]);
  const shown = (list ?? []).filter((x) => `${x.code} ${x.subject}`.toLowerCase().includes(q.trim().toLowerCase()));
  const chosen = shown.find((x) => x.id === pick) ?? (shown.length === 1 ? shown[0] : undefined);
  return (
    <Frame title={t("mergeIntoTitle", { code: view.ticket.code })} onClose={closeTicketDialog}>
      <p className="dialog-lead">{t("mergePick", { name: view.ticket.name ?? t("noName") })}</p>
      {(list?.length ?? 0) > 8 && (
        <label className="dialog-field">
          {t("mergeSearch")}
          <input id="mg-q" type="search" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
      )}
      {list !== null && list.length === 0 && <p className="dialog-lead">{t("mergeNone")}</p>}
      <ul className="dialog-items" role="radiogroup" aria-label={t("mergeSearch")}>
        {shown.map((x) => (
          <li key={x.id}>
            <button type="button" role="radio" aria-checked={chosen?.id === x.id} className="dialog-item" onClick={() => setPick(x.id)}>
              <span className="radio" aria-hidden />
              <span className="dialog-item-text">
                <span dir="auto">{x.subject}</span>
                <span className="sub">
                  <span className="mono">{x.code}</span> · {t("openedOn", { d: i18n.day(x.createdAt) })}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      <div className="dialog-actions">
        <button type="button" className="btn" onClick={closeTicketDialog}>
          {t("cancel")}
        </button>
        <button
          type="button"
          className="btn primary"
          disabled={chosen === undefined}
          onClick={() => {
            if (chosen === undefined) return;
            openTicketDialog({ kind: "mergePreview", into: chosen, view: null });
            void getPort()
              .ticket(chosen.code)
              .then((v) => useTicket.setState((s) => (s.dialog?.kind === "mergePreview" && s.dialog.into.id === chosen.id ? { dialog: { ...s.dialog, view: v } } : {})))
              .catch(() => undefined);
          }}
        >
          {t("mergeNext")}
        </button>
      </div>
    </Frame>
  );
}

function MergePreview({ view, dialog }: { view: TicketView; dialog: Extract<TicketDialog, { kind: "mergePreview" }> }): ReactNode {
  const i18n = useDeskI18n();
  const { t } = i18n;
  const setup = useDesk((s) => s.setup);
  const [busy, setBusy] = useState(false);
  const into = dialog.into;
  const both = [...view.messages.map((m) => ({ m, from: view.ticket.code, name: view.ticket.name })), ...(dialog.view?.messages ?? []).map((m) => ({ m, from: null as string | null, name: dialog.view?.ticket.name ?? null }))]
    .filter((x) => x.m.side !== "system")
    .sort((a, b) => a.m.createdAt.localeCompare(b.m.createdAt));
  return (
    <Frame title={t("mergePreview", { a: view.ticket.code, b: into.code })} onClose={closeTicketDialog} wide>
      <div className="callout tone-pos">
        <CircleCheck size={16} aria-hidden />
        <span>{t("sameCustomer", { name: view.ticket.name ?? t("noName") })}</span>
      </div>
      <ul className="dialog-items merge-lines">
        {both.map(({ m, from, name }) => {
          const agent = m.side === "agent" ? setup?.agents.find((a) => a.id === m.authorId) : undefined;
          const who = m.side === "customer" ? (name ?? t("noName")) : (agent?.name ?? t("someone"));
          return (
            <li key={`${from ?? into.code}-${m.id}`} className="chat-line">
              <span className={m.side === "customer" ? "who customer" : "who"} data-tint={agent?.tint} aria-hidden>
                {m.side === "customer" ? initialsOf(who) : (agent?.initials ?? "")}
              </span>
              <span className="dialog-item-text">
                <span className="chat-line-head">
                  <strong dir="auto">{who}</strong>
                  {(from !== null || m.mergedFrom !== null) && <span className="tk-tag">{t("fromTicket", { code: from ?? m.mergedFrom ?? "" })}</span>}
                  <span className="mono">{`${i18n.day(m.createdAt)} ${i18n.time(m.createdAt)}`}</span>
                </span>
                <span dir="auto" className="merge-text">
                  {m.body}
                </span>
              </span>
            </li>
          );
        })}
      </ul>
      <div className="dialog-actions">
        <button type="button" className="btn" onClick={() => openTicketDialog({ kind: "mergePick" })}>
          {t("back")}
        </button>
        <button
          type="button"
          className="btn primary"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void mergeInto(into).then((code) => {
              setBusy(false);
              if (code === null) showToast(t("toastMerged", { a: view.ticket.code, b: into.code }));
              else if (code === "LOST") showToast(t("lostMaybe"));
            });
          }}
        >
          {t("mergeDo")}
        </button>
      </div>
    </Frame>
  );
}

function MergeRefused({ view, dialog }: { view: TicketView; dialog: Extract<TicketDialog, { kind: "mergeRefused" }> }): ReactNode {
  const { t } = useDeskI18n();
  return (
    <Frame title={t("mergeIntoTitle", { code: view.ticket.code })} onClose={closeTicketDialog}>
      <ul className="dialog-items">
        {[
          { code: view.ticket.code, subject: view.ticket.subject },
          { code: dialog.into.code, subject: dialog.into.subject },
        ].map((x) => (
          <li key={x.code} className="dialog-item static">
            <span className="dialog-item-text">
              <span dir="auto">{x.subject}</span>
              <span className="sub mono">{x.code}</span>
            </span>
          </li>
        ))}
      </ul>
      <div className="callout tone-danger" role="alert">
        <OctagonAlert size={16} aria-hidden />
        <span>
          <strong>{t("mergeRefused")}</strong> {whyOf(dialog.code, t)}
        </span>
      </div>
      <div className="dialog-actions">
        <button type="button" className="btn primary" onClick={closeTicketDialog}>
          {t("close")}
        </button>
        <button type="button" className="btn" disabled>
          {t("mergeDo")}
        </button>
      </div>
    </Frame>
  );
}
