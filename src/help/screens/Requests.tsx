/**
 * C6 My requests and C7 one request's thread: its progress, the customer's
 * and the team's messages, and what the reader can do now (reply, mark it
 * solved, say it isn't fixed, start a linked request once it's closed). A
 * ticket's own mail link opens just that request, without a sign-in.
 */
import { ArrowLeft, Check, ChevronRight, Clock, Download, Inbox, Link2, Paperclip, PenLine, Reply, SearchX, Send, ThumbsDown, ThumbsUp } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import { useAttachments } from "../attach.tsx";
import { useHelpData } from "../data.tsx";
import { useHelpI18n, type HelpKey } from "../i18n.tsx";
import { RequestRefused, type CustomerState, type Score, type RequestLine, type Thread as ThreadData, type ThreadFile } from "../port.ts";
import { go, newRetryKey, readerChanged, useHelp, usePort } from "../store.ts";
import { CodeChip, FieldError, Go, Offline, Skeleton, StatusPill, Tile, initialsOf, useFocusHeading, useLoad } from "../ui.tsx";
import { SignIn } from "./SignIn.tsx";

const OPEN: readonly CustomerState[] = ["new", "open", "waiting"];

function Missing() {
  const { t } = useHelpI18n();
  const port = usePort();
  const heading = useFocusHeading<HTMLHeadingElement>();
  return (
    <div className="page w780">
      <div className="card state">
        <span className="tile s52 plain" aria-hidden="true">
          <SearchX size={24} />
        </span>
        <h1 ref={heading} tabIndex={-1}>
          {t("missTitle")}
        </h1>
        <p>{t("missLead")}</p>
        {port.reader().kind === "customer" ? (
          <div className="btns">
            <Go to={{ view: "mine" }} className="btn primary">
              {t("missBtn")}
            </Go>
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function Mine() {
  const { t, day } = useHelpI18n();
  const port = usePort();
  const data = useHelpData();
  const version = useHelp((s) => s.readerVersion);
  const reader = port.reader();
  const heading = useFocusHeading<HTMLHeadingElement>();
  const [show, setShow] = useState<"open" | "done">("open");
  const load = useLoad(() => port.requests(), [version]);
  if (reader.kind === "guest" || (load.state === "error" && load.error instanceof RequestRefused)) return <SignIn />;
  if (load.state === "loading") return <Skeleton kind="list" />;
  if (load.state === "error") return <Offline onRetry={load.reload} />;
  // A request waiting for the reader comes first: it is the one that needs them.
  const open = load.data.filter((r) => OPEN.includes(r.state)).sort((a, b) => Number(b.state === "waiting") - Number(a.state === "waiting"));
  const done = load.data.filter((r) => !OPEN.includes(r.state));
  const shown = show === "open" ? open : done;
  const product = (r: RequestLine) => data.products.find((p) => p.id === r.productId);
  return (
    <div className="page mine">
      <div className="mine-head">
        <div className="words">
          <h1 ref={heading} tabIndex={-1} className="h1">
            {t("myRequests")}
          </h1>
          {reader.kind === "customer" && reader.email !== null ? (
            <span>{t("signedInAs", { email: "\u0000" }).split("\u0000").flatMap((p, i) => (i === 0 ? [p] : [<bdi key={i}>{reader.email}</bdi>, p]))}</span>
          ) : null}
        </div>
        {data.settings.webFormOn ? (
          <Go to={{ view: "new", topic: null }} className="btn primary">
            <PenLine size={17} aria-hidden="true" />
            {t("newRequest")}
          </Go>
        ) : null}
      </div>
      {reader.kind === "link" ? <LinkNote /> : null}
      {load.data.length === 0 ? (
        <div className="state dashed">
          <span className="tile s52 plain" aria-hidden="true">
            <Inbox size={24} />
          </span>
          <h2>{t("emptyTitle")}</h2>
          <p>{t("emptyLead")}</p>
          {data.settings.webFormOn ? (
            <div className="btns">
              <Go to={{ view: "new", topic: null }} className="btn primary">
                {t("emptyBtn")}
              </Go>
            </div>
          ) : null}
        </div>
      ) : (
        <>
          <div className="seg" role="group" aria-label={t("filterLabel")}>
            {(
              [
                ["open", t("filterOpen"), open.length],
                ["done", t("filterDone"), done.length],
              ] as const
            ).map(([k, label, n]) => (
              <button key={k} type="button" aria-pressed={show === k} onClick={() => setShow(k)}>
                {label}
                <span className="n">{n}</span>
              </button>
            ))}
          </div>
          {shown.length === 0 ? (
            <p className="lead">{show === "open" ? t("emptyTitle") : t("emptyDoneTitle")}</p>
          ) : (
            <ul className="reqs">
              {shown.map((r) => (
                <li key={r.code}>
                  <Go to={{ view: "thread", code: r.code }} className="card req">
                    <Tile icon={product(r)?.icon ?? "message-square"} size={40} />
                    <span className="words">
                      <span className="chipline">
                        <CodeChip code={r.code} />
                        <StatusPill state={r.state} />
                      </span>
                      <span className="subject" dir="auto">{r.subject}</span>
                      {r.updatedAt === null ? null : <span className="mono">{t("updatedOn", { date: day(r.updatedAt) })}</span>}
                      {r.state === "waiting" ? (
                        <span className="needs">
                          <Reply size={16} aria-hidden="true" />
                          {t("needsReply")}
                        </span>
                      ) : null}
                    </span>
                    <span className="chev">
                      <ChevronRight size={18} aria-hidden="true" className="flip" />
                    </span>
                  </Go>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

function LinkNote() {
  const { t } = useHelpI18n();
  return (
    <div className="note info">
      <span>
        <Link2 size={18} aria-hidden="true" />
      </span>
      <div className="words">
        <strong>{t("viaLink")}</strong>
        <span>{t("seeAllLead")}</span>
        <div className="act">
          <Go to={{ view: "signin" }} className="btn">
            {t("seeAll")}
          </Go>
        </div>
      </div>
    </div>
  );
}

const AGENT_TINTS = ["cpu", "wrench", "wifi", "truck", "circle-user", "thermometer", "plug-zap"];

/** Each team member keeps one tint across a thread, from their shown name. */
const agentTint = (author: string | null): string => {
  let h = 0;
  for (const c of author ?? "") h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return AGENT_TINTS[h % AGENT_TINTS.length] ?? "cpu";
};

const STEPS = ["node_received", "node_withus", "node_waiting", "node_solved"] as const;

/** Where the request is: each step done, the current one, or still to come. */
function stepsOf(state: CustomerState): ("done" | "cur" | "todo")[] {
  const cur = state === "new" ? 0 : state === "open" ? 1 : state === "waiting" ? 2 : 4;
  return STEPS.map((_, i) => (i < cur ? "done" : i === cur ? "cur" : "todo"));
}

function Progress({ state }: { state: CustomerState }) {
  const { t } = useHelpI18n();
  const steps = stepsOf(state);
  return (
    <ol className="steps" aria-label={t("progress")}>
      {STEPS.map((k, i) => (
        <li key={k} aria-current={steps[i] === "cur" ? "step" : undefined}>
          {i < STEPS.length - 1 ? <span className={`line${steps[i + 1] !== "todo" ? " on" : ""}`} aria-hidden="true" /> : null}
          <span className={`dot ${steps[i] ?? "todo"}`} aria-hidden="true">
            {steps[i] === "done" ? <Check size={11} strokeWidth={3.2} /> : null}
          </span>
          <span className="lbl">
            {t(k)}
            {steps[i] === "done" ? <span className="sr"> ✓</span> : null}
          </span>
        </li>
      ))}
    </ol>
  );
}

function FileLink({ code, file }: { code: string; file: ThreadFile }) {
  const { t, bytes } = useHelpI18n();
  const port = usePort();
  const [note, setNote] = useState<string | null>(null);
  const open = async () => {
    const url = await port.threadFileUrl(code, file).catch(() => null);
    if (url === null) return setNote(port.kind === "sample" ? t("downloadOnInstall") : t("offTitle"));
    const a = document.createElement("a");
    a.href = url;
    a.download = file.name ?? "file";
    a.click();
  };
  return (
    <>
      <button type="button" className="file" onClick={() => void open()}>
        <Download size={15} aria-hidden="true" />
        <span>{file.name ?? "file"}</span>
        {file.size === null ? null : <span className="mono">{bytes(file.size)}</span>}
        {file.scanned !== null && file.scanned !== "clean" ? <span className="mono">· {t("fileNotChecked")}</span> : null}
      </button>
      {note === null ? null : (
        <span className="hint" role="status">
          {note}
        </span>
      )}
    </>
  );
}

function ReplyBox({ thread, onDone }: { thread: ThreadData; onDone: (note: string, code: string) => void }) {
  const { t } = useHelpI18n();
  const port = usePort();
  const id = useId();
  const r = thread.request;
  const [body, setBody] = useState("");
  const [key, setKey] = useState(newRetryKey);
  const [err, setErr] = useState<HelpKey | null>(null);
  const [busy, setBusy] = useState(false);
  const attachments = useAttachments();
  const send = async () => {
    if (busy) return;
    if (body.trim() === "") {
      setErr("errReply");
      document.getElementById(`${id}-reply`)?.focus();
      return;
    }
    if (attachments.sending) return setErr("filesSending");
    setBusy(true);
    try {
      const got = await port.reply(r.code, body.trim(), key, attachments.ids);
      setBody("");
      setKey(newRetryKey());
      attachments.clear();
      onDone(got.followsUp !== null && got.code !== null && got.code !== r.code ? t("replyFollowUp", { code: got.code }) : t("replySent"), got.code ?? r.code);
    } catch (e) {
      setErr(e instanceof RequestRefused ? "stateChanged" : "offLead");
    }
    setBusy(false);
  };
  const solve = async () => {
    try {
      await port.solve(r.code);
      onDone(t("solvedLive"), r.code);
    } catch {
      setErr("stateChanged");
    }
  };
  return (
    <section className="card reply-card" id="reply">
      <label htmlFor={`${id}-reply`}>{r.replyFollowsUp ? t("replyNewLabel") : t("replyLabel")}</label>
      <textarea
        id={`${id}-reply`}
        className="textarea reply"
        placeholder={t("replyPh")}
        maxLength={20000}
        aria-invalid={err === "errReply"}
        aria-describedby={err === null ? undefined : `${id}-err`}
        value={body}
        onChange={(e) => (setBody(e.target.value), setErr(null))}
      />
      {attachments.input}
      {attachments.list}
      <div className="bar">
        <button type="button" className="btn quiet attach-btn" onClick={attachments.open}>
          <Paperclip size={16} aria-hidden="true" />
          {t("attachFile")}
        </button>
        {err === null ? null : <FieldError id={`${id}-err`}>{t(err)}</FieldError>}
        {r.canSolve ? (
          <button type="button" className="btn quiet" onClick={() => void solve()}>
            {t("solveBtn")}
          </button>
        ) : null}
        <button type="button" className="btn primary" aria-disabled={busy} onClick={() => void send()}>
          <Send size={17} aria-hidden="true" className="flip" />
          {t("sendReply")}
        </button>
      </div>
    </section>
  );
}

/** How long after the solve "Did we help?" is asked: as long as its mail waits. */
const SURVEY_AFTER_MS = 24 * 60 * 60_000;

/**
 * "Did we help?", once a request: asked on the page once its mail is due, and
 * recorded at once when the reader came by the mail's own answer. Yes or No,
 * then an optional word (Send or Skip), then thanks.
 */
function Rating({ code, solvedAt }: { code: string; solvedAt: string | null }) {
  const { t } = useHelpI18n();
  const port = usePort();
  const fromMail = useHelp((s) => (s.rateAnswer?.code === code ? s.rateAnswer.score : null));
  const [step, setStep] = useState<"reading" | "ask" | "word" | "thanks" | "none">("reading");
  const [score, setScore] = useState<Score | null>(null);
  const [word, setWord] = useState("");
  const [busy, setBusy] = useState(false);
  // A step the reader moved to takes the focus: the button they pressed is gone.
  const moved = useRef(false);
  const next = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (moved.current) next.current?.focus();
  }, [step]);
  useEffect(() => {
    let live = true;
    const mail = fromMail;
    void (async () => {
      try {
        const given = await port.rating(code);
        if (mail !== null) {
          useHelp.setState({ rateAnswer: null });
          // The click in the mail is the answer: kept now, whether or not they write a word.
          // A request reopened since the mail went out is not rated: no question, no thanks.
          const kept = given === null ? await port.rate(code, mail, null) : "answered";
          if (live) setStep(kept === "unsolved" ? "none" : "thanks");
          return;
        }
        const due = solvedAt !== null && Date.now() - Date.parse(solvedAt) >= SURVEY_AFTER_MS;
        if (live) setStep(given === null && due ? "ask" : "none");
      } catch {
        // A desk that doesn't ask, or a request no longer the reader's: no question.
        if (live) setStep("none");
      }
    })();
    return () => {
      live = false;
    };
    // The mail's answer is read once, as the page opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, port, solvedAt]);
  const send = async (withWord: boolean) => {
    if (score === null) return;
    moved.current = true;
    setBusy(true);
    try {
      const kept = await port.rate(code, score, withWord ? word : null);
      setStep(kept === "unsolved" ? "none" : "thanks");
    } catch {
      setStep("none");
    }
    setBusy(false);
  };
  if (step === "reading" || step === "none") return null;
  if (step === "thanks")
    return (
      <p ref={(el) => void (next.current = el)} tabIndex={-1} className="note pos rated" role="status">
        <span>
          <Check size={17} aria-hidden="true" />
        </span>
        <strong>{t("rateThanks")}</strong>
      </p>
    );
  if (step === "ask")
    return (
      <section className="card decide" aria-labelledby="rate-h">
        <h2 id="rate-h" className="rate-q">
          {t("rateQ")}
        </h2>
        <div className="btnrow">
          {(["good", "bad"] as const).map((s) => (
            <button
              key={s}
              type="button"
              className="btn"
              onClick={() => {
                moved.current = true;
                setScore(s);
                setStep("word");
              }}
            >
              {s === "good" ? <ThumbsUp size={16} aria-hidden="true" /> : <ThumbsDown size={16} aria-hidden="true" />}
              {t(s === "good" ? "yes" : "no")}
            </button>
          ))}
        </div>
      </section>
    );
  return (
    <section className="card decide" aria-labelledby="rate-w">
      <label id="rate-w" htmlFor="f-rate" className="rate-q">
        {t("rateComment")} <span className="opt">· {t("optional")}</span>
      </label>
      <textarea ref={(el) => void (next.current = el)} id="f-rate" className="textarea rate-word" rows={3} value={word} maxLength={2000} onChange={(e) => setWord(e.target.value)} />
      <div className="btnrow">
        <button type="button" className="btn primary" aria-disabled={busy} onClick={() => void send(true)}>
          {t("rateSend")}
        </button>
        <button type="button" className="btn text" aria-disabled={busy} onClick={() => void send(false)}>
          {t("rateSkip")}
        </button>
      </div>
    </section>
  );
}

function FixedQuestion({ thread, onDone }: { thread: ThreadData; onDone: (note: string, code: string) => void }) {
  const { t, date } = useHelpI18n();
  const port = usePort();
  const r = thread.request;
  const [said, setSaid] = useState<string | null>(null);
  if (r.reopenUntil === null) return null;
  return (
    <section className="card decide" aria-labelledby="fixed-h">
      <strong id="fixed-h">{t("fixedQ")}</strong>
      {said === null ? (
        <>
          <div className="btnrow">
            <button type="button" className="btn" onClick={() => setSaid(t("fixedThanks"))}>
              {t("fixedYes")}
            </button>
            <button
              type="button"
              className="btn"
              onClick={() =>
                void port.reopen(r.code).then(
                  () => onDone(t("reopened"), r.code),
                  () => setSaid(t("stateChanged")),
                )
              }
            >
              {t("fixedNo")}
            </button>
          </div>
          <p>{t("reopenUntil", { date: date(r.reopenUntil) })}</p>
        </>
      ) : (
        <p role="status">{said}</p>
      )}
    </section>
  );
}

export function Thread({ code }: { code: string }) {
  const { t, stamp } = useHelpI18n();
  const port = usePort();
  const data = useHelpData();
  const flash = useHelp((s) => s.flash);
  const version = useHelp((s) => s.readerVersion);
  const [round, setRound] = useState(0);
  const [live, setLive] = useState<string | null>(flash === "sent" ? t("reqSent") : null);
  const load = useLoad(() => port.thread(code), [code, version, round]);
  const heading = useRef<HTMLHeadingElement | null>(null);
  const reader = port.reader();
  useEffect(() => {
    if (load.state === "ok" && document.body.dataset["helpOpened"] === "1") heading.current?.focus({ preventScroll: true });
    document.body.dataset["helpOpened"] = "1";
  }, [load.state]);
  if (reader.kind === "guest" || (load.state === "error" && load.error instanceof RequestRefused && load.error.reason === "signin")) return <SignIn />;
  if (load.state === "loading") return <Skeleton kind="thread" />;
  if (load.state === "error") return load.error instanceof RequestRefused ? <Missing /> : <Offline onRetry={load.reload} />;
  if (load.data === null) return <Missing />;
  const th = load.data;
  const r = th.request;
  const product = data.products.find((p) => p.id === r.productId);
  const topic = data.topics.find((x) => x.id === r.topicId);
  const me = reader.kind === "customer" ? (reader.name ?? t("you")) : t("you");
  const after = (note: string, next: string) => {
    setLive(note);
    if (next !== code) go({ view: "thread", code: next });
    else setRound((n) => n + 1);
  };
  return (
    <div className="page thread">
      <Go to={{ view: "mine" }} className="backlink">
        <ArrowLeft size={17} aria-hidden="true" className="flip" />
        {t("myRequests")}
      </Go>
      {reader.kind === "link" ? <LinkNote /> : null}
      <div className="card th-head">
        <div className="th-top">
          <Tile icon={product?.icon ?? "message-square"} size={44} />
          <div className="words">
            <div className="chipline">
              <CodeChip code={r.code} large />
              <StatusPill state={r.state} />
            </div>
            <h1 ref={heading} tabIndex={-1} dir="auto">
              {r.subject}
            </h1>
            {product !== undefined || topic !== undefined ? <span className="prod">{product?.name ?? topic?.name}</span> : null}
            {r.followsUp === null ? null : (
              <span className="follows">
                {t("followsOn")}
                <Go to={{ view: "thread", code: r.followsUp }}>
                  <bdi>{r.followsUp}</bdi>
                </Go>
              </span>
            )}
          </div>
        </div>
        <Progress state={r.state} />
      </div>
      <ol className="msgs">
        {th.messages.map((m) => (
          <li key={m.id} className={`msg ${m.side}`}>
            <span className="ini" data-tint={m.side === "agent" ? agentTint(m.author) : undefined} aria-hidden="true">
              {m.side === "customer" ? initialsOf(me) : initialsOf(m.author ?? data.settings.name)}
            </span>
            <div className="body">
              <div className="by">
                <strong>{m.side === "customer" ? me : (m.author ?? t("support", { name: data.settings.name }))}</strong>
                {m.at === null ? null : (
                  <span className="mono" dir="ltr">
                    {stamp(m.at)}
                  </span>
                )}
              </div>
              <div className="bubble" dir="auto">{m.body}</div>
              {m.files.length === 0 ? null : (
                <div className="files">
                  {m.files.map((f) => (
                    <FileLink key={f.id} code={r.code} file={f} />
                  ))}
                </div>
              )}
            </div>
          </li>
        ))}
      </ol>
      <p className="live" role="status">
        {live}
      </p>
      {r.state === "waiting" ? (
        <div className="note warn" role="note">
          <span>
            <Reply size={18} aria-hidden="true" />
          </span>
          <div className="words">
            <strong>{t("waitTitle")}</strong>
            <span>{t("waitLead")}</span>
          </div>
        </div>
      ) : null}
      {r.state === "solved" ? <FixedQuestion key={`${r.code}-${String(round)}`} thread={th} onDone={after} /> : null}
      {data.settings.ratingsOn && (r.state === "solved" || r.state === "closed") ? <Rating key={r.code} code={r.code} solvedAt={r.solvedAt} /> : null}
      {r.replyFollowsUp ? (
        <div className="note plain" role="note">
          <span>
            <Clock size={18} aria-hidden="true" />
          </span>
          <div className="words">
            <span>{t("closedNote")}</span>
          </div>
        </div>
      ) : null}
      <ReplyBox key={`${r.code}-${r.state}`} thread={th} onDone={after} />
    </div>
  );
}

/** `/request#<code>`: a ticket's own mail link. It opens that one request, or offers a new link once it ended. */
export function RequestLink({ token, answer }: { token: string | null; answer: "yes" | "no" | null }) {
  const { t } = useHelpI18n();
  const port = usePort();
  const [held] = useState(token);
  const [state, setState] = useState<"opening" | "closed" | "unknown" | "asked" | "offline">("opening");
  const heading = useFocusHeading<HTMLHeadingElement>();
  useEffect(() => {
    if (held === null) {
      setState("unknown");
      return;
    }
    window.history.replaceState(null, "", window.location.pathname);
    port.openRequestLink(held).then(
      (got) => {
        if (!got.ok) return setState(got.reason);
        readerChanged();
        // The survey mail's answer goes with the request it opened: its page records it.
        if (answer !== null && got.code !== null) useHelp.setState({ rateAnswer: { code: got.code, score: answer === "yes" ? "good" : "bad" } });
        go(got.code === null ? { view: "mine" } : { view: "thread", code: got.code }, { replace: true });
      },
      () => setState("offline"),
    );
  }, [held, port, answer]);
  if (state === "opening")
    return (
      <div className="narrow w560" aria-busy="true">
        <p className="lead" role="status">
          {t("opening")}
        </p>
      </div>
    );
  if (state === "offline") return <Offline onRetry={() => setState("opening")} />;
  if (state === "unknown") return <Missing />;
  return (
    <div className="narrow w560">
      <div className="card rules">
        <span className="tile s52 plain" aria-hidden="true">
          <Clock size={24} />
        </span>
        <h1 ref={heading} tabIndex={-1} className="h1 rule after-tile">
          {t("lxTitle")}
        </h1>
        <p className="lead">{t("lxLead")}</p>
        {state === "asked" ? (
          <p className="live" role="status">
            {t("lxSent")}
          </p>
        ) : (
          <div className="btnrow">
            <button
              type="button"
              className="btn primary"
              onClick={() => {
                if (held !== null) void port.renewRequestLink(held).catch(() => undefined);
                setState("asked");
              }}
            >
              {t("lxBtn")}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
