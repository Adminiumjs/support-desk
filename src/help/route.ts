/**
 * THE HELP CENTRE'S ADDRESSES.
 *
 * The manifest's customer routes (`/`, `/help`, `/new`, `/requests`,
 * `/status`, `/sign-in`, `/confirm`, the legal pages) and what lives under
 * them. Two more are the engine's own: `/c#<token>`, the emailed sign-in link,
 * and `/request#<code>`, a ticket's personal link. A token always rides in the
 * fragment, which a browser never sends to a server.
 */

export type Route =
  | { view: "home" }
  | { view: "results"; q: string }
  | { view: "category"; slug: string }
  | { view: "article"; slug: string; category: string | null }
  | { view: "new"; topic: string | null }
  | { view: "sent" }
  | { view: "confirm"; token: string | null }
  | { view: "signin" }
  | { view: "code" }
  | { view: "signinLink"; token: string | null }
  | { view: "mine" }
  | { view: "thread"; code: string }
  /** `answer`: the survey mail's "Did we help?" answer, carried in the link's fragment. */
  | { view: "requestLink"; token: string | null; answer?: "yes" | "no" }
  | { view: "status" }
  | { view: "legal"; page: "legal-notice" | "privacy" | "accessibility" }
  | { view: "notfound" };

export type View = Route["view"];

const fragment = (hash: string): string | null => {
  const raw = hash.replace(/^#/, "").split("&")[0] ?? "";
  return /^[A-Za-z0-9_-]{4,128}$/.test(raw) ? raw : null;
};

/** The survey mail's answer after the code (`#<code>&answer=yes`), or null. */
const answerOf = (hash: string): "yes" | "no" | null => {
  const found = /(?:^|&)answer=(yes|no)(?:&|$)/.exec(hash.replace(/^#/, ""));
  return found === null ? null : (found[1] as "yes" | "no");
};

const seg = (s: string): string => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

/** The route an address under the help centre's base opens. `path` has no base and no leading slash. */
export function parseRoute(path: string, search: string, hash: string): Route {
  const parts = path.replace(/^\/+|\/+$/g, "").split("/").filter((p) => p !== "").map(seg);
  const query = new URLSearchParams(search);
  const [a, b, c] = parts;
  if (a === undefined) return { view: "home" };
  if (a === "help") {
    if (b === undefined) {
      const q = (query.get("q") ?? "").trim();
      return q === "" ? { view: "home" } : { view: "results", q };
    }
    if (c === undefined) return { view: "category", slug: b };
    return parts.length === 3 ? { view: "article", slug: c, category: b } : { view: "notfound" };
  }
  if (a === "new") {
    if (b === undefined) return { view: "new", topic: query.get("topic") };
    return b === "sent" && c === undefined ? { view: "sent" } : { view: "notfound" };
  }
  if (a === "confirm" && b === undefined) return { view: "confirm", token: fragment(hash) };
  if (a === "sign-in") return b === undefined ? { view: "signin" } : b === "code" && c === undefined ? { view: "code" } : { view: "notfound" };
  if (a === "c" && b === undefined) return { view: "signinLink", token: fragment(hash) };
  if (a === "requests") return b === undefined ? { view: "mine" } : c === undefined ? { view: "thread", code: b } : { view: "notfound" };
  if (a === "request" && b === undefined) {
    const answer = answerOf(hash);
    return { view: "requestLink", token: fragment(hash), ...(answer === null ? {} : { answer }) };
  }
  if (a === "status" && b === undefined) return { view: "status" };
  if ((a === "legal-notice" || a === "privacy" || a === "accessibility") && b === undefined) return { view: "legal", page: a };
  return { view: "notfound" };
}

/** The address of a route under the base (no leading slash). */
export function pathOf(route: Route): string {
  const enc = encodeURIComponent;
  switch (route.view) {
    case "home":
      return "";
    case "results":
      return `help?q=${enc(route.q)}`;
    case "category":
      return `help/${enc(route.slug)}`;
    case "article":
      return `help/${enc(route.category ?? "all")}/${enc(route.slug)}`;
    case "new":
      return route.topic === null ? "new" : `new?topic=${enc(route.topic)}`;
    case "sent":
      return "new/sent";
    case "confirm":
      return "confirm";
    case "signin":
      return "sign-in";
    case "code":
      return "sign-in/code";
    case "signinLink":
      return "c";
    case "mine":
      return "requests";
    case "thread":
      return `requests/${enc(route.code)}`;
    case "requestLink":
      return "request";
    case "status":
      return "status";
    case "legal":
      return route.page;
    case "notfound":
      return "not-found";
  }
}

/**
 * The help centre's base: where Adminium serves it (`…/customer/`, an
 * instance's own `…/<slug>/customer/` too) or the build's own base.
 */
export function baseOf(pathname: string, buildBase: string): string {
  const at = pathname.indexOf("/customer/");
  if (at >= 0) return pathname.slice(0, at + "/customer/".length);
  return buildBase.endsWith("/") ? buildBase : `${buildBase}/`;
}
