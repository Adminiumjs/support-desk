/**
 * After a guest's request: "Check your email" (the one confirm link went to
 * their address), the confirm page that link opens (a press, so a mail
 * scanner opening it confirms nothing), "Thanks, we've got it", and the
 * expired link. A guest's request has no code until it is confirmed, so
 * none is shown before.
 */
import { ArrowRight, CircleCheck, Clock, Mail, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";

import { useHelpData } from "../data.tsx";
import { useHelpI18n } from "../i18n.tsx";
import { go, newRetryKey, readerChanged, useHelp, usePort } from "../store.ts";
import { CodeChip, Go, PrivacyLine, useFocusHeading } from "../ui.tsx";

export function Sent() {
  const { t } = useHelpI18n();
  const port = usePort();
  const pending = useHelp((s) => s.pending);
  const heading = useFocusHeading<HTMLHeadingElement>();
  const [said, setSaid] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (pending === null) return <Expired again={false} />;
  const again = async () => {
    setBusy(true);
    try {
      await port.confirmAgain(pending.retryKey);
      setSaid(t("sentAgainLive"));
    } catch {
      setSaid(t("offLead"));
    }
    setBusy(false);
  };
  const wrong = async () => {
    // The request that waits is taken back, so the wrong address never gets a second mail; the words stay.
    await port.withdraw(pending.retryKey).catch(() => false);
    useHelp.setState({ draft: { ...pending.draft, retryKey: newRetryKey() }, pending: null });
    go({ view: "new", topic: pending.draft.topicId }, { replace: true });
    requestAnimationFrame(() => document.querySelector<HTMLInputElement>("input[type=email]")?.focus());
  };
  return (
    <div className="narrow w560">
      <div className="card rules">
        <span className="tile s52 soft" aria-hidden="true">
          <Mail size={24} />
        </span>
        <h1 ref={heading} tabIndex={-1} className="h1 rule after-tile">
          {t("sentTitle")}
        </h1>
        <p className="lead fg">
          {t("sentTo", { email: "\u0000" })
            .split("\u0000")
            .flatMap((part, i) => (i === 0 ? [part] : [<bdi key={i}>{pending.email}</bdi>, part]))}
        </p>
        <p className="lead">{t("sentLine")}</p>
        <div className="btnrow">
          <button type="button" className="btn" aria-disabled={busy} onClick={() => void again()}>
            <RefreshCw size={17} aria-hidden="true" />
            {t("sendAgain")}
          </button>
          <button type="button" className="btn text" onClick={() => void wrong()}>
            {t("wrongAddress")}
          </button>
        </div>
        <p className="live" role="status">
          {said}
        </p>
        <PrivacyLine which="privacyConfirm" ruled />
      </div>
    </div>
  );
}

function Expired({ again }: { again: boolean }) {
  const { t } = useHelpI18n();
  const { settings } = useHelpData();
  const heading = useFocusHeading<HTMLHeadingElement>();
  return (
    <div className="narrow w560">
      <div className="card rules">
        <span className="tile s52 plain" aria-hidden="true">
          <Clock size={24} />
        </span>
        <h1 ref={heading} tabIndex={-1} className="h1 rule after-tile">
          {t("expTitle")}
        </h1>
        <p className="lead">{again ? t("expAgainLead") : t("expLead")}</p>
        {settings.webFormOn ? (
          <div className="btnrow">
            <Go to={{ view: "new", topic: null }} className="btn primary">
              {t("sendNewRequest")}
            </Go>
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** `/confirm#<token>`: the link in the confirm mail. Opening it only reads; the press confirms. */
export function ConfirmLink({ token }: { token: string | null }) {
  const { t } = useHelpI18n();
  const port = usePort();
  const { settings } = useHelpData();
  const heading = useFocusHeading<HTMLHeadingElement>();
  const [state, setState] = useState<"reading" | "ask" | "busy" | "done" | "expired" | "offline">("reading");
  /** The request the press opened for this reader; null when it opened none (the mail's link still will). */
  const [opened, setOpened] = useState<string | null>(null);
  useEffect(() => {
    if (token === null) {
      setState("expired");
      return;
    }
    // The token stays out of the address bar's history once read.
    window.history.replaceState(null, "", window.location.pathname);
    port.peekConfirm(token).then(
      (ok) => setState(ok ? "ask" : "expired"),
      () => setState("offline"),
    );
  }, [token, port]);
  const confirm = async () => {
    if (token === null) return;
    setState("busy");
    try {
      const out = await port.confirm(token);
      if (out.ok) {
        setOpened(out.code);
        if (out.code !== null) readerChanged();
      }
      setState(out.ok ? "done" : "expired");
    } catch {
      setState("offline");
    }
  };
  if (state === "expired") return <Expired again={false} />;
  if (state === "reading")
    return (
      <div className="narrow w560" aria-busy="true">
        <p className="sr" role="status">
          {t("loading")}
        </p>
      </div>
    );
  if (state === "done")
    return (
      <div className="narrow w560">
        <div className="card rules">
          <span className="tile s52" data-tint="wifi" aria-hidden="true">
            <CircleCheck size={24} />
          </span>
          <h1 ref={heading} tabIndex={-1} className="h1 rule after-tile">
            {t("gotTitle")}
          </h1>
          {opened === null ? null : (
            <p className="req-line">
              <span>{t("requestLabel")}</span>
              <CodeChip code={opened} large />
            </p>
          )}
          <h2 className="next-h">{t("nextTitle")}</h2>
          <ul className="next">
            {(["next1", "next2", "next3"] as const).map((k) => (
              <li key={k}>
                <span>
                  <CircleCheck size={17} aria-hidden="true" />
                </span>
                <span>{t(k, { name: settings.name })}</span>
              </li>
            ))}
          </ul>
          <div className="btnrow">
            {opened === null ? null : (
              <Go to={{ view: "thread", code: opened }} className="btn primary">
                {t("openRequest")}
                <ArrowRight size={17} aria-hidden="true" className="flip" />
              </Go>
            )}
            <Go to={{ view: "home" }} className="btn">
              {t("nfBtn")}
            </Go>
          </div>
        </div>
      </div>
    );
  return (
    <div className="narrow w560">
      <div className="card rules">
        <span className="tile s52 soft" aria-hidden="true">
          <Mail size={24} />
        </span>
        <h1 ref={heading} tabIndex={-1} className="h1 rule after-tile">
          {t("confirmTitle")}
        </h1>
        <p className="lead">{t("confirmLead", { name: settings.name })}</p>
        {state === "offline" ? (
          <p className="err" role="alert">
            {t("offTitle")}
          </p>
        ) : null}
        <div className="btnrow">
          <button type="button" className="btn primary big" aria-disabled={state === "busy"} onClick={() => void confirm()}>
            {t("confirmBtn")}
          </button>
        </div>
        <PrivacyLine which="privacyConfirm" ruled />
      </div>
    </div>
  );
}
