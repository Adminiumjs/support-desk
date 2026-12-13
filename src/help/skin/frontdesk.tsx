/**
 * FRONT DESK, THE HELP CENTRE'S OWN DRAWING OF ITS FRAME: the announcement,
 * the header and the footer's hours, from their slot's props. Every value is a
 * token, so a built-in look (Editorial, Lantern) or the owner's held accent
 * restyles these drawings without redrawing them; a skin package draws its own
 * from the same props.
 */
import { House, Inbox, LogIn, Megaphone, PenLine, Search } from "lucide-react";
import type { ComponentType, ReactNode } from "react";

import { useHelpI18n } from "../i18n.tsx";
import { useHelp, usePort } from "../store.ts";
import { Go, initialsOf } from "../ui.tsx";
import { Host } from "./hosts.tsx";
import type { RouteLink, SlotId, SlotProps, Target } from "./props.ts";
import { routeFor } from "./routes.ts";

/** A link to a route of the page's; one that opens nothing draws its words alone. */
function RouteA({ link, className, children, label }: { link: RouteLink | Target; className?: string; children: ReactNode; label?: string }) {
  const to = routeFor(link.to);
  if (to !== null)
    return (
      <Go to={to} {...(className === undefined ? {} : { className })} {...(label === undefined ? {} : { "aria-label": label })}>
        {children}
      </Go>
    );
  if (/^(https:\/\/|mailto:)/i.test(link.to))
    return (
      <a href={link.to} className={className} {...(link.to.toLowerCase().startsWith("https:") ? { rel: "noopener noreferrer" } : {})}>
        {children}
      </a>
    );
  return <span className={className}>{children}</span>;
}

function Announcement({ text, link, t }: SlotProps["announcement"]) {
  return (
    <div className="owner-ann" role="note" aria-label={t.label}>
      <div className="owner-ann-in">
        <Megaphone size={16} aria-hidden="true" />
        <p>
          <span dir="auto">{text}</span>
          {link === null ? null : (
            <>
              {" "}
              <RouteA link={link}>{link.label}</RouteA>
            </>
          )}
        </p>
      </div>
    </div>
  );
}

function Header({ name, logo, search, account, newRequest }: SlotProps["header"]) {
  const port = usePort();
  useHelp((s) => s.readerVersion);
  const view = useHelp((s) => s.route.view);
  const { t: tt } = useHelpI18n();
  const reader = port.reader();
  return (
    <header className="hdr">
      <div className="hdr-in">
        <Go to={{ view: "home" }} className="brand" aria-label={tt("homeLink", { name })}>
          {logo === null ? (
            <span className="brand-logo" aria-hidden="true">
              <House size={18} />
            </span>
          ) : (
            <span className="brand-logo" aria-hidden="true">
              <img src={logo.url} alt="" />
            </span>
          )}
          <span className="brand-name">{name}</span>
          <span className="brand-help">{tt("help")}</span>
        </Go>
        <span className="hdr-gap" />
        <nav className="hdr-nav only-desk" aria-label={tt("help")}>
          {search === null ? null : (
            <RouteA link={search} className="navlink">
              <Search size={17} aria-hidden="true" />
              {search.label}
            </RouteA>
          )}
          <Host id="language" />
          <Go to={routeFor(account.to) ?? { view: "home" }} className="navlink" {...(account.to === "requests" && (view === "mine" || view === "thread") ? { "aria-current": "page" as const } : {})}>
            {account.to === "requests" ? <Inbox size={17} aria-hidden="true" /> : <LogIn size={17} aria-hidden="true" />}
            {account.label}
          </Go>
          {reader.kind === "customer" ? (
            <span className="initials" title={reader.name ?? reader.email ?? undefined} aria-hidden="true">
              {initialsOf(reader.name ?? reader.email)}
            </span>
          ) : null}
          {newRequest === null ? null : (
            <RouteA link={newRequest} className="btn primary newreq">
              <PenLine size={17} aria-hidden="true" />
              {newRequest.label}
            </RouteA>
          )}
        </nav>
        <div className="hdr-nav only-phone">
          {search === null ? null : (
            <RouteA link={search} className="iconbtn" label={search.label}>
              <Search size={20} aria-hidden="true" />
            </RouteA>
          )}
          <Host id="language" />
          <Host id="menu" />
        </div>
      </div>
    </header>
  );
}

function Footer({ hours, t }: SlotProps["footer"]) {
  if (hours === null) return null;
  return (
    <div className="hours">
      <span>{t.hours}</span>
      <span className="mono">{hours}</span>
    </div>
  );
}

export const FRONT_DESK: { readonly [K in SlotId]: ComponentType<SlotProps[K]> } = { announcement: Announcement, header: Header, footer: Footer };
