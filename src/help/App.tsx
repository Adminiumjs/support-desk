/**
 * THE HELP CENTRE: the customer's side of the desk.
 *
 * Reads the desk's switches and help rows once, then draws the screen the
 * address names inside the shell. Who is reading (a guest, a signed-in
 * customer, a request's own link) is the port's to say; every screen asks it.
 */
import { Eye } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

import { HelpDataContext, type HelpData } from "./data.tsx";
import { useHelpI18n } from "./i18n.tsx";
import { ArticlePage, Category } from "./screens/Article.tsx";
import { Home, Results } from "./screens/Home.tsx";
import { LegalPage } from "./screens/Legal.tsx";
import { NotFound } from "./screens/Misc.tsx";
import { NewRequest } from "./screens/NewRequest.tsx";
import { Mine, RequestLink, Thread } from "./screens/Requests.tsx";
import { ConfirmLink, Sent } from "./screens/Sent.tsx";
import { Code, SignIn, SignInLink } from "./screens/SignIn.tsx";
import { Status } from "./screens/Status.tsx";
import { Footer, Header, IncidentBand, OwnerAnnouncement } from "./shell/Shell.tsx";
import { HelpSkin, SKIN } from "./skin/kit.tsx";
import { screenOf } from "./skin/routes.ts";
import { brandCss } from "./brand.ts";
import { wornLook } from "./looks.ts";
import { routeFromLocation, useHelp, usePort } from "./store.ts";
import { Offline, Skeleton, useLoad } from "./ui.tsx";
import type { OwnerLook } from "./port.ts";
import type { Route } from "./route.ts";

function Screen({ route }: { route: Route }): ReactNode {
  switch (route.view) {
    case "home":
      return <Home />;
    case "results":
      return <Results q={route.q} />;
    case "category":
      return <Category slug={route.slug} />;
    case "article":
      return <ArticlePage slug={route.slug} />;
    case "new":
      return <NewRequest topic={route.topic} />;
    case "sent":
      return <Sent />;
    case "confirm":
      return <ConfirmLink token={route.token} />;
    case "signin":
      return <SignIn />;
    case "code":
      return <Code />;
    case "signinLink":
      return <SignInLink token={route.token} />;
    case "mine":
      return <Mine />;
    case "thread":
      return <Thread code={route.code} />;
    case "requestLink":
      return <RequestLink token={route.token} answer={route.answer ?? null} />;
    case "status":
      return <Status />;
    case "legal":
      return <LegalPage page={route.page} />;
    case "notfound":
      return <NotFound />;
  }
}

/**
 * The look worn and the owner's held brand, on the page's root; taken off again when the help centre goes. A
 * business's own skin package, when one is worn, is the look instead: no built-in look and no brand over it (the
 * Look pane locks accent, faces and corners while a package is worn).
 */
function useLookOnRoot(look: OwnerLook | null): void {
  const packageWorn = SKIN.useSkin() !== null;
  const worn = packageWorn ? null : wornLook(look?.look ?? null);
  const css = look === null || packageWorn ? null : brandCss(look, worn);
  useEffect(() => {
    const root = document.documentElement;
    if (worn === null) delete root.dataset["look"];
    else root.dataset["look"] = worn;
    return () => {
      delete root.dataset["look"];
    };
  }, [worn]);
  useEffect(() => {
    if (css === null) return;
    const style = document.createElement("style");
    style.dataset["brand"] = "helpdesk";
    style.textContent = css;
    document.head.appendChild(style);
    return () => style.remove();
  }, [css]);
}

/** The reader's theme, text size and motion, on the page's root. */
function usePrefsOnRoot(): void {
  const theme = useHelp((s) => s.theme);
  const textSize = useHelp((s) => s.textSize);
  const reduceMotion = useHelp((s) => s.reduceMotion);
  const [systemDark, setSystemDark] = useState(() => typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches);
  useEffect(() => {
    if (typeof matchMedia !== "function") return;
    const q = matchMedia("(prefers-color-scheme: dark)");
    const on = () => setSystemDark(q.matches);
    q.addEventListener("change", on);
    return () => q.removeEventListener("change", on);
  }, []);
  useEffect(() => {
    const root = document.documentElement;
    root.dataset["theme"] = theme === "system" ? (systemDark ? "dark" : "light") : theme;
    root.dataset["text"] = textSize;
    root.dataset["motion"] = reduceMotion ? "reduce" : "normal";
  }, [theme, systemDark, textSize, reduceMotion]);
}

export function HelpApp({ preview }: { preview: boolean }) {
  const { t, locale } = useHelpI18n();
  const port = usePort();
  const route = useHelp((s) => s.route);
  usePrefsOnRoot();
  useEffect(() => {
    useHelp.setState({ route: routeFromLocation() });
    const back = () => useHelp.setState({ route: routeFromLocation(), flash: null });
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);
  const load = useLoad(async (): Promise<HelpData> => {
    const [settings, topics, products, categories, articles, legal] = await Promise.all([port.settings(), port.topics(), port.products(), port.categories(), port.articles(), port.legal()]);
    const incidents = settings.statusOn ? await port.incidents().catch(() => []) : [];
    // An article in another language than the reader's is left out when the desk keeps one per language.
    const mine = articles.filter((a) => a.language === null || a.language === locale || !articles.some((b) => b.slug === a.slug && b.language === locale));
    return { settings, topics, products, categories, articles: mine, incidents, legal };
  }, [locale]);
  useLookOnRoot(load.state === "ok" ? load.data.settings.look : null);
  useEffect(() => {
    if (load.state === "ok" && load.data.settings.name !== "") document.title = `${load.data.settings.name} ${t("help")}`;
  }, [load, t]);
  return (
    <div className="hc">
      <a className="skip" href="#main">
        {t("skipToContent")}
      </a>
      {preview ? (
        <div className="preview-band" role="status" data-preview="banner">
          <Eye size={17} aria-hidden="true" />
          <span>{t("previewBanner")}</span>
        </div>
      ) : null}
      {load.state === "loading" ? (
        <main id="main" tabIndex={-1}>
          <Skeleton kind="home" />
        </main>
      ) : load.state === "error" ? (
        <main id="main" tabIndex={-1}>
          <Offline onRetry={load.reload} />
        </main>
      ) : (
        <HelpDataContext.Provider value={load.data}>
          <HelpSkin>
          <Header />
          <OwnerAnnouncement />
          {/* The status page says it all itself. */}
          {route.view === "status" ? null : <IncidentBand />}
          {/* A rules screen's main (every screen, tier B): a worn skin's text faces never reach it. */}
          <main id="main" tabIndex={-1} {...(SKIN.isRulesScreen(screenOf(route)) ? { "data-kit-rules-main": "" } : {})}>
            <Screen key={`${route.view}:${JSON.stringify(route)}`} route={route} />
          </main>
          <Footer />
          </HelpSkin>
        </HelpDataContext.Provider>
      )}
    </div>
  );
}
