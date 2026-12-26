/**
 * THE TICKET WORKSPACE: the queue beside it, the ticket's head and actions,
 * its banners and timeline, the composer, and the rail (details, facts,
 * targets, people, customer). On a phone the rail moves under a Details tab.
 *
 * Every action offered is one the reader may take on this ticket in its
 * state (`ticketActions`); the server still decides, and a refusal is worded
 * from its code. A merged ticket offers nothing and runs no clock.
 */
import {
  Ban,
  CheckCheck,
  CircleAlert,
  CircleCheck,
  CircleDot,
  Clock,
  CornerDownRight,
  Dot,
  Download,
  File as FileIcon,
  Hand,
  Lock,
  MailCheck,
  MailOpen,
  MailQuestion,
  MailX,
  Merge,
  MessageSquareText,
  MessagesSquare,
  Paperclip,
  Pause,
  Plus,
  Reply,
  Send,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Mail,
  Split,
  Star,
  Tag,
  Text,
  Timer,
  TriangleAlert,
  Undo2,
  UserCheck,
  UserPlus,
  Users,
  X,
  BadgeCheck,
  Check,
  Link,
  UserX,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { returnRecordFor } from "../add-ons/records.ts";
import { AddOnSlot } from "../add-ons/slot.tsx";

import { useDeskI18n, type DeskI18n, type DeskKey } from "./i18n.tsx";
import type { ClockRead, DeskState, LineClock, TicketEvent, TicketMessage, TicketView } from "./port.ts";
import { getRecords } from "./records-store.ts";
import { getPort, go, showToast, useDesk } from "./store.ts";
import { initialsOf } from "./tiles.ts";
import { TicketDialogs } from "./TicketDialogs.tsx";
import { autoMail, isErased, isPicture, replyBlock, ticketActions, ticketName, type TicketAction } from "./ticket-read.ts";
import {
  addNote,
  askToConfirm,
  attach,
  cancelSplit,
  changeCc,
  changeTicket,
  closeTicketView,
  draftOf,
  discardHeld,
  followUp,
  letBackIn,
  makeSplit,
  openTicketDialog,
  openTicketView,
  removeFile,
  resendMail,
  reviewHeld,
  sendReply,
  setAfter,
  setMode,
  setTab,
  tickSplit,
  toggleOriginal,
  undoMerge,
  useTicket,
  writeNote,
  writeReply,
  type HandState,
  type Problem,
  type RowKind,
} from "./ticket-store.ts";
import { chipOf, STATE_TONE, type Chip, type Tone } from "./words.ts";

const VIA = new Set(["email", "web", "portal", "chat", "staff"]);
const AFTER: readonly HandState[] = ["open", "waiting", "on_hold", "solved"];

/** A moment as the timeline shows it: "Tue 17 Nov 10:16". */
const whenOf = (i18n: DeskI18n, iso: string): string => `${i18n.day(iso)} ${i18n.time(iso)}`;
const firstOf = (name: string | null, i18n: DeskI18n): string => (name?.trim().split(/\s+/)[0] ?? "") || i18n.t("noName");

/** A refusal's words, from the server's code. */
/** Ask the customer to confirm their address, and say how it went. */
function askSaying(email: string | null, business: string, t: DeskI18n["t"]): Promise<void> {
  return askToConfirm().then((done) => {
    showToast(typeof done === "string" ? t("refusedLine", { why: whyOf(done, t) }) : t("confirmSent", { email: email ?? "", business }));
  });
}

export function whyOf(code: string, t: DeskI18n["t"]): string {
  const key = `why_code_${code}` as DeskKey;
  const said = t(key);
  return said === key ? t("why_code_other") : said;
}

export function problemText(problem: Problem, t: DeskI18n["t"]): string {
  if (problem.kind === "write") return t("writeFirst");
  if (problem.kind === "lost") return t("sendLost");
  if (problem.kind === "maybe") return t("lostMaybe");
  return t("refusedLine", { why: whyOf(problem.code, t) });
}

/** The clock that decides the head's chip: the most urgent live round. */
function decidingClock(clocks: readonly ClockRead[]): LineClock | null {
  const live = clocks.filter((c) => c.state === "missed" || c.state === "at_risk" || c.state === "ok" || c.state === "paused");
  const rank = { missed: 0, at_risk: 1, ok: 2, paused: 3 } as const;
  const best = [...live].sort((a, b) => rank[a.state as keyof typeof rank] - rank[b.state as keyof typeof rank] || (a.left ?? 0) - (b.left ?? 0))[0];
  if (best === undefined || best.target === null) return null;
  return { name: best.name, basis: best.basis, band: best.state as LineClock["band"], target: best.target, left: best.left ?? 0, dueAt: best.dueAt, noHours: best.noHours };
}

export function ChipIcon({ chip, size = 12 }: { chip: Chip; size?: number }): ReactNode {
  switch (chip.icon) {
    case "missed":
      return <CircleAlert size={size} aria-hidden />;
    case "paused":
      return <Pause size={size} aria-hidden />;
    case "risk":
      return <Timer size={size} aria-hidden />;
    case "chat":
      return <MessagesSquare size={size} aria-hidden />;
    case "due":
      return <Shield size={size} aria-hidden />;
    case "none":
      return <Dot size={size} aria-hidden />;
    default:
      return <Clock size={size} aria-hidden />;
  }
}

export function TicketScreen({ code }: { code: string }): ReactNode {
  const i18n = useDeskI18n();
  const { t } = i18n;
  const status = useTicket((s) => s.status);
  const view = useTicket((s) => s.view);
  const tab = useTicket((s) => s.tab);
  useEffect(() => {
    void openTicketView(code);
  }, [code]);
  // Leaving the ticket stops hearing its changes; its drafts stay for when it is opened again.
  useEffect(() => closeTicketView, []);

  if (status === "missing") {
    return (
      <div className="q-empty" role="status">
        <span className="q-empty-icon tone-neutral" aria-hidden>
          <CircleAlert size={22} />
        </span>
        <h2>{t("nfTitle")}</h2>
        <p>{t("nfText", { code })}</p>
        <button type="button" onClick={() => go({ screen: "queue" })}>
          {t("backQueue")}
        </button>
      </div>
    );
  }
  if (view === null || view.ticket.code !== code) {
    if (status === "offline") {
      return (
        <div className="q-empty" role="status">
          <span className="q-empty-icon tone-warn" aria-hidden>
            <CircleAlert size={22} />
          </span>
          <h2>{t("offline")}</h2>
          <p>{t("offlineText")}</p>
          <button type="button" onClick={() => void openTicketView(code)}>
            {t("retry")}
          </button>
        </div>
      );
    }
    return (
      <div className="tk tk-loading" aria-busy="true">
        <span className="sr" role="status">
          {t("loadingTicket")}
        </span>
        <QueueList code={code} />
        <div className="tk-center">
          <div className="tk-head">
            <span className="skel pill" />
            <span className="skel l2" />
          </div>
          <div className="tk-conv">
            {[0, 1, 2].map((n) => (
              <div key={n} className="q-skel-row">
                <span className="skel box" />
                <span className="skel lines">
                  <span className="skel l1" />
                  <span className="skel l2" />
                </span>
              </div>
            ))}
          </div>
        </div>
        <aside className="tk-rail" />
      </div>
    );
  }
  return (
    <div className="tk" data-tab={tab}>
      <QueueList code={code} />
      <div className="tk-center">
        <Head view={view} />
        <div className="tk-conv">
          <Banners view={view} />
          <Timeline view={view} />
          <Composer view={view} />
        </div>
      </div>
      <Rail view={view} />
      <TicketDialogs />
    </div>
  );
}

/** The queue as a list beside the ticket (desktop): the rows the queue shows, this one marked. */
function QueueList({ code }: { code: string }): ReactNode {
  const i18n = useDeskI18n();
  const lines = useDesk((s) => s.lines);
  if (lines.length === 0) return <div className="tk-list" />;
  return (
    <nav className="tk-list" aria-label={i18n.t("ticketList")}>
      {lines.slice(0, 50).map((line) => {
        const chip = chipOf(line, i18n);
        return (
          <button
            key={line.id}
            type="button"
            className="tk-list-row"
            aria-current={line.code === code ? "page" : undefined}
            onClick={() => go({ screen: "ticket", code: line.code, id: line.id })}
          >
            <span className="tk-list-1">
              <span className={`prio prio-${line.priority}`} aria-hidden />
              <span className="tk-list-subject" dir="auto">
                {line.subject}
              </span>
            </span>
            <span className="tk-list-2">
              <span className="tk-list-code">{line.code}</span>
              <span className={`tk-list-chip tone-${chip.tone}`}>{chip.label}</span>
              <span className="tk-list-age">{i18n.opened(line.createdAt, getPort().now())}</span>
            </span>
          </button>
        );
      })}
    </nav>
  );
}

function Head({ view }: { view: TicketView }): ReactNode {
  const i18n = useDeskI18n();
  const { t } = i18n;
  const me = useDesk((s) => s.me);
  const tab = useTicket((s) => s.tab);
  const busy = useTicket((s) => s.busy);
  const tk = view.ticket;
  const merged = tk.mergedInto !== null;
  const chip: Chip = merged
    ? { label: t("chipMerged"), icon: "none", tone: "neutral", why: t("mergedInto", { code: tk.mergedInto!.code }) }
    : chipOf({ clock: decidingClock(view.clocks), source: tk.source, addressState: tk.addressState }, i18n);
  const actions = ticketActions(view, me);
  const run = async (action: TicketAction) => {
    switch (action) {
      case "assign":
        openTicketDialog({ kind: "assign" });
        return;
      case "take": {
        const code = await changeTicket({ kind: "take" });
        showToast(code === null ? t("toastTakenOne", { code: tk.code }) : t("refusedLine", { why: whyOf(code, t) }));
        return;
      }
      case "solve": {
        const code = await changeTicket({ kind: "state", state: "solved" });
        showToast(code === null ? t("toastSolved", { code: tk.code }) : t("refusedLine", { why: whyOf(code, t) }));
        return;
      }
      case "merge":
        openTicketDialog({ kind: "mergePick" });
        return;
      case "split":
        useTicket.setState({ split: [], tab: "conv" });
        return;
      case "followUp": {
        const made = await followUp();
        if (typeof made === "string") showToast(t("refusedLine", { why: whyOf(made, t) }));
        else {
          showToast(made.created ? t("followUpDone", { code: made.code, parent: tk.code }) : t("followUpThere", { code: made.code }));
          go({ screen: "ticket", code: made.code, id: "" });
        }
        return;
      }
      case "spam":
        openTicketDialog({ kind: "spam" });
        return;
    }
  };
  const label: Record<TicketAction, string> = { assign: t("aAssign"), take: t("aTake"), solve: t("aSolve"), merge: t("aMerge"), split: t("aSplit"), followUp: t("aFollowUp"), spam: t("aSpam") };
  const icon: Record<TicketAction, ReactNode> = {
    assign: <UserPlus size={15} aria-hidden />,
    take: <UserCheck size={15} aria-hidden />,
    solve: <CircleCheck size={15} aria-hidden />,
    merge: <Merge size={15} aria-hidden />,
    split: <Split size={15} aria-hidden />,
    followUp: <CornerDownRight size={15} aria-hidden className="flip" />,
    spam: <ShieldAlert size={15} aria-hidden />,
  };
  const kbd: Partial<Record<TicketAction, string>> = { assign: "a", solve: "e" };
  return (
    <div className="tk-head">
      <div className="tk-head-1">
        <span className="tk-code">{tk.code}</span>
        <span className={`pill tone-${STATE_TONE[tk.state]}`}>{t(`st_${tk.state}` as DeskKey)}</span>
        <span className="tk-prio">
          <span className={`prio prio-${tk.priority}`} aria-hidden />
          {t(`pr_${tk.priority}` as DeskKey)}
        </span>
        <span className={`chip tone-${chip.tone}`} title={chip.why}>
          <ChipIcon chip={chip} />
          {chip.label}
          <span className="sr">{chip.why}</span>
        </span>
      </div>
      {actions.length > 0 && (
        <div className="tk-actions" role="group" aria-label={t("ticketActions")}>
          {actions.map((a) => (
            <button key={a} type="button" className="tk-act" data-act={a} disabled={busy === "change"} onClick={() => void run(a)}>
              {icon[a]}
              {label[a]}
              {kbd[a] !== undefined && <kbd className="kbd">{kbd[a]}</kbd>}
            </button>
          ))}
        </div>
      )}
      <div className="tk-ptabs phone-only" role="tablist">
        {(["conv", "det"] as const).map((k) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>
            {t(k === "conv" ? "ptConv" : "ptDet")}
          </button>
        ))}
      </div>
    </div>
  );
}

interface BannerSpec {
  key: string;
  tone: Tone;
  icon: ReactNode;
  title: string;
  text?: string;
  actions?: { label: string; on: () => void; primary?: boolean; disabled?: boolean; icon?: ReactNode }[];
}

function Banners({ view }: { view: TicketView }): ReactNode {
  const i18n = useDeskI18n();
  const { t } = i18n;
  const me = useDesk((s) => s.me);
  const setup = useDesk((s) => s.setup);
  const split = useTicket((s) => s.split);
  const unmerged = useTicket((s) => s.unmerged);
  const tk = view.ticket;
  const cf = firstOf(tk.name, i18n);
  const open = (code: string) => () => go({ screen: "ticket", code, id: "" });
  const who = (id: string | null) => (id === null ? t("theDesk") : (setup?.agents.find((a) => a.id === id)?.name ?? t("someone")));
  const chatId = view.events.find((e) => e.kind === "chat" || e.kind === "transcript")?.data["from"];
  const chatName = typeof chatId === "string" ? chatId : null;
  const b: BannerSpec[] = [];
  if (tk.addressState === "pending") b.push({ key: "guest", tone: "info", icon: <MailQuestion size={17} aria-hidden />, title: t("guestTitle", { name: cf }), text: t("guestText") });
  if (tk.spamAt !== null) {
    const release = me?.rights.release === true;
    b.push({
      key: "spam",
      tone: "neutral",
      icon: <ShieldAlert size={17} aria-hidden />,
      title: t("spamBanner"),
      text: t("spamBannerText"),
      actions: release
        ? [
            { label: t("notSpam"), primary: true, icon: <ShieldCheck size={15} aria-hidden />, on: () => void notSpamSaying(tk.code, false, tk.email, t) },
            ...(tk.email !== null ? [{ label: t("alwaysAllow"), on: () => void notSpamSaying(tk.code, true, tk.email, t) }] : []),
          ]
        : [],
    });
  }
  const notAsked = tk.source === "chat" && tk.addressState !== "confirmed" && tk.addressState !== "pending";
  if (notAsked) {
    // The last time somebody asked them to confirm, and when the next ask is taken.
    const asked = view.events.filter((e) => e.kind === "link" && e.data["by"] === "confirm-ask").reduce<string | null>((last, e) => (last === null || e.at > last ? e.at : last), null);
    const againAt = asked === null ? null : Date.parse(asked) + CONFIRM_ASK_GAP_MS;
    const waiting = againAt !== null && getPort().now() < againAt;
    const canAsk = me?.works === true && tk.email !== null && !tk.linkStopped && tk.state !== "closed" && tk.spamAt === null;
    b.push({
      key: "chat",
      tone: "warn",
      icon: <TriangleAlert size={17} aria-hidden />,
      title: t("chatTitle"),
      text: t("chatText", { name: cf, email: tk.email ?? "" }),
      actions: [
        ...(view.chat.length > 0 ? [{ label: t("readChat"), on: () => openTicketDialog({ kind: "chat" }), icon: <MessagesSquare size={15} aria-hidden /> }] : []),
        ...(canAsk
          ? [
              {
                label: asked === null ? t("askConfirm") : t("confirmAgain"),
                primary: true,
                disabled: waiting,
                icon: <Mail size={15} aria-hidden />,
                on: () => void askSaying(tk.email, setup?.business ?? "", t),
              },
            ]
          : []),
      ],
    });
    if (asked !== null) {
      b.push({
        key: "confirm-sent",
        tone: "info",
        icon: <MailCheck size={17} aria-hidden />,
        title: t("confirmSentTitle", { when: i18n.time(asked) }),
        text: [t("confirmSentText"), waiting ? t("confirmWait", { when: i18n.time(new Date(againAt).toISOString()) }) : ""].filter(Boolean).join(" "),
      });
    }
  } else if (view.chat.length > 0) {
    b.push({
      key: "chat-added",
      tone: "neutral",
      icon: <MessagesSquare size={17} aria-hidden />,
      title: chatName === null ? t("chatAddedNoId") : t("chatAdded", { id: chatName }),
      actions: [{ label: t("readChat"), on: () => openTicketDialog({ kind: "chat" }), icon: <MessagesSquare size={15} aria-hidden /> }],
    });
  }
  if (unmerged !== null && unmerged.a === tk.code) {
    b.push({
      key: "unmerged",
      tone: "pos",
      icon: <Undo2 size={17} aria-hidden />,
      title: t("unmergedTitle"),
      text: [t("unmergedText", { a: unmerged.a }), unmerged.stayed > 0 ? t("unmergedStayed", { b: unmerged.b }, unmerged.stayed) : ""].filter(Boolean).join(" "),
    });
  }
  if (tk.mergedInto !== null) {
    const into = tk.mergedInto.code;
    b.push({
      key: "merged-into",
      tone: "neutral",
      icon: <Merge size={17} aria-hidden />,
      title: t("mergedInto", { code: into }),
      text: t("mergedIntoText"),
      actions: [
        { label: t("openTicket", { code: into }), on: open(into) },
        ...(me?.rights.merge === true
          ? [
              {
                label: t("undoMerge"),
                icon: <Undo2 size={15} aria-hidden className="flip" />,
                on: () =>
                  void undoMerge().then((code) => {
                    if (code !== null) showToast(t("refusedLine", { why: whyOf(code, t) }));
                    else showToast(t("unmergedTitle"));
                  }),
              },
            ]
          : []),
      ],
    });
  }
  // Tickets merged into this one and not taken out again.
  const undone = new Set(view.events.filter((e) => e.kind === "unmerged").map((e) => String(e.data["to"] ?? e.data["from"] ?? "")));
  for (const e of view.events) {
    const from = e.data["from"];
    if (e.kind !== "merged" || typeof from !== "string" || undone.has(from)) continue;
    b.push({ key: `merged-in-${from}`, tone: "neutral", icon: <Merge size={17} aria-hidden />, title: t("mergedIn", { code: from, who: who(e.byAgentId), when: whenOf(i18n, e.at) }), actions: [{ label: t("openTicket", { code: from }), on: open(from) }] });
  }
  for (const e of view.events) {
    const from = e.data["from"];
    if (e.kind === "split" && typeof from === "string") b.push({ key: `split-${from}`, tone: "neutral", icon: <Split size={17} aria-hidden />, title: t("splitFrom", { code: from }), actions: [{ label: t("openTicket", { code: from }), on: open(from) }] });
  }
  if (tk.followUpOf !== null) {
    const of = tk.followUpOf.code;
    b.push({ key: "follows", tone: "neutral", icon: <CornerDownRight size={17} aria-hidden className="flip" />, title: t("followsOn", { code: of }), text: t(view.messages.some((m) => m.side === "customer") ? "followsOnText" : "followsOnDesk"), actions: [{ label: t("openTicket", { code: of }), on: open(of) }] });
  }
  const privacy = view.clocks.find((c) => c.basis === "calendar" && c.dueAt !== null);
  if (privacy !== undefined) b.push({ key: "dp", tone: "warn", icon: <Shield size={17} aria-hidden />, title: t("dpTitle"), text: t("dpDue", { when: whenOf(i18n, privacy.dueAt!) }) });
  const ccOpen = me?.works === true && tk.mergedInto === null && tk.spamAt === null;
  for (const p of view.people) {
    const name = p.name ?? p.address;
    // A Cc the customer's mail added waits for a person: kept, it gets new messages; removed, it is gone.
    const decide = p.state === "pending" && ccOpen;
    b.push({
      key: `cc-${p.id}`,
      tone: "neutral",
      icon: <Users size={17} aria-hidden />,
      title: p.state === "pending" ? t("ccPending", { name }) : t("ccLine", { name, when: i18n.day(p.addedAt) }),
      text: t("ccText"),
      actions: decide
        ? [
            { label: t("ccKeep"), icon: <Check size={15} aria-hidden />, on: () => void changeCc({ add: [], keep: [p.id], remove: [] }).then((code) => showToast(code === null ? t("ccAdded", { email: p.address }) : t("refusedLine", { why: whyOf(code, t) }))) },
            { label: t("ccDrop"), icon: <X size={15} aria-hidden />, on: () => void changeCc({ add: [], keep: [], remove: [p.id] }).then((code) => showToast(code === null ? t("ccRemoved", { email: p.address }) : t("refusedLine", { why: whyOf(code, t) }))) },
          ]
        : [],
    });
  }
  if (split !== null) {
    b.push({
      key: "split",
      tone: "accent",
      icon: <Split size={17} aria-hidden />,
      title: t("splitTitle"),
      text: t("splitText"),
      actions: [
        {
          label: t("splitMake"),
          primary: true,
          disabled: split.length === 0,
          on: () =>
            void makeSplit().then((made) => {
              if (typeof made === "string") showToast(t("refusedLine", { why: whyOf(made, t) }));
              else showToast(t("splitDone", { code: made.code, parent: tk.code }));
            }),
        },
        { label: t("cancel"), on: cancelSplit },
      ],
    });
  }
  if (b.length === 0) return null;
  return (
    <>
      {b.map((x) => (
        <div key={x.key} className={`tk-banner tb-${x.tone}${x.key === "split" ? " sticky" : ""}`}>
          <span className="tk-banner-icon">{x.icon}</span>
          <div className="tk-banner-body">
            <strong>{x.title}</strong>
            {x.text !== undefined && x.text !== "" && <span className="tk-banner-text">{x.text}</span>}
            {x.actions !== undefined && x.actions.length > 0 && (
              <div className="tk-banner-actions">
                {x.actions.map((a) => (
                  <button key={a.label} type="button" className={a.primary === true ? "tk-btn primary" : "tk-btn"} disabled={a.disabled} onClick={a.on}>
                    {a.icon}
                    {a.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      ))}
    </>
  );
}

/** Why a mail the desk writes by itself did not go. */
const WHY_UNSENT = { sample: "autoSample", stopped: "mSuppressedHelp", failed: "autoNoMail" } as const;

type Item =
  | { kind: "sys"; key: string; at: string; icon: ReactNode; text: string; why?: string; sub?: string }
  | { kind: "msg"; key: string; at: string; m: TicketMessage }
  | { kind: "note"; key: string; at: string; authorId: string | null; body: string };

function eventLine(e: TicketEvent, i18n: DeskI18n, name: (id: string | null) => string, team: (id: unknown) => string): { text: string; icon: ReactNode } | null {
  const { t } = i18n;
  const who = name(e.byAgentId);
  const to = e.data["to"];
  const from = e.data["from"];
  const x = (v: unknown) => (typeof v === "string" ? v : "");
  const st = (s: unknown) => (typeof s === "string" ? t(`st_${s}` as DeskKey) : "");
  switch (e.kind) {
    case "created":
      return { text: e.byAgentId !== null ? t("evCreatedBy", { who }) : t("evCreated"), icon: <Plus size={13} aria-hidden /> };
    case "assigned":
      if (to === null || to === undefined) return { text: t("evUnassign", { who }), icon: <UserX size={13} aria-hidden /> };
      return { text: e.byAgentId === null ? t("evAssignAuto", { to: name(x(to)) }) : x(to) === e.byAgentId ? t("evTook", { who }) : t("evAssign", { who, to: name(x(to)) }), icon: <UserCheck size={13} aria-hidden /> };
    case "state":
      return { text: e.byCustomer ? t("evStateCust", { to: st(e.to) }) : e.byAgentId === null ? t("evStateAuto", { to: st(e.to) }) : t("evState", { who, to: st(e.to) }), icon: <CircleDot size={13} aria-hidden /> };
    case "priority":
      return { text: t("evPriority", { who, to: typeof to === "string" ? t(`pr_${to}` as DeskKey) : "" }), icon: <CircleDot size={13} aria-hidden /> };
    case "team":
      return { text: t("evTeam", { who, to: team(to) }), icon: <Users size={13} aria-hidden /> };
    case "tagged":
      return { text: t("evTagged", { who }), icon: <Tag size={13} aria-hidden /> };
    case "cc":
      return { text: e.byAgentId === null ? t("evCcMail") : t("evCc", { who, x: x(to) }), icon: <Users size={13} aria-hidden /> };
    case "merged":
      return { text: typeof to === "string" ? t("evMergedInto", { x: to }) : t("evMergedIn", { x: x(from) }), icon: <Merge size={13} aria-hidden /> };
    case "unmerged":
      return { text: t("evUnmerged", { x: x(from ?? to) }), icon: <Undo2 size={13} aria-hidden className="flip" /> };
    case "split":
      return { text: typeof to === "string" ? t("evSplitTo", { x: to }) : t("evSplitFrom", { x: x(from) }), icon: <Split size={13} aria-hidden /> };
    case "follow_up":
      return { text: typeof to === "string" ? t("evFollowedBy", { x: to }) : t("evFollow", { x: x(from) }), icon: <CornerDownRight size={13} aria-hidden className="flip" /> };
    case "held":
      return e.data["reason"] === "spam" && e.data["by"] === "agent" ? { text: t("evSpam", { who }), icon: <ShieldAlert size={13} aria-hidden /> } : { text: t("evHeld"), icon: <Hand size={13} aria-hidden /> };
    case "released":
      if (e.data["reason"] === "spam") return { text: t(e.data["allowed"] === true ? "evAllowed" : "evNotSpam", { who }), icon: <ShieldCheck size={13} aria-hidden /> };
      return { text: t("evReleased", { who }), icon: <MailOpen size={13} aria-hidden /> };
    case "bounced":
      // The message's own mail line says it bounced, and why.
      return null;
    case "confirmed":
      return { text: t("evConfirmed"), icon: <BadgeCheck size={13} aria-hidden /> };
    case "link":
      if (e.data["by"] === "confirm") return { text: t("evConfirmed"), icon: <BadgeCheck size={13} aria-hidden /> };
      if (e.data["by"] === "confirm-ask") return { text: t("evConfirmAsk", { who }), icon: <Mail size={13} aria-hidden /> };
      return { text: t("evLink"), icon: <Link size={13} aria-hidden /> };
    case "erased":
      return { text: t("evErased"), icon: <UserX size={13} aria-hidden /> };
    case "chat":
      return { text: t("evChat", { x: x(from) }), icon: <MessagesSquare size={13} aria-hidden /> };
    case "transcript":
      return { text: t("evTranscript"), icon: <MessagesSquare size={13} aria-hidden /> };
    case "rating":
      return { text: t("evSurvey"), icon: <Star size={13} aria-hidden /> };
    default:
      return null;
  }
}

function Timeline({ view }: { view: TicketView }): ReactNode {
  const i18n = useDeskI18n();
  const { t } = i18n;
  const setup = useDesk((s) => s.setup);
  // History lines name people by their first name, as the comp does.
  const name = (id: string | null) => (id === null ? t("theDesk") : firstOf(setup?.agents.find((a) => a.id === id)?.name ?? t("someone"), i18n));
  const team = (id: unknown) => (typeof id === "string" ? (setup?.teams.find((x) => x.id === id)?.name ?? id) : t("noTeam"));
  const items = useMemo(() => {
    const out: Item[] = [];
    for (const m of view.messages) {
      if (m.side === "system") {
        const { unsent, words } = autoMail(m);
        const icon = unsent === null ? <MailCheck size={13} aria-hidden /> : <MailX size={13} aria-hidden />;
        out.push({ kind: "sys", key: `m-${m.id}`, at: m.createdAt, icon, text: unsent === null ? t("autoSent") : t("autoNotSent"), ...(unsent === null ? {} : { why: t(WHY_UNSENT[unsent]) }), sub: words });
      } else out.push({ kind: "msg", key: `m-${m.id}`, at: m.createdAt, m });
    }
    for (const n of view.notes) out.push({ kind: "note", key: `n-${n.id}`, at: n.createdAt, authorId: n.authorId, body: n.body });
    // A ticket a chat made has no messages of its own: its chat's lines are its conversation, read-only.
    if (view.ticket.source === "chat") {
      for (const line of view.chat) {
        if (line.side === "system") {
          out.push({ kind: "sys", key: `c-${line.id}`, at: line.at, icon: <MessagesSquare size={13} aria-hidden />, text: line.body });
          continue;
        }
        const m: TicketMessage = { id: `chat-${line.id}`, side: line.side === "visitor" ? "customer" : "agent", authorId: line.side === "agent" ? view.ticket.assigneeId : null, body: line.body, fullText: null, source: "chat", delivery: null, thenState: null, createdAt: line.at, mergedFrom: null, files: [] };
        out.push({ kind: "msg", key: `c-${line.id}`, at: line.at, m });
      }
    }
    for (const e of view.events) {
      const line = eventLine(e, i18n, name, team);
      if (line !== null) out.push({ kind: "sys", key: `e-${e.id}`, at: e.at, icon: line.icon, text: line.text });
    }
    return out.map((x, i) => ({ x, i })).sort((a, b) => a.x.at.localeCompare(b.x.at) || a.i - b.i).map(({ x }) => x);
    // The words follow the language; the rows follow the view.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, i18n, setup]);
  return (
    <ol className="tk-timeline" aria-label={t("timeline")}>
      {items.map((it) => (
        <li key={it.key} id={it.key}>
          {it.kind === "sys" && (
            <div className="tk-sys">
              <span className="tk-sys-icon">{it.icon}</span>
              <span className="tk-sys-text" dir="auto">
                {it.text}
                {it.why !== undefined && <span className="tk-sys-why">{it.why}</span>}
                {it.sub !== undefined && (
                  <span className="tk-sys-sub">
                    <bdi>{it.sub}</bdi>
                  </span>
                )}
              </span>
              <span className="tk-when">{whenOf(i18n, it.at)}</span>
            </div>
          )}
          {it.kind === "note" && <NoteItem authorId={it.authorId} body={it.body} at={it.at} />}
          {it.kind === "msg" && <MessageItem view={view} m={it.m} />}
        </li>
      ))}
    </ol>
  );
}

function NoteItem({ authorId, body, at }: { authorId: string | null; body: string; at: string }): ReactNode {
  const i18n = useDeskI18n();
  const { t } = i18n;
  const agent = useDesk((s) => s.setup?.agents.find((a) => a.id === authorId));
  return (
    <div className="tk-item">
      <span className="who s30" data-tint={agent?.tint} aria-hidden>
        {agent?.initials ?? ""}
      </span>
      <div className="tk-note">
        <div className="tk-note-head">
          <span className="tk-note-tag">
            <Lock size={13} aria-hidden />
            {t("noteTag")}
          </span>
          <span>{t("onlyTeam")}</span>
          <span className="tk-when">{whenOf(i18n, at)}</span>
        </div>
        <div className="tk-note-name" dir="auto">
          {agent?.name ?? t("someone")}
        </div>
        <p dir="auto">{body}</p>
      </div>
    </div>
  );
}

function MessageItem({ view, m }: { view: TicketView; m: TicketMessage }): ReactNode {
  const i18n = useDeskI18n();
  const { t } = i18n;
  const setup = useDesk((s) => s.setup);
  const split = useTicket((s) => s.split);
  const held = useTicket((s) => s.held);
  const original = useTicket((s) => s.original);
  const tk = view.ticket;
  const isCustomer = m.side === "customer";
  const agent = isCustomer ? undefined : setup?.agents.find((a) => a.id === m.authorId);
  const name = isCustomer ? ticketName(tk.name, isErased(view), t) : (agent?.name ?? t("someone"));
  const fresh = held?.fresh.includes(m.id) === true;
  const chatId = view.events.find((e) => e.kind === "chat" || e.kind === "transcript")?.data["from"];
  const agentMails = view.messages.filter((x) => x.side === "agent" && x.source === "email");
  const lastMail = agentMails[agentMails.length - 1];
  const showMail = !isCustomer && m.source === "email" && m.delivery !== null && (m === lastMail || m.delivery === "failed" || m.delivery === "bounced" || m.delivery === "suppressed");
  const prevAgent = [...view.messages].filter((x) => x.side === "agent" && x.createdAt < m.createdAt).pop();
  const canOriginal = isCustomer && m.source === "email" && ((m.fullText !== null && m.fullText !== m.body) || prevAgent !== undefined);
  const open = original === m.id;
  const business = setup?.business ?? "";
  const originalText = !open
    ? ""
    : m.fullText !== null && m.fullText !== m.body
      ? m.fullText
      : [t("origHead", { from: tk.email ?? "", when: whenOf(i18n, m.createdAt), subject: `Re: ${tk.subject}` }), "", m.body, "", t("origQuote", { when: whenOf(i18n, prevAgent!.createdAt), business }), ...prevAgent!.body.split("\n").map((l) => `> ${l}`)].join("\n");
  const rebuilt = open && !(m.fullText !== null && m.fullText !== m.body);
  return (
    <div className="tk-item">
      {split !== null && isCustomer && !m.id.startsWith("chat-") && (
        <label className="tk-split-tick">
          <input type="checkbox" checked={split.includes(m.id)} onChange={() => tickSplit(m.id)} aria-label={`${t("tickToSplit")}: ${whenOf(i18n, m.createdAt)}`} />
        </label>
      )}
      <span className={isCustomer ? "who s30 customer" : "who s30"} data-tint={agent?.tint} aria-hidden>
        {isCustomer ? initialsOf(name) : (agent?.initials ?? "")}
      </span>
      <div className={`tk-msg${isCustomer ? "" : " agent"}${fresh ? " fresh" : ""}`}>
        <div className="tk-msg-head">
          <strong dir="auto">{name}</strong>
          {m.source !== null && VIA.has(m.source) && <span className="tk-via">{t(`via_${m.source}` as DeskKey)}</span>}
          {m.mergedFrom !== null && <span className="tk-tag">{t("fromTicket", { code: m.mergedFrom })}</span>}
          {m.source === "chat" && typeof chatId === "string" && <span className="tk-tag">{t("inChat", { id: chatId })}</span>}
          {fresh && <span className="tk-new">{t("newWhileTyping")}</span>}
          <span className="tk-when">{whenOf(i18n, m.createdAt)}</span>
        </div>
        <p dir="auto">{m.body}</p>
        {m.files.length > 0 && <Files m={m} />}
        {showMail && <MailState view={view} m={m} />}
        {canOriginal && (
          <>
            <button type="button" className="tk-link" aria-expanded={open} onClick={() => toggleOriginal(m.id)}>
              <Text size={14} aria-hidden />
              {t(open ? "hideOriginal" : "showOriginal")}
            </button>
            {open && (
              <>
                <pre className="tk-original" dir="auto">
                  {originalText}
                </pre>
                {rebuilt && <span className="tk-original-note">{t("origRebuilt")}</span>}
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}

const sizeOf = (bytes: number, i18n: DeskI18n): string =>
  bytes >= 1_048_576 ? `${new Intl.NumberFormat(i18n.locale === "ar-EG" ? "ar-EG-u-nu-latn" : i18n.locale, { maximumFractionDigits: 1 }).format(bytes / 1_048_576)} MB` : `${i18n.number(Math.max(1, Math.round(bytes / 1024)))} KB`;

function Files({ m }: { m: TicketMessage }): ReactNode {
  const i18n = useDeskI18n();
  const { t } = i18n;
  return (
    <div className="tk-files">
      {m.files.map((f) => {
        const picture = isPicture(f);
        const href = `/api/v1/files/${encodeURIComponent(f.fileId)}/content`;
        if (picture) {
          return (
            <figure key={f.id} className="tk-figure">
              <img src={href} alt={f.name} loading="lazy" />
              <figcaption>
                <span dir="auto">{f.name}</span>
                <span>{sizeOf(f.size, i18n)}</span>
              </figcaption>
            </figure>
          );
        }
        return (
          <div key={f.id} className="tk-file">
            <FileIcon size={16} aria-hidden />
            <span className="tk-file-text">
              <span dir="auto">
                {f.name} · {sizeOf(f.size, i18n)}
              </span>
              <span className={f.scan === "clean" ? "tk-scan ok" : "tk-scan"}>{t(f.scan === "clean" ? "scanned" : f.scan === "infected" ? "infected" : f.scan === "failed" ? "scanFailed" : "notScanned")}</span>
            </span>
            {f.scan !== "infected" && (
              <a className="tk-btn" href={href} download={f.name} aria-label={`${t("download")}: ${f.name}`}>
                <Download size={14} aria-hidden />
                {t("download")}
              </a>
            )}
          </div>
        );
      })}
    </div>
  );
}

function MailState({ view, m }: { view: TicketView; m: TicketMessage }): ReactNode {
  const i18n = useDeskI18n();
  const { t } = i18n;
  const cf = firstOf(view.ticket.name, i18n);
  const bounce = view.events.find((e) => e.kind === "bounced" && String(e.data["message"]) === m.id);
  const reason = typeof bounce?.data["reason"] === "string" ? (bounce.data["reason"] as string) : null;
  const d = m.delivery!;
  const spec: { tone: Tone; icon: ReactNode; label: string; help: string } =
    d === "accepted"
      ? { tone: "pos", icon: <CheckCheck size={14} aria-hidden />, label: t("mDelivered"), help: t("mDeliveredHelp") }
      : d === "sent"
        ? { tone: "neutral", icon: <Send size={14} aria-hidden className="flip" />, label: t("mSent"), help: t("mSentHelp") }
        : d === "queued"
          ? { tone: "neutral", icon: <Send size={14} aria-hidden className="flip" />, label: t("mQueued"), help: t("mQueuedHelp") }
          : d === "bounced"
            ? { tone: "danger", icon: <CircleAlert size={14} aria-hidden />, label: t("mBounced"), help: t("mBouncedHelp", { name: cf }) }
            : d === "suppressed"
              ? { tone: "danger", icon: <CircleAlert size={14} aria-hidden />, label: t("mFailed"), help: t("mSuppressedHelp") }
              : { tone: "danger", icon: <CircleAlert size={14} aria-hidden />, label: t("mFailed"), help: t("mFailedHelp") };
  const undelivered = d === "failed" || d === "bounced";
  return (
    <div role="status" className={`tk-mail tone-${spec.tone}`}>
      <span className="tk-mail-label">
        {spec.icon}
        {spec.label}
      </span>
      <span className="tk-mail-help">
        {spec.help}
        {reason !== null && (
          <span dir="ltr" className="tk-mail-code">
            {reason}
          </span>
        )}
      </span>
      <span className="tk-when">{whenOf(i18n, bounce?.at ?? m.createdAt)}</span>
      {(d === "bounced" || d === "suppressed") && view.ticket.customerId !== null && (
        <button type="button" className="tk-btn" onClick={() => go({ screen: "section", section: "customers" })}>
          {t("mFix")}
        </button>
      )}
      {undelivered && (
        <button type="button" className="tk-btn" onClick={() => void resendMail(m.id).then((code) => showToast(code === null ? t("mResent") : t("refusedLine", { why: whyOf(code, t) })))}>
          {t("mResend")}
        </button>
      )}
    </div>
  );
}

/** How long after one ask to confirm the next is taken, as the server counts it. */
const CONFIRM_ASK_GAP_MS = 10 * 60_000;
const PLAIN_ADDRESS = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Not spam, said in a toast: back in the queue, or the sender always let through. */
export async function notSpamSaying(code: string, always: boolean, email: string | null, t: DeskI18n["t"]): Promise<void> {
  const refused = await letBackIn(always);
  if (refused !== null) showToast(t("refusedLine", { why: whyOf(refused, t) }));
  else showToast(always && email !== null ? t("toastAllowed", { from: email }) : t("toastNotSpam", { code }));
}

/**
 * The composer's Cc field: the ticket's Cc's, each with its remove, and an
 * address to add. The desk keeps a Cc the moment it is added: it gets the
 * messages from then on, never the earlier ones.
 */
function CcField({ view }: { view: TicketView }): ReactNode {
  const { t } = useDeskI18n();
  const [address, setAddress] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  const add = async () => {
    const a = address.trim();
    if (!PLAIN_ADDRESS.test(a)) {
      setError(t("ccInvalid"));
      setSaid(t("ccInvalid"));
      return;
    }
    setBusy(true);
    const code = await changeCc({ add: [{ address: a, name: null }], keep: [], remove: [] });
    setBusy(false);
    if (code !== null) {
      setError(whyOf(code, t));
      return;
    }
    setAddress("");
    setError(null);
    setSaid(t("ccAdded", { email: a }));
  };
  const remove = async (id: string, email: string) => {
    const code = await changeCc({ add: [], keep: [], remove: [id] });
    setSaid(code === null ? t("ccRemoved", { email }) : t("refusedLine", { why: whyOf(code, t) }));
  };
  return (
    <div id="tk-cc" className="tk-cc">
      {view.people.length > 0 && (
        <div className="tk-cc-list">
          {view.people.map((p) => (
            <span key={p.id} className="tk-attached-file">
              <span dir="ltr">{p.address}</span>
              <button type="button" aria-label={t("removeFile", { name: p.address })} onClick={() => void remove(p.id, p.address)}>
                <X size={13} aria-hidden />
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="tk-cc-row">
        <label htmlFor="cc-in">{t("cc")}</label>
        <input
          id="cc-in"
          type="email"
          dir="ltr"
          autoFocus
          value={address}
          placeholder={t("ccPh")}
          aria-invalid={error !== null}
          aria-describedby={error !== null ? "cc-err cc-hint" : "cc-hint"}
          onChange={(e) => {
            setAddress(e.target.value);
            setError(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void add();
            }
          }}
        />
        <button type="button" className="tk-cc-add" disabled={busy || address.trim() === ""} onClick={() => void add()}>
          {t("ccAddBtn")}
        </button>
      </div>
      {error !== null && (
        <span id="cc-err" role="alert" className="tk-err inline">
          {error}
        </span>
      )}
      <span id="cc-hint" className="tk-cc-hint">
        {t("ccHint")}
      </span>
      <span className="sr" aria-live="polite">
        {said}
      </span>
    </div>
  );
}

function Composer({ view }: { view: TicketView }): ReactNode {
  const i18n = useDeskI18n();
  const { t } = i18n;
  const me = useDesk((s) => s.me);
  const s = useTicket();
  const draft = draftOf(s);
  const tk = view.ticket;
  const cf = firstOf(tk.name, i18n);
  const block = replyBlock(view);
  const blocked = block !== null || me?.works !== true;
  const setup = useDesk((st) => st.setup);
  // Their address came from a chat: asking them to confirm it is what lets a reply go.
  const mayAsk = block === "chat" && me?.works === true && tk.email !== null && tk.state !== "closed";
  const reason = block === "guest" ? t("guestReason", { name: cf }) : block === "chat" ? t("chatReason", { name: cf }) : block === "merged" ? t("mergedReason", { code: tk.mergedInto?.code ?? "" }) : block === "spam" ? t("spamReason") : block === "erased" ? t("erasedReason") : block === "closed" ? t("closedReason") : "";
  const reply = useRef<HTMLTextAreaElement>(null);
  const note = useRef<HTMLTextAreaElement>(null);
  const [ccOpen, setCcOpen] = useState(false);
  const heldNow = s.held !== null && !s.reviewed;
  const send = async () => {
    const done = await sendReply();
    if (done === null) {
      if (useTicket.getState().held !== null) document.getElementById("tk-held-review")?.focus();
      return;
    }
    if (done.refusedSteps.length > 0) showToast(t("stepsRefused", { list: done.refusedSteps.join(", ") }));
  };
  // Keys: r for the reply, n for a note, a to assign, e to solve.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target !== null && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))) return;
      if (useDesk.getState().dialog !== null || useTicket.getState().dialog !== null || !useDesk.getState().keysOn) return;
      if (e.key === "r" && !blocked) {
        e.preventDefault();
        setMode("reply");
        setTimeout(() => reply.current?.focus(), 0);
      } else if (e.key === "n") {
        e.preventDefault();
        setMode("note");
        setTimeout(() => note.current?.focus(), 0);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [blocked]);
  const mode = draft.mode;
  const sentState = s.sent === null ? "" : t(`st_${s.sent.state}` as DeskKey);
  return (
    <section id="composer" className="tk-composer" aria-label={t("tabReply")}>
      {heldNow && s.held !== null && (
        <div role="alert" className="tk-held">
          <strong>
            <Hand size={16} aria-hidden />
            {t("heldTitle", { name: cf })}
          </strong>
          <span>{t("heldReason", {}, Math.max(1, s.held.fresh.length))}</span>
          <span className="tk-held-versions">{t("versions", { a: i18n.number(s.held.base), b: i18n.number(s.held.now) })}</span>
          <span className="tk-held-kept">{t("draftKeptBelow")}</span>
          <div className="tk-held-actions">
            <button
              id="tk-held-review"
              type="button"
              className="tk-btn primary"
              onClick={() => {
                reviewHeld();
                const first = s.held?.fresh[0];
                if (first !== undefined) document.getElementById(`m-${first}`)?.scrollIntoView({ block: "center" });
                showToast(t("reviewedLine", { name: cf }));
              }}
            >
              {t("reviewSend")}
            </button>
            <button
              type="button"
              className="tk-btn"
              onClick={() => {
                discardHeld();
                showToast(t("discarded"));
              }}
            >
              {t("discard")}
            </button>
          </div>
        </div>
      )}
      <div className="tk-modes" role="tablist">
        <button type="button" role="tab" aria-selected={mode === "reply"} onClick={() => setMode("reply")}>
          <Reply size={14} aria-hidden className="flip" />
          {t("tabReply")}
          {mode !== "reply" && draft.reply.trim() !== "" && <span className="tk-dot" aria-hidden />}
        </button>
        <button type="button" role="tab" aria-selected={mode === "note"} className="note" onClick={() => setMode("note")}>
          <Lock size={14} aria-hidden />
          {t("tabNote")}
          {mode !== "note" && draft.note.trim() !== "" && <span className="tk-dot" aria-hidden />}
        </button>
      </div>

      {mode === "reply" && (
        <>
          <div className={blocked ? "tk-box blocked" : "tk-box"}>
            {blocked && reason !== "" && (
              <div className="tk-blocked">
                <Ban size={15} aria-hidden />
                <span>{reason}</span>
                {mayAsk && (
                  <button type="button" className="tk-btn tk-blocked-act" onClick={() => void askSaying(tk.email, setup?.business ?? "", t)}>
                    <Mail size={14} aria-hidden />
                    {t("askConfirm")}
                  </button>
                )}
              </div>
            )}
            <div className="tk-to">
              <span>{t("toLine", { email: tk.email ?? "" })}</span>
              <span className="tk-to-gap" />
              <button type="button" className="tk-to-cc" disabled={blocked} aria-expanded={ccOpen} aria-controls="tk-cc" onClick={() => setCcOpen((o) => !o)}>
                {t("addCc")}
              </button>
            </div>
            {ccOpen && !blocked && <CcField view={view} />}
            <textarea
              ref={reply}
              id="hd-reply"
              rows={4}
              value={draft.reply}
              disabled={blocked}
              placeholder={t("replyPh", { name: cf })}
              aria-label={t("tabReply")}
              aria-invalid={s.problem?.kind === "write"}
              aria-describedby={s.problem !== null ? "reply-err" : undefined}
              onChange={(e) => writeReply(e.target.value)}
            />
            {s.problem !== null && (
              <span id="reply-err" role="alert" className="tk-err">
                <CircleAlert size={14} aria-hidden />
                {problemText(s.problem, t)}
              </span>
            )}
            {(draft.files.length > 0 || s.uploading.length > 0) && (
              <div className="tk-attached">
                {draft.files.map((f) => (
                  <span key={f.id} className="tk-attached-file">
                    <Paperclip size={13} aria-hidden />
                    <span dir="auto">
                      {f.name} · {sizeOf(f.size, i18n)}
                    </span>
                    <button type="button" aria-label={t("removeFile", { name: f.name })} onClick={() => removeFile(f.id)}>
                      <X size={13} aria-hidden />
                    </button>
                  </span>
                ))}
                {s.uploading.map((n) => (
                  <span key={n} className="tk-attached-file busy" role="status">
                    <Paperclip size={13} aria-hidden />
                    {t("uploading", { name: n })}
                  </span>
                ))}
              </div>
            )}
            <div className="tk-bar">
              <label className="tk-attach" title={t("attach")}>
                <Paperclip size={16} aria-hidden />
                <input
                  type="file"
                  multiple
                  disabled={blocked}
                  aria-label={t("attach")}
                  onChange={(e) => {
                    const files = [...(e.target.files ?? [])];
                    e.target.value = "";
                    void attach(files);
                  }}
                />
              </label>
              <button type="button" className="tk-plain" disabled={blocked} onClick={() => openTicketDialog({ kind: "picker" })}>
                <MessageSquareText size={16} aria-hidden />
                {t("savedReplies")}
              </button>
              <span className="tk-grow" />
              <label className="tk-after">
                <span className="sr">{t("afterLabel")}</span>
                <select value={draft.after} disabled={blocked} onChange={(e) => setAfter(e.target.value as HandState)}>
                  {AFTER.map((st) => (
                    <option key={st} value={st}>
                      {t("andSet", { st: t(`st_${st}` as DeskKey) })}
                    </option>
                  ))}
                </select>
              </label>
              <button type="button" className="tk-send" disabled={blocked || s.busy === "reply" || heldNow} onClick={() => void send()}>
                <Send size={15} aria-hidden className="flip" />
                {s.busy === "reply" ? t("sending") : blocked ? t("replyOff") : t("sendTo", { name: cf })}
              </button>
            </div>
          </div>
          {s.sent !== null && (
            <div role="status" className="tk-sent">
              <CircleCheck size={15} aria-hidden />
              {s.sent.kept ? t("sentLineKept", { name: cf, when: i18n.time(s.sent.at), st: sentState }) : t("sentLine", { name: cf, when: i18n.time(s.sent.at), st: sentState })}
            </div>
          )}
        </>
      )}

      {mode === "note" && (
        <div className="tk-box note">
          <div className="tk-note-only">
            <Lock size={14} aria-hidden />
            {t("onlyTeam")}
          </div>
          <textarea
            ref={note}
            id="hd-note"
            rows={4}
            value={draft.note}
            placeholder={t("notePh")}
            aria-label={t("addNote")}
            aria-invalid={s.noteProblem?.kind === "write"}
            aria-describedby={s.noteProblem !== null ? "note-err" : undefined}
            onChange={(e) => writeNote(e.target.value)}
          />
          <div className="tk-bar">
            {draft.reply.trim() !== "" && <span className="tk-kept">{t("draftKept")}</span>}
            <span className="tk-grow" />
            {s.noteProblem !== null && (
              <span id="note-err" role="alert" className="tk-err inline">
                {problemText(s.noteProblem, t)}
              </span>
            )}
            <button type="button" className="tk-send note" disabled={s.busy === "note" || me?.works !== true} onClick={() => void addNote().then((ok) => ok && showToast(t("noteAdded")))}>
              <Lock size={14} aria-hidden />
              {t("addNote")}
            </button>
          </div>
        </div>
      )}
      <span className="tk-hint">{t("kbdHint")}</span>
    </section>
  );
}

function Rail({ view }: { view: TicketView }): ReactNode {
  const i18n = useDeskI18n();
  const { t } = i18n;
  const me = useDesk((s) => s.me);
  const setup = useDesk((s) => s.setup);
  const tk = view.ticket;
  const live = ticketActions(view, me).length > 0 && tk.state !== "closed";
  const agent = setup?.agents.find((a) => a.id === tk.assigneeId);
  const named = (list: { id: string; name: string }[] | undefined, id: string | null) => (id === null ? t("none") : (list?.find((x) => x.id === id)?.name ?? id));
  const row = (kind: RowKind | "assign" | null, k: string, value: ReactNode) => {
    const body = (
      <>
        <span className="tk-k">{k}</span>
        <span className="tk-v">{value}</span>
      </>
    );
    if (kind === null || !live) return <div className="tk-row">{body}</div>;
    // Handing a ticket on and moving it to another team are the assign right's.
    if ((kind === "assign" || kind === "team") && me?.rights.assign !== true) return <div className="tk-row">{body}</div>;
    return (
      <button type="button" className="tk-row edit" aria-label={`${t("changeRow", { what: k })}`} onClick={() => openTicketDialog(kind === "assign" ? { kind: "assign" } : { kind: "row", row: kind })}>
        {body}
      </button>
    );
  };
  const topicName = tk.topicId === null ? null : (setup?.topics.find((x) => x.id === tk.topicId)?.name ?? null);
  const facts = [
    tk.serial !== null ? { k: t("serial"), v: tk.serial } : null,
    tk.orderRef !== null ? { k: t("orderRef"), v: tk.orderRef } : null,
  ].filter((x): x is { k: string; v: string } => x !== null);
  // The return this ticket is about, for an add-on that acts on one (see `add-ons/records.ts`).
  const returned = returnRecordFor(view, tk.productId === null ? null : (setup?.products.find((x) => x.id === tk.productId)?.name ?? null), getPort().now(), getPort().zone());
  const cust = view.customer;
  const emails = cust !== null ? cust.emails : tk.email !== null ? [{ address: tk.email, confirmed: tk.addressState === "confirmed" }] : [];
  const custName = cust?.name ?? ticketName(tk.name, isErased(view), t);
  // A "no" to surveys lives in Adminium's consent log, not on the ticket: read it once per customer.
  const custId = cust !== null && !cust.erased ? cust.id : null;
  const [noSurveys, setNoSurveys] = useState(false);
  useEffect(() => {
    setNoSurveys(false);
    if (custId === null) return;
    let on = true;
    // A page with no records port (a test's) shows no flag rather than failing.
    Promise.resolve()
      .then(() => getRecords().noSurveys(custId))
      .then((no) => on && setNoSurveys(no === true))
      .catch(() => undefined);
    return () => {
      on = false;
    };
  }, [custId]);
  return (
    <aside className="tk-rail" aria-label={t("details")}>
      <section className="tk-sec">
        <h2>{t("details")}</h2>
        {row("state", t("d_state"), <span className={`pill tone-${STATE_TONE[tk.state]}`}>{t(`st_${tk.state}` as DeskKey)}</span>)}
        {row(
          "priority",
          t("d_priority"),
          <>
            <span className={`prio prio-${tk.priority}`} aria-hidden />
            {t(`pr_${tk.priority}` as DeskKey)}
          </>,
        )}
        {row(
          "assign",
          t("d_assignee"),
          agent !== undefined ? (
            <>
              <span className="who s22" data-tint={agent.tint} aria-hidden>
                {agent.initials}
              </span>
              {agent.name}
            </>
          ) : (
            t("unassigned")
          ),
        )}
        {row("team", t("d_team"), tk.teamId === null ? t("noTeam") : named(setup?.teams, tk.teamId))}
        {row(null, t("d_inbox"), named(setup?.inboxes, tk.inboxId))}
        {row(null, t("d_topic"), topicName ?? t("none"))}
        {row(
          "tags",
          t("d_tags"),
          view.tags.length === 0 ? (
            t("none")
          ) : (
            <>
              {view.tags.map((g) => (
                <span key={g} className="tk-chip">
                  {setup?.tags.find((x) => x.id === g)?.name ?? g}
                </span>
              ))}
            </>
          ),
        )}
        {row(null, t("d_product"), named(setup?.products, tk.productId))}
      </section>
      {facts.length > 0 && (
        <section className="tk-sec tk-facts">
          <h2>{t(tk.orderRef !== null ? "returnFacts" : "warrantyFacts")}</h2>
          {facts.map((f) => (
            <div key={f.k} className="tk-fact">
              <span>{f.k}</span>
              <span className="mono6" dir="ltr">
                {f.v}
              </span>
            </div>
          ))}
          <span className="tk-facts-note">{t("factsNote")}</span>
          {returned !== null && <AddOnSlot slot="record.actions" payload={returned} />}
        </section>
      )}
      {tk.mergedInto === null && view.clocks.length > 0 && (
        <section className="tk-sec">
          <h2>{t("targets")}</h2>
          {view.clocks.map((c) => (
            <ClockCard key={c.name} c={c} code={tk.code} />
          ))}
        </section>
      )}
      {view.people.length > 0 && (
        <section className="tk-sec">
          <h2>{t("people")}</h2>
          {view.people.map((p) => (
            <div key={p.id} className="tk-person">
              <strong dir="auto">{p.name ?? p.address}</strong>
              <span className="mono">{p.address}</span>
              <span className="tk-person-line">{p.state === "pending" ? t("ccPending", { name: "" }).replace(/^[\s:：]+/, "") : t("ccLine", { name: "", when: i18n.day(p.addedAt) }).trim()}</span>
              <span className="tk-person-text">{t("ccText")}</span>
            </div>
          ))}
        </section>
      )}
      <section className="tk-sec">
        <h2>{t("customer")}</h2>
        <div className="tk-cust">
          <span className="who s34 customer" aria-hidden>
            {initialsOf(custName)}
          </span>
          <span className="tk-cust-text">
            <strong dir="auto">{custName}</strong>
            <span>{cust?.since != null ? t("since", { d: i18n.day(cust.since) }) : t("noAccount")}</span>
          </span>
        </div>
        {emails.map((e) => (
          <div key={e.address} className="tk-email">
            <span className="mono">{e.address}</span>
            <span className={`tk-pill tone-${e.confirmed ? "pos" : "warn"}`}>{t(e.confirmed ? "confirmed" : "notConfirmed")}</span>
          </div>
        ))}
        {noSurveys && (
          <div className="tk-email">
            <span className="tk-pill tone-neutral">{t("noSurveys")}</span>
          </div>
        )}
        {(view.past.length > 0 || view.pastHidden > 0) && (
          <>
            <span className="tk-past-label">{t("pastRequests")}</span>
            {view.past.map((p) => (
              <button key={p.id} type="button" className="tk-past" onClick={() => go({ screen: "ticket", code: p.code, id: p.id })}>
                <span className="mono">{p.code}</span>
                <span className="tk-past-subject" dir="auto">
                  {p.subject}
                </span>
                <span className={`tk-pill tone-${STATE_TONE[p.state as DeskState]}`}>{t(`st_${p.state}` as DeskKey)}</span>
              </button>
            ))}
            {view.pastHidden > 0 && <span className="tk-past-more">{t("pastMore", {}, view.pastHidden)}</span>}
          </>
        )}
      </section>
    </aside>
  );
}

function ClockCard({ c, code }: { c: ClockRead; code: string }): ReactNode {
  const i18n = useDeskI18n();
  const { t, minutes } = i18n;
  const clock = t(`clk_${c.name}` as DeskKey);
  // A data-protection request counts a calendar month, and reads as the day it is due.
  const calendar = c.basis === "calendar";
  const tgt = c.target === null ? "" : calendar ? t("targetMonth") : minutes(c.target);
  const tone: Tone = c.state === "missed" ? "danger" : c.state === "at_risk" ? "warn" : c.state === "paused" ? "info" : c.state === "met" ? "pos" : "neutral";
  const icon =
    c.state === "missed" ? (
      <CircleAlert size={12} aria-hidden />
    ) : c.state === "at_risk" ? (
      <Timer size={12} aria-hidden />
    ) : c.state === "paused" ? (
      <Pause size={12} aria-hidden />
    ) : c.state === "ok" ? (
      <Clock size={12} aria-hidden />
    ) : c.state === "met" ? (
      <Check size={12} aria-hidden />
    ) : (
      <Dot size={12} aria-hidden />
    );
  const due = c.dueAt === null ? "" : i18n.stamp(c.dueAt);
  const live = c.state === "ok" || c.state === "at_risk";
  const chip = t(`cs_${c.state}` as DeskKey);
  const reason =
    calendar && live && c.dueAt !== null
      ? t("why_privacy", { date: i18n.day(c.dueAt) })
      : c.state === "missed"
        ? c.dueAt === null && (c.left ?? 0) >= 0
          ? t("rk_missedDone", { clock, target: tgt })
          : t("why_missed", { clock, over: minutes(-(c.left ?? 0)), target: tgt })
        : c.state === "at_risk"
          ? t("why_risk", { clock, left: minutes(c.left ?? 0), target: tgt, due })
          : c.state === "ok"
            ? t("why_running", { clock, left: minutes(c.left ?? 0), target: tgt, due })
            : c.state === "paused"
              ? t("why_paused", { clock, left: minutes(c.left ?? 0) })
              : c.state === "met"
                ? t("rk_met", { clock })
                : c.state === "not_started"
                  ? t("rk_not_started", { clock })
                  : t("rk_not_running", { clock });
  return (
    <div className="tk-clock">
      <div className="tk-clock-1">
        <strong>{clock}</strong>
        <span className="tk-clock-target">{tgt}</span>
        <span className={`tk-clock-chip tone-${tone}`}>
          {icon}
          {chip}
        </span>
      </div>
      <span className="tk-clock-why">{reason}</span>
      {/* Only a clock that has run has a working-out to show. */}
      {c.state !== "not_started" && c.state !== "not_running" && (
        <button type="button" className="tk-clock-how" onClick={() => go({ screen: "section", section: "targets", path: ["clock", code, c.name] })}>
          {t("clockHow")}
        </button>
      )}
    </div>
  );
}

/** The title and line above the ticket, for the shell's bar. */
export function useTicketTitle(): { title: string; sub: string } | null {
  const i18n = useDeskI18n();
  const view = useTicket((s) => s.view);
  if (view === null) return null;
  const tk = view.ticket;
  return { title: tk.subject, sub: i18n.t("ticketSub", { code: tk.code, name: ticketName(tk.name, isErased(view), (key) => i18n.t(key)), when: whenOf(i18n, tk.createdAt) }) };
}
