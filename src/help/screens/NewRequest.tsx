/**
 * C5 New request: step one picks the topic; step two asks what the topic
 * asks for (product, order reference, serial number), the subject and what
 * happened, and a guest's name and address. Articles that may solve it show
 * under the subject and never block sending. A guest's request waits for
 * the confirm press in their mail; a signed-in customer's opens at once.
 */
import { CircleAlert, FileText, Mail, Send } from "lucide-react";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";

import { articleRoute, useHelpData } from "../data.tsx";
import { AttachField, useAttachments } from "../attach.tsx";
import { useHelpI18n, type HelpKey } from "../i18n.tsx";
import type { ArticleLine, FormOutcome, Topic } from "../port.ts";
import { emptyDraft, go, useHelp, usePort, type Draft } from "../store.ts";
import { FieldError, Go, PrivacyLine, Tile, useFocusHeading } from "../ui.tsx";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

type FieldName = "product" | "subject" | "body" | "files" | "name" | "email";

function TopicStep({ onPick }: { onPick: (t: Topic) => void }) {
  const { t } = useHelpI18n();
  const { topics } = useHelpData();
  const heading = useFocusHeading<HTMLHeadingElement>();
  return (
    <div className="page w720">
      <div className="form-head">
        <span className="mono">{t("stepOf", { n: 1 })}</span>
        <h1 ref={heading} tabIndex={-1} className="h1">
          {t("step1Q")}
        </h1>
        <p className="lead">{t("step1Lead")}</p>
      </div>
      <div className="chips" role="list">
        {topics.map((topic) => (
          <span role="listitem" key={topic.id}>
            <button type="button" className="chip" onClick={() => onPick(topic)}>
              {topic.name}
            </button>
          </span>
        ))}
      </div>
    </div>
  );
}

function Suggested({ subject }: { subject: string }) {
  const { t, locale } = useHelpI18n();
  const port = usePort();
  const data = useHelpData();
  const [hits, setHits] = useState<ArticleLine[]>([]);
  const q = subject.trim();
  useEffect(() => {
    if (!data.settings.kbOn || q.length < 4) {
      setHits([]);
      return;
    }
    let live = true;
    const timer = setTimeout(() => {
      // Each word on its own, so a long subject still finds the article that matches part of it.
      const words = q.split(/\s+/).filter((w) => w.length >= 4).slice(0, 4);
      Promise.all(words.map((w) => port.search(w, locale).catch(() => [] as ArticleLine[]))).then((lists) => {
        if (!live) return;
        const seen = new Map<string, { line: ArticleLine; n: number }>();
        for (const l of lists.flat()) seen.set(l.id, { line: l, n: (seen.get(l.id)?.n ?? 0) + 1 });
        setHits([...seen.values()].sort((a, b) => b.n - a.n).slice(0, 3).map((x) => x.line));
      });
    }, 400);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [q, locale, port, data.settings.kbOn]);
  if (hits.length === 0) return null;
  return (
    <div className="suggested" aria-live="polite">
      <strong>{t("suggestTitle")}</strong>
      <span>{t("suggestLead")}</span>
      {hits.map((h) => (
        <Go key={h.id} to={articleRoute(data, h.id, h.slug)}>
          <FileText size={16} aria-hidden="true" />
          &nbsp;{h.title}
        </Go>
      ))}
    </div>
  );
}

const REFUSAL: Record<Extract<FormOutcome, { ok: false }>["reason"], HelpKey> = {
  off: "formOffLead",
  mail: "formMailLead",
  topic: "formTopicGone",
  column: "formRefused",
  language: "formRefused",
  address: "formAddress",
  files: "formFiles",
  unreachable: "offLead",
};

export function FormOff() {
  const { t } = useHelpI18n();
  const heading = useFocusHeading<HTMLHeadingElement>();
  return (
    <div className="narrow w560">
      <div className="card rules">
        <span className="tile s52 soft" aria-hidden="true">
          <Mail size={24} />
        </span>
        <h1 ref={heading} tabIndex={-1} className="h1 rule after-tile">
          {t("formOffTitle")}
        </h1>
        <p className="lead">{t("formOffLead")}</p>
      </div>
    </div>
  );
}

export function NewRequest({ topic: topicParam }: { topic: string | null }) {
  const { t, locale } = useHelpI18n();
  const port = usePort();
  const data = useHelpData();
  const reader = port.reader();
  const id = useId();
  const stored = useHelp((s) => s.draft);
  const [draft, setDraftState] = useState<Draft>(() => {
    const base = stored ?? emptyDraft();
    const fromParam = topicParam === null ? null : (data.topics.find((x) => x.id === topicParam || x.id === `topic:${topicParam}`)?.id ?? null);
    return fromParam === null ? base : { ...base, topicId: fromParam };
  });
  const [errors, setErrors] = useState<Partial<Record<FieldName, HelpKey>>>({});
  const [refused, setRefused] = useState<Extract<FormOutcome, { ok: false }> | null>(null);
  const [busy, setBusy] = useState(false);
  const summary = useRef<HTMLDivElement | null>(null);
  const heading = useFocusHeading<HTMLHeadingElement>();
  const setDraft = (patch: Partial<Draft>) => setDraftState((d) => ({ ...d, ...patch }));
  const attachments = useAttachments(stored?.files ?? []);
  const sentFiles = attachments.items.flatMap((i) => (i.state === "sent" ? [i.file] : []));
  const sentKey = sentFiles.map((f) => f.id).join(" ");
  // The files the desk took ride in the draft, so a trip to an article keeps them.
  useEffect(() => {
    setDraftState((d) => (d.files.map((f) => f.id).join(" ") === sentKey ? d : { ...d, files: sentFiles }));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the ids
  }, [sentKey]);
  // The draft outlives the page (a wrong address, a trip to an article): kept after each change, never during a render.
  const started = useRef(false);
  useEffect(() => {
    if (!started.current) {
      started.current = true;
      return;
    }
    useHelp.setState({ draft });
  }, [draft]);
  const topic = data.topics.find((x) => x.id === draft.topicId);

  if (!data.settings.webFormOn) return <FormOff />;
  if (topic === undefined) return <TopicStep onPick={(picked) => setDraft({ topicId: picked.id, productId: picked.asksProduct ? draft.productId : null })} />;

  const guest = reader.kind !== "customer";
  const check = (): Partial<Record<FieldName, HelpKey>> => {
    const e: Partial<Record<FieldName, HelpKey>> = {};
    if (topic.asksProduct && data.products.length > 0 && draft.productId === null) e.product = "errProduct";
    if (draft.subject.trim() === "") e.subject = "errSubject";
    if (draft.body.trim() === "") e.body = "errWhat";
    if (guest && draft.name.trim() === "") e.name = "errName";
    if (guest && !EMAIL.test(draft.email.trim())) e.email = "errEmail";
    if (attachments.sending) e.files = "filesSending";
    return e;
  };
  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    if (busy) return;
    const e = check();
    setErrors(e);
    setRefused(null);
    if (Object.keys(e).length > 0) {
      requestAnimationFrame(() => summary.current?.focus());
      return;
    }
    setBusy(true);
    let outcome: FormOutcome;
    try {
      outcome = await port.send({
        topicId: topic.id,
        subject: draft.subject.trim(),
        body: draft.body.trim(),
        name: draft.name.trim(),
        email: draft.email.trim(),
        productId: topic.asksProduct ? draft.productId : null,
        orderRef: topic.asksOrder && draft.orderRef.trim() !== "" ? draft.orderRef.trim() : null,
        serial: topic.asksSerial && draft.serial.trim() !== "" ? draft.serial.trim() : null,
        language: locale,
        files: attachments.ids,
        retryKey: draft.retryKey,
      });
    } catch {
      outcome = { ok: false, reason: "unreachable" };
    }
    setBusy(false);
    if (!outcome.ok) {
      setRefused(outcome);
      if (outcome.reason === "topic") setDraft({ topicId: null });
      requestAnimationFrame(() => summary.current?.focus());
      return;
    }
    useHelp.setState({ draft: null });
    if (outcome.waitsForConfirm) {
      useHelp.setState({ pending: { email: draft.email.trim(), retryKey: draft.retryKey, draft } });
      go({ view: "sent" }, { replace: true });
    } else if (outcome.code !== null) {
      go({ view: "thread", code: outcome.code }, { replace: true, flash: "sent" });
    } else go({ view: "mine" }, { replace: true });
  };
  const err = (f: FieldName) => errors[f];
  const described = (...ids: (string | false)[]) => ids.filter((x): x is string => x !== false).join(" ") || undefined;
  const errList = (Object.entries(errors) as [FieldName, HelpKey][]).filter(([, v]) => v !== undefined);
  const target: Record<FieldName, string> = { product: `${id}-product`, subject: `${id}-subject`, body: `${id}-body`, files: `${id}-files`, name: `${id}-name`, email: `${id}-email` };

  return (
    <form className="page w720" noValidate onSubmit={(e) => void submit(e)}>
      <div className="form-head">
        <span className="mono">{t("stepOf", { n: 2 })}</span>
        <h1 ref={heading} tabIndex={-1} className="h1">
          {t("nrTitle")}
        </h1>
        <div className="topic-line">
          <span className="topic-pill">{t("topicIs", { topic: topic.name })}</span>
          <button type="button" className="btn text" onClick={() => setDraft({ topicId: null })}>
            {t("changeTopic")}
          </button>
        </div>
      </div>
      {errList.length > 0 || refused !== null ? (
        <div ref={summary} className="summary" tabIndex={-1} role="alert">
          <span>
            <CircleAlert size={19} aria-hidden="true" />
          </span>
          <div className="words">
            {refused !== null ? (
              <>
                <strong>{refused.reason === "mail" ? t("formMailTitle") : refused.reason === "unreachable" ? t("offTitle") : t("errSummary")}</strong>
                <span>{t(REFUSAL[refused.reason])}</span>
              </>
            ) : (
              <>
                <strong>{t("errSummary")}</strong>
                <ul>
                  {errList.map(([f, k]) => (
                    <li key={f}>
                      <a href={`#${target[f]}`} onClick={(e) => (e.preventDefault(), document.getElementById(target[f])?.focus())}>
                        {t(k)}
                      </a>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </div>
      ) : null}
      <div className="card form-card">
        {topic.kind === "privacy" ? (
          <p className="hint" role="note">
            {t("dpLine")}
          </p>
        ) : null}
        {topic.asksProduct && data.products.length > 0 ? (
          <fieldset className="fs" aria-describedby={described(`${id}-hp`, err("product") !== undefined && `${id}-ep`)}>
            <legend>{t("product")}</legend>
            <p id={`${id}-hp`} className="hint">
              {t("productHint")}
            </p>
            <div className="choices">
              {data.products.map((p, i) => (
                <button
                  key={p.id}
                  id={i === 0 ? target.product : undefined}
                  type="button"
                  className="choice"
                  aria-pressed={draft.productId === p.id}
                  onClick={() => setDraft({ productId: draft.productId === p.id ? null : p.id })}
                >
                  <Tile icon={p.icon} size={34} />
                  <span>{p.name}</span>
                </button>
              ))}
            </div>
            {err("product") === undefined ? null : <FieldError id={`${id}-ep`}>{t(err("product") as HelpKey)}</FieldError>}
          </fieldset>
        ) : null}
        {topic.asksOrder ? (
          <div className="field">
            <label htmlFor={`${id}-order`}>
              {t("orderRef")} <span className="subtle">({t("optional")})</span>
            </label>
            <p id={`${id}-ho`} className="hint">
              {t("orderHint")}
            </p>
            <input id={`${id}-order`} className="input" dir="ltr" maxLength={60} aria-describedby={`${id}-ho`} value={draft.orderRef} onChange={(e) => setDraft({ orderRef: e.target.value })} />
          </div>
        ) : null}
        {topic.asksSerial ? (
          <div className="field">
            <label htmlFor={`${id}-serial`}>
              {t("serial")} <span className="subtle">({t("optional")})</span>
            </label>
            <p id={`${id}-hs`} className="hint">
              {t("serialHint")}
            </p>
            <input id={`${id}-serial`} className="input" dir="ltr" maxLength={60} aria-describedby={`${id}-hs`} value={draft.serial} onChange={(e) => setDraft({ serial: e.target.value })} />
          </div>
        ) : null}
        <div className="field">
          <label htmlFor={target.subject}>{t("subject")}</label>
          <p id={`${id}-hsub`} className="hint">
            {t("subjectHint")}
          </p>
          <input
            id={target.subject}
            className="input"
            maxLength={200}
            aria-invalid={err("subject") !== undefined}
            aria-describedby={described(`${id}-hsub`, err("subject") !== undefined && `${id}-esub`)}
            value={draft.subject}
            onChange={(e) => setDraft({ subject: e.target.value })}
          />
          {err("subject") === undefined ? null : <FieldError id={`${id}-esub`}>{t(err("subject") as HelpKey)}</FieldError>}
          <Suggested subject={draft.subject} />
        </div>
        <div className="field">
          <label htmlFor={target.body}>{t("what")}</label>
          <p id={`${id}-hw`} className="hint">
            {t("whatHint")}
          </p>
          <textarea
            id={target.body}
            className="textarea"
            maxLength={20000}
            aria-invalid={err("body") !== undefined}
            aria-describedby={described(`${id}-hw`, err("body") !== undefined && `${id}-ew`)}
            value={draft.body}
            onChange={(e) => setDraft({ body: e.target.value })}
          />
          {err("body") === undefined ? null : <FieldError id={`${id}-ew`}>{t(err("body") as HelpKey)}</FieldError>}
        </div>
        <AttachField attachments={attachments} addId={target.files} error={err("files") === undefined ? null : t(err("files") as HelpKey)} />
        {guest ? (
          <div className="who">
            <div className="field">
              <label htmlFor={target.name}>{t("yourName")}</label>
              <input
                id={target.name}
                className="input"
                autoComplete="name"
                maxLength={120}
                aria-invalid={err("name") !== undefined}
                aria-describedby={described(err("name") !== undefined && `${id}-en`, `${id}-priv`)}
                value={draft.name}
                onChange={(e) => setDraft({ name: e.target.value })}
              />
              {err("name") === undefined ? null : <FieldError id={`${id}-en`}>{t(err("name") as HelpKey)}</FieldError>}
            </div>
            <div className="field">
              <label htmlFor={target.email}>{t("yourEmail")}</label>
              <input
                id={target.email}
                className="input"
                type="email"
                dir="ltr"
                autoComplete="email"
                maxLength={254}
                aria-invalid={err("email") !== undefined}
                aria-describedby={described(`${id}-he`, err("email") !== undefined && `${id}-ee`, `${id}-priv`)}
                value={draft.email}
                onChange={(e) => setDraft({ email: e.target.value })}
              />
              <p id={`${id}-he`} className="hint">
                {t("emailHint")}
              </p>
              {err("email") === undefined ? null : <FieldError id={`${id}-ee`}>{t(err("email") as HelpKey)}</FieldError>}
            </div>
          </div>
        ) : reader.email === null ? null : (
          <p className="hint">{t("replyTo", { email: reader.email })}</p>
        )}
        <PrivacyLine which="privacySend" id={`${id}-priv`} />
        <div className="form-end">
          <button type="submit" className="btn primary big" aria-disabled={busy}>
            <Send size={18} aria-hidden="true" className="flip" />
            {busy ? t("sending") : t("sendRequest")}
          </button>
        </div>
      </div>
    </form>
  );
}
