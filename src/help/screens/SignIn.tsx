/**
 * C6 sign-in: an address, then the emailed link or its 6-digit code. The
 * answer is the same whether the address has requests or not, so the page
 * never tells who is a customer. `/c#<token>` is the emailed link itself.
 */
import { KeyRound, Mail } from "lucide-react";
import { useEffect, useId, useState, type FormEvent } from "react";

import { useHelpData } from "../data.tsx";
import { useHelpI18n, type HelpKey } from "../i18n.tsx";
import { go, readerChanged, useHelp, usePort } from "../store.ts";
import { FieldError, PrivacyLine, useFocusHeading } from "../ui.tsx";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function SignIn({ expired = false }: { expired?: boolean }) {
  const { t, locale } = useHelpI18n();
  const port = usePort();
  const { settings } = useHelpData();
  const id = useId();
  const heading = useFocusHeading<HTMLHeadingElement>();
  const [email, setEmail] = useState(useHelp.getState().signInEmail ?? "");
  const [err, setErr] = useState<HelpKey | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const value = email.trim();
    if (!EMAIL.test(value)) {
      setErr("errEmail");
      document.getElementById(`${id}-email`)?.focus();
      return;
    }
    setBusy(true);
    try {
      await port.requestSignIn(value, locale);
      useHelp.setState({ signInEmail: value });
      go({ view: "code" });
    } catch {
      setErr("offLead");
    }
    setBusy(false);
  };
  return (
    <div className="narrow w520">
      <form className="card rules" noValidate onSubmit={(e) => void submit(e)}>
        <h1 ref={heading} tabIndex={-1} className="h1 rule">
          {t("signInTitle")}
        </h1>
        {expired ? (
          <p className="err" role="alert">
            {t("linkExpired")}
          </p>
        ) : null}
        <p className="lead">{t("signInLead", { name: settings.name })}</p>
        <div className="field">
          <label htmlFor={`${id}-email`}>{t("email")}</label>
          <input
            id={`${id}-email`}
            className="input"
            type="email"
            dir="ltr"
            autoComplete="email"
            aria-invalid={err === "errEmail"}
            aria-describedby={[err === null ? "" : `${id}-err`, `${id}-priv`].filter((x) => x !== "").join(" ")}
            value={email}
            onChange={(e) => (setEmail(e.target.value), setErr(null))}
          />
          {err === null ? null : <FieldError id={`${id}-err`}>{t(err)}</FieldError>}
        </div>
        <button type="submit" className="btn primary big" aria-disabled={busy}>
          <Mail size={18} aria-hidden="true" />
          {t("emailMeLink")}
        </button>
        <p className="nopass">
          <KeyRound size={16} aria-hidden="true" />
          {t("noPassword")}
        </p>
        <PrivacyLine which="privacySignIn" ruled id={`${id}-priv`} />
      </form>
    </div>
  );
}

export function Code() {
  const { t } = useHelpI18n();
  const port = usePort();
  const id = useId();
  const heading = useFocusHeading<HTMLHeadingElement>();
  const email = useHelp((s) => s.signInEmail);
  const [code, setCode] = useState("");
  const [err, setErr] = useState<HelpKey | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (email === null) go({ view: "signin" }, { replace: true });
  }, [email]);
  if (email === null) return null;
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!/^\d{6}$/.test(code)) {
      setErr("codeShort");
      document.getElementById(`${id}-code`)?.focus();
      return;
    }
    setBusy(true);
    try {
      const got = await port.verifyCode(email, code);
      if (got.ok) {
        readerChanged();
        go({ view: "mine" }, { replace: true });
        return;
      }
      setErr(got.triesLeft <= 0 ? "codeTooMany" : "codeWrong");
    } catch {
      setErr("offLead");
    }
    setBusy(false);
  };
  const lead = t("codeLead", { email: "\u0000" }).split("\u0000");
  return (
    <div className="narrow w520">
      <form className="card rules" noValidate onSubmit={(e) => void submit(e)}>
        <span className="tile s52 soft" aria-hidden="true">
          <Mail size={24} />
        </span>
        <h1 ref={heading} tabIndex={-1} className="h1 rule after-tile">
          {t("codeTitle")}
        </h1>
        <p className="lead">{lead.flatMap((part, i) => (i === 0 ? [part] : [<bdi key={i}>{email}</bdi>, part]))}</p>
        <div className="field">
          <label htmlFor={`${id}-code`}>{t("codeLabel")}</label>
          <input
            id={`${id}-code`}
            className="input code6"
            dir="ltr"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            aria-invalid={err !== null}
            aria-describedby={[err === null ? "" : `${id}-err`, `${id}-priv`].filter((x) => x !== "").join(" ")}
            value={code}
            onChange={(e) => (setCode(e.target.value.replace(/\D/g, "").slice(0, 6)), setErr(null))}
          />
          {err === null ? null : <FieldError id={`${id}-err`}>{t(err)}</FieldError>}
        </div>
        <div className="btnrow">
          <button type="submit" className="btn primary big" aria-disabled={busy || err === "codeTooMany"}>
            {t("codeContinue")}
          </button>
        </div>
        <button type="button" className="btn text tight" onClick={() => go({ view: "signin" })}>
          {t("otherEmail")}
        </button>
        <PrivacyLine which="privacyCode" ruled id={`${id}-priv`} />
      </form>
    </div>
  );
}

/** `/c#<token>`: the emailed sign-in link. It opens a session or says it ended. */
export function SignInLink({ token }: { token: string | null }) {
  const { t } = useHelpI18n();
  const port = usePort();
  const [ended, setEnded] = useState(false);
  useEffect(() => {
    if (token === null) {
      setEnded(true);
      return;
    }
    window.history.replaceState(null, "", window.location.pathname);
    port.openSignInLink(token).then(
      (ok) => {
        if (!ok) return setEnded(true);
        readerChanged();
        go({ view: "mine" }, { replace: true });
      },
      () => setEnded(true),
    );
  }, [token, port]);
  if (ended) return <SignIn expired />;
  return (
    <div className="narrow w520" aria-busy="true">
      <p className="lead" role="status">
        {t("signingIn")}
      </p>
    </div>
  );
}
