/**
 * The help centre's routes as a look may name them: the contract's `routes`
 * (`public/skin-contract.json`). A route id opens one of the page's own views;
 * anything else follows nowhere.
 */
import type { Route } from "../route.ts";

export const ROUTE_IDS = ["home", "help", "new", "requests", "status", "signin", "confirm", "legal-notice", "privacy", "accessibility"] as const;
export type RouteId = (typeof ROUTE_IDS)[number];

export const isRouteId = (to: string): to is RouteId => (ROUTE_IDS as readonly string[]).includes(to);

/** The view a route id opens, or null. `help` is the help home, where the search is; `confirm` is "Check your email". */
export function routeFor(to: string): Route | null {
  if (!isRouteId(to)) return null;
  switch (to) {
    case "home":
    case "help":
      return { view: "home" };
    case "new":
      return { view: "new", topic: null };
    case "requests":
      return { view: "mine" };
    case "status":
      return { view: "status" };
    case "signin":
      return { view: "signin" };
    case "confirm":
      return { view: "sent" };
    case "legal-notice":
    case "privacy":
    case "accessibility":
      return { view: "legal", page: to };
  }
}

/**
 * A view's name as the contract writes its screens. The rules screens are "Check your email" (`confirm`), sign in,
 * the code, the page a confirmation link opens (`confirmed`) and the legal pages.
 */
export function screenOf(route: Route): string {
  switch (route.view) {
    case "home":
      return "home";
    case "results":
    case "category":
    case "article":
      return "help";
    case "new":
      return "new";
    case "sent":
      return "confirm";
    case "confirm":
      return "confirmed";
    case "signin":
    case "signinLink":
      return "signin";
    case "code":
      return "code";
    case "mine":
    case "thread":
    case "requestLink":
      return "requests";
    case "status":
      return "status";
    case "legal":
      return route.page;
    case "notfound":
      return "not-found";
  }
}
