/**
 * The Support Overview: the desk at a glance in Adminium's console, drawn by
 * Adminium's own widgets. Nothing on it is typed in: every figure is one the
 * server makes of the desk's own tables.
 *
 * The desk's figures come from the engine's one read of them
 * (`kind: "desk-figures"`), worked out by the same function as Reports: open
 * work, at risk and missed by the desk's own clock, Needs you, the eight
 * weeks, the topics and the rating with its floor of ten answers. Those
 * cards are whole or refused: only a person who holds the desk's reports
 * right and reaches every ticket sees them. The rest are plain counts of the
 * app's own tables: work nobody has taken, the open incidents (which the
 * desk cannot know), the searches the help centre could not answer and its
 * public articles.
 *
 * No card splits by team or by person: a team under three people must never
 * get a row of its own, and only the desk's Reports know that rule.
 *
 * A request waiting for its guest to confirm their address is not work yet:
 * it is left out of every count here.
 */
import { l, titles as others } from "./labels.ts";

type Json = Record<string, unknown>;
type Place = [x: number, y: number, w: number, h: number];

const query = (table: string, rest: Json): Json => ({ kind: "table-query", source: { name: table, type: "table" }, ...rest });
const count = (alias: string): Json => ({ fn: "count", alias });
const eq = (column: string, value: unknown): Json => ({ column, op: "eq", value });
/** Work, not a guest's unconfirmed request. */
const CONFIRMED: Json = { column: "unconfirmed_until", op: "is_null" };
const COUNT = { metricFormat: "plain", deltaMode: "none", showSparkline: false };

interface Words {
  subtitle?: string;
  empty?: string;
}

function card(i: string, widget: string, [x, y, w, h]: Place, en: string, config: Json, words: Words = {}): Json {
  return {
    i,
    widget,
    x,
    y,
    w,
    h,
    config: {
      title: en,
      titles: l(en),
      ...(words.subtitle === undefined ? {} : { subtitle: words.subtitle, subtitles: others(words.subtitle) }),
      ...(words.empty === undefined ? {} : { emptyState: { titleKey: words.empty, titles: others(words.empty) } }),
      ...config,
    },
  };
}

/** One of the desk's own figures, over its tickets. */
const desk = (figure: string, shape: string, more: Json = {}): Json => ({ kind: "desk-figures", source: { name: "tickets", type: "table" }, shape, desk: { figure, ...more } });
/** A tile of the desk's: one figure of the last seven days, or of the queue as it stands. */
const tile = (i: string, place: Place, en: string, metric: string, icon: string, tone: string, subtitle: string, more: Json = {}): Json =>
  card(i, "kpi-stat-card", place, en, { ...COUNT, iconName: icon, iconTone: tone, href: "@staff", binding: desk("tiles", "single-metric", { metric, ...more }) }, { subtitle });
/** Still to do: not solved or closed, and not a guest's unconfirmed request. */
const OPEN = [{ column: "state", op: "in", value: ["new", "open", "waiting", "on_hold"] }, CONFIRMED];

export const OVERVIEW_LAYOUT = {
  version: 1,
  toolbar: {
    link: { label: "Open the desk", labels: others("Open the desk"), href: "@staff", icon: "external-link" },
  },
  items: [
    tile("open", [0, 0, 3, 3], "Open tickets", "open", "ticket", "accent", "Not solved yet"),
    tile("at-risk", [3, 0, 3, 3], "At risk", "atRisk", "clock-alert", "warn", "In the last quarter of a target"),
    tile("missed", [6, 0, 3, 3], "Missed target", "missed", "message-square-warning", "danger", "Past a reply or resolution target"),
    card("unassigned", "kpi-stat-card", [9, 0, 3, 3], "Unassigned", {
      ...COUNT,
      iconName: "inbox",
      iconTone: "info",
      href: "@staff",
      binding: query("tickets", { shape: "single-metric", aggregations: [count("tickets")], filters: [{ column: "assignee_id", op: "is_null" }, ...OPEN] }),
    }, { subtitle: "No one assigned yet" }),
    card("needs-you", "mini-table", [0, 3, 6, 6], "Needs you", {
      limit: 6,
      // A line says what it is; under it, the mailbox that stopped, or how many: held mails, or confirmed requests nobody started.
      columns: [
        { name: "kind", label: "What", labels: others("What") },
        { name: "address", label: "Mailbox", labels: others("Mailbox") },
        { name: "count", label: "How many", labels: others("How many"), logicalType: "integer" },
        { name: "code", label: "Ticket", labels: others("Ticket") },
        { name: "subject", label: "Subject", labels: others("Subject") },
        { name: "dueAt", label: "Due", labels: others("Due"), logicalType: "timestamptz" },
      ],
      secondary: ["address", "count"],
      viewAllHref: "@staff",
      binding: desk("needs-you", "record-list"),
    }, { subtitle: "What is due first, then what has stopped", empty: "Nothing needs you right now" }),
    card("weeks", "chart-multiline", [6, 3, 6, 6], "Tickets by week", { binding: desk("weeks", "multi-timeseries") }, { subtitle: "Made and solved, the last eight weeks" }),
    tile("rating", [0, 9, 3, 3], "Did we help?", "rating", "star", "pos", "Per cent who said yes, last 30 days. Shown from 10 answers", { days: 30 }),
    card("topics", "chart-ranking-bars", [3, 9, 5, 6], "By topic", { n: 6, metricFormat: "plain", binding: desk("topics", "categorical", { days: 30 }) }, { subtitle: "Tickets made in the last 30 days" }),
    card("incidents", "mini-table", [8, 9, 4, 6], "Active incidents", {
      limit: 4,
      columns: [
        { name: "title", label: "Incident", labels: others("Incident") },
        { name: "impact", label: "Impact", labels: others("Impact"), logicalType: "enum", enumValues: ["degraded", "outage", "maintenance"] },
        { name: "started_at", label: "Started", labels: others("Started"), logicalType: "timestamptz" },
      ],
      binding: query("incidents", {
        shape: "record-list",
        select: ["id", "title", "impact", "started_at"],
        filters: [{ column: "state", op: "in", value: ["investigating", "identified", "monitoring"] }, eq("published", true)],
        orderBy: [{ column: "started_at", dir: "desc" }],
        limit: 4,
      }),
    }, { subtitle: "On the status page now", empty: "No incident is open" }),
    card("searches", "mini-table", [0, 12, 3, 6], "Searches with no result", {
      limit: 5,
      columns: [
        { name: "query", label: "Searched for", labels: others("Searched for") },
        { name: "count", label: "Times", labels: others("Times"), logicalType: "integer" },
      ],
      binding: query("kb_misses", { shape: "record-list", select: ["id", "query", "count"], orderBy: [{ column: "count", dir: "desc" }, { column: "last_at", dir: "desc" }], limit: 5 }),
    }, { subtitle: "In the help centre", empty: "Every search found something" }),
    card("articles", "kpi-stat-card", [3, 15, 3, 3], "Help centre", {
      ...COUNT,
      iconName: "circle-check",
      iconTone: "pos",
      binding: query("kb_articles", { shape: "single-metric", aggregations: [count("articles")], filters: [eq("visibility", "public")] }),
    }, { subtitle: "Public articles" }),
  ],
};
