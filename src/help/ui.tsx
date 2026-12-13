/**
 * The help centre's small parts: links that stay in the page, a load that
 * says when it failed, the tile, the status pill, the privacy line.
 */
import { CircleAlert, Shield, WifiOff } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";

import { useHelpI18n, type HelpKey } from "./i18n.tsx";
import { RowIcon } from "./icons.tsx";
import { usePrivacyWritten } from "./legal.ts";
import type { CustomerState } from "./port.ts";
import type { Route } from "./route.ts";
import { go, hrefOf } from "./store.ts";

/** A link to a help-centre address: a real `href`, opened in the page on a plain click. */
export function Go({ to, className, children, ...rest }: { to: Route; className?: string; children: ReactNode; "aria-label"?: string; "aria-current"?: "page" }) {
  const onClick = (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    go(to);
  };
  return (
    <a href={hrefOf(to)} className={className} onClick={onClick} {...rest}>
      {children}
    </a>
  );
}

export type Load<T> = { state: "loading" } | { state: "ok"; data: T } | { state: "error"; error: unknown };

/** A read the screen waits for; `reload` asks again. A read for an older key never lands on a newer screen. */
export function useLoad<T>(read: () => Promise<T>, key: readonly unknown[]): Load<T> & { reload: () => void } {
  const [load, setLoad] = useState<Load<T>>({ state: "loading" });
  const [round, setRound] = useState(0);
  const readRef = useRef(read);
  readRef.current = read;
  useEffect(() => {
    let live = true;
    setLoad({ state: "loading" });
    readRef.current().then(
      (data) => live && setLoad({ state: "ok", data }),
      (error: unknown) => live && setLoad({ state: "error", error }),
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...key, round]);
  const reload = useCallback(() => setRound((r) => r + 1), []);
  return { ...load, reload };
}

/** The page's heading takes focus when a screen opens after another, so a screen reader hears where it is. */
export function useFocusHeading<T extends HTMLElement>(): React.RefObject<T | null> {
  const ref = useRef<T | null>(null);
  useEffect(() => {
    if (document.body.dataset["helpOpened"] === "1") ref.current?.focus({ preventScroll: true });
    document.body.dataset["helpOpened"] = "1";
  }, []);
  return ref;
}

export function Tile({ icon, size, tint, className = "" }: { icon: string | null | undefined; size: 34 | 36 | 40 | 44 | 52; tint?: string | null; className?: string }) {
  const px = size === 52 ? 24 : size >= 40 ? 20 : 18;
  return (
    <span className={`tile ${size === 40 ? "" : `s${String(size)}`} ${className}`} data-tint={tint ?? icon ?? ""} aria-hidden="true">
      <RowIcon name={icon} size={px} />
    </span>
  );
}

const TONE: Record<CustomerState, string> = { new: "info", open: "info", waiting: "warn", solved: "pos", closed: "neutral" };

export function StatusPill({ state }: { state: CustomerState }) {
  const { t } = useHelpI18n();
  return (
    <span className="pill" data-chip="status" data-tone={TONE[state]}>
      {t(`st_${state}` as HelpKey)}
    </span>
  );
}

export function CodeChip({ code, large = false }: { code: string; large?: boolean }) {
  return (
    <span className={`code${large ? " l" : ""}`} dir="ltr">
      {code}
    </span>
  );
}

/** "We use your address only to …; see Privacy": the line under every form that asks for an address. */
export function PrivacyLine({ which, ruled = false, id }: { which: "privacySend" | "privacyConfirm" | "privacySignIn" | "privacyCode"; ruled?: boolean; id?: string }) {
  const { t } = useHelpI18n();
  // While Privacy is unwritten, the line names it with no link (the band does the same).
  const linked = usePrivacyWritten();
  const [before, after] = t(which, { privacy: "\u0000" }).split("\u0000");
  return (
    <p id={id} className={`privacy${ruled ? " ruled" : ""}`} data-legal="privacy-line">
      <span>
        <Shield size={16} aria-hidden="true" />
      </span>
      <span>
        {before}
        {linked ? <Go to={{ view: "legal", page: "privacy" }}>{t("privacyLink")}</Go> : t("privacyLink")}
        {after}
      </span>
    </p>
  );
}

export function FieldError({ id, children }: { id: string; children: ReactNode }) {
  return (
    <p className="err" id={id}>
      <CircleAlert size={16} aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}

/** "We can't reach Support right now": a read that failed, with a way to ask again. */
export function Offline({ onRetry }: { onRetry: () => void }) {
  const { t } = useHelpI18n();
  const ref = useFocusHeading<HTMLHeadingElement>();
  return (
    <div className="narrow w560">
      <div className="card state" role="alert">
        <span className="tile s52 plain" aria-hidden="true">
          <WifiOff size={24} />
        </span>
        <h1 ref={ref} tabIndex={-1}>
          {t("offTitle")}
        </h1>
        <p>{t("offLead")}</p>
        <div className="btns">
          <button type="button" className="btn primary" onClick={onRetry}>
            {t("tryAgain")}
          </button>
        </div>
      </div>
    </div>
  );
}

/** The grey shapes a screen shows while it reads, said once to a screen reader. */
export function Skeleton({ kind }: { kind: "home" | "article" | "thread" | "list" }) {
  const { t } = useHelpI18n();
  const bars = kind === "home" ? [60, 40, 90, 90, 90] : kind === "article" ? [30, 70, 20, 90, 85, 88, 60] : kind === "thread" ? [25, 80, 70, 70, 50] : [40, 85, 85, 85];
  return (
    <div className={kind === "home" ? "hero" : "page w780"} aria-busy="true">
      <span className="sr" role="status">
        {t("loading")}
      </span>
      <div className="hero-in" aria-hidden="true">
        {bars.map((w, i) => (
          <span key={i} className={`skel w${String(w)}${i === 1 && kind !== "list" ? " tall" : ""}`} />
        ))}
      </div>
    </div>
  );
}

export const initialsOf = (name: string | null | undefined): string => {
  const parts = (name ?? "").trim().split(/\s+/).filter((p) => p !== "");
  if (parts.length === 0) return "·";
  const first = parts[0]?.[0] ?? "";
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : "";
  return `${first}${last}`.toUpperCase();
};
