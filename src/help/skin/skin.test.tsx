/**
 * THE HELP CENTRE'S SKIN SEAM, AS FAR AS IT NEEDS NO BROWSER.
 *
 *   - The contract names exactly what the page's own code draws (the kit's conformance check): the three slots, their
 *     props and words, the two hosts, the routes, every view as a rules screen (tier B; nothing is free).
 *   - A skin that fits is one the kit takes; one that reaches past the contract is refused: a prop the page never
 *     gives, a host a slot may not place, a header without the language switch, a slot inside a screen's main, a skin
 *     for another app or another major (the made-up test skin and its hostile twins).
 *   - Front Desk draws each slot from its props alone, inside a wrapper that takes no box; the owner's line links a
 *     route or a checked address and nothing else.
 *   - The start-up is wired where it must be: the help centre's start on a real Adminium takes the served look and
 *     boots the config's skin before the first paint; the demo never boots one.
 *
 * Loading a package, `?skin=off`, the fallback and the CSS filter run in a real browser: the contract's proof
 * (`src/contract/skins.contract.test.ts`).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { checkSkin, contractConformance } from "@adminiumjs/skin-kit/testing";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, describe, expect, it } from "vitest";

import { HelpDataContext, type HelpData } from "../data.tsx";
import { HelpI18nProvider, type T } from "../i18n.tsx";
import { sampleHelpPort } from "../sample-port.ts";
import { setPort } from "../store.ts";
import type { Route } from "../route.ts";
import { CONTRACT, SKIN } from "./kit.tsx";
import { HOSTS, REQUIRED_HOSTS, RULES_SLOTS, SLOT_HOSTS, SLOT_PROPS, type SlotId } from "./props.ts";
import { ROUTE_IDS, routeFor, screenOf } from "./routes.ts";
import { Slot, WORDS } from "./slot.tsx";
import { smallSkin } from "./testing.ts";

const SLOT_IDS = Object.keys(SLOT_PROPS) as SlotId[];

/** Every view the help centre has, once each. */
const VIEWS: Route[] = [
  { view: "home" },
  { view: "results", q: "x" },
  { view: "category", slug: "x" },
  { view: "article", slug: "x", category: null },
  { view: "new", topic: null },
  { view: "sent" },
  { view: "confirm", token: null },
  { view: "signin" },
  { view: "code" },
  { view: "signinLink", token: null },
  { view: "mine" },
  { view: "thread", code: "x" },
  { view: "requestLink", token: null },
  { view: "status" },
  { view: "legal", page: "legal-notice" },
  { view: "legal", page: "privacy" },
  { view: "legal", page: "accessibility" },
  { view: "notfound" },
];

describe("the help centre's contract and its code", () => {
  it("names what the page's own code draws (the kit's conformance check)", () => {
    expect(
      contractConformance(CONTRACT, {
        slots: SLOT_IDS,
        hosts: HOSTS,
        slotHosts: SLOT_HOSTS as Record<string, readonly string[]>,
        rulesSlots: RULES_SLOTS,
        routes: ROUTE_IDS,
        words: Object.fromEntries(SLOT_IDS.map((id) => [id, Object.keys(WORDS[id](((k: string) => k) as unknown as T))])),
        views: VIEWS.map(screenOf),
        free: [],
      }),
    ).toEqual([]);
    for (const id of SLOT_IDS) {
      expect(Object.keys(CONTRACT.slots[id]!.props), id).toEqual([...SLOT_PROPS[id]]);
      expect(CONTRACT.slots[id]?.requiredHosts ?? [], id).toEqual(REQUIRED_HOSTS[id] ?? []);
    }
    expect(CONTRACT.hosts).toEqual({ language: {}, menu: {} });
  });

  it("calls every view a rules screen, and one nobody names too (tier B: nothing is free)", () => {
    for (const route of VIEWS) expect(SKIN.isRulesScreen(screenOf(route)), route.view).toBe(true);
    expect(SKIN.isRulesScreen("something-new")).toBe(true);
  });

  it("opens each route id the contract names, and nothing else", () => {
    for (const id of ROUTE_IDS) expect(routeFor(id), id).not.toBeNull();
    for (const bad of ["javascript:alert(1)", "https://x.test", "desk", "", "inbox"]) expect(routeFor(bad), bad).toBeNull();
    expect(routeFor("requests")).toEqual({ view: "mine" });
    expect(routeFor("privacy")).toEqual({ view: "legal", page: "privacy" });
  });
});

describe("a business's own skin, checked", () => {
  const slots = (s: Record<string, unknown>) => s["slots"] as Record<string, { c: { t: string; name?: string; text?: string }[] }>;

  it("takes the made-up test skin", () => {
    expect(checkSkin(CONTRACT, smallSkin(), [])).toEqual({ ok: true, problems: [] });
  });

  it("refuses its hostile twins", () => {
    const twins: [string, Record<string, unknown>][] = [
      ["a prop the page never gives", smallSkin((s) => slots(s)["footer"]!.c.push({ t: "text", text: "{email}" }))],
      ["a host the footer may not place", smallSkin((s) => slots(s)["footer"]!.c.push({ t: "host", name: "menu" }))],
      ["a header without the language switch", smallSkin((s) => (slots(s)["header"]!.c = slots(s)["header"]!.c.filter((b) => b.name !== "language")))],
      ["a slot inside a screen's main", smallSkin((s) => ((s["slots"] as Record<string, unknown>)["thread"] = { t: "text", text: "x" }))],
      ["a legal band of its own", smallSkin((s) => ((s["slots"] as Record<string, unknown>)["legal"] = { t: "text", text: "x" }))],
      ["another app's", smallSkin((s) => (s["of"] = { app: "clinic", contract: "1.0" }))],
      ["another major's", smallSkin((s) => (s["of"] = { app: "helpdesk", contract: "2.0" }))],
      ["a link to javascript:", smallSkin((s) => slots(s)["header"]!.c.push({ t: "link", to: "javascript:alert(1)", text: "x" } as never))],
    ];
    for (const [why, twin] of twins) expect(checkSkin(CONTRACT, twin, []).ok, why).toBe(false);
  });
});

describe("Front Desk's drawing of each slot", () => {
  let data: HelpData;
  beforeAll(async () => {
    // The links read the page's address for their href: a page at the help centre's root.
    (globalThis as { window?: unknown }).window ??= { location: { pathname: "/", search: "" } };
    const port = sampleHelpPort();
    setPort(port);
    const [settings, topics, products, categories, articles, legal] = await Promise.all([port.settings(), port.topics(), port.products(), port.categories(), port.articles(), port.legal()]);
    data = { settings, topics, products, categories, articles, incidents: [], legal };
  });
  const draw = (node: ReactNode) =>
    renderToStaticMarkup(
      <HelpI18nProvider>
        <HelpDataContext.Provider value={data}>{node}</HelpDataContext.Provider>
      </HelpI18nProvider>,
    );

  it("draws the header from its props, with the page's language switch and menu, in a box-less wrapper", () => {
    const html = draw(<Slot id="header" props={{ name: "Hearth", logo: null, search: null, language: { label: "English (US)", tag: "en-US" }, account: { label: "Sign in", to: "signin" }, newRequest: { label: "New request", to: "new" } }} />);
    expect(html).toMatch(/^<[a-z]+ class="hc-slot" data-slot="header"/);
    expect(html).toContain('aria-label="Hearth Help home"');
    expect(html).toContain('aria-haspopup="listbox"');
    expect(html).toContain('aria-label="Menu"');
    expect(html).toContain("New request");
    expect(html).not.toContain("Search");
  });

  it("draws the footer's hours, and nothing when there are none", () => {
    expect(draw(<Slot id="footer" props={{ hours: "Mon–Fri 08:30–17:30" }} />)).toContain("Support hours");
    expect(draw(<Slot id="footer" props={{ hours: null }} />)).not.toContain("Support hours");
  });

  it("draws the owner's line with a link to a route or a checked address, and words only for anything else", () => {
    const route = draw(<Slot id="announcement" props={{ text: "Closed Friday.", link: { label: "Status", to: "status" } }} />);
    expect(route).toContain('role="note"');
    expect(route).toMatch(/href="[^"]*status"/);
    const out = draw(<Slot id="announcement" props={{ text: "News.", link: { label: "Read", to: "https://example.com/news" } }} />);
    expect(out).toContain('href="https://example.com/news"');
    const bad = draw(<Slot id="announcement" props={{ text: "News.", link: { label: "Read", to: "javascript:alert(1)" } }} />);
    expect(bad).not.toContain("javascript:");
    expect(bad).toContain("Read");
  });
});

describe("where the start-up is wired", () => {
  const boot = readFileSync(join(__dirname, "..", "boot.tsx"), "utf8");

  it("takes the served look and boots the config's skin before the first paint, and never in the demo", () => {
    const start = boot.slice(boot.indexOf("export async function bootHelp"));
    expect(start).toContain("takeServedLook(config.look)");
    expect(start).toContain("bootSkin(config.skin");
    expect(start.indexOf("bootSkin(")).toBeLessThan(start.indexOf("createRoot("));
    // Only inside the branch that has a served config: the demo has none.
    expect(start.slice(0, start.indexOf("bootSkin(")).includes("if (config !== null)")).toBe(true);
  });
});
