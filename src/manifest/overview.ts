/**
 * The Support Overview: the desk at a glance in Adminium's console, drawn by
 * Adminium's own widgets. Nothing on it is typed in: every figure is a count
 * the server makes of the desk's own tables.
 *
 * This first cut shows the counts a plain query says truly: the open work by
 * state, held mail, and the newest requests nobody has taken. The figures
 * that need the desk's own clock and its small-team rule (at risk and missed,
 * Needs you, the seven-day windows, first reply, the rating with its floor of
 * ten, mailbox health) come from the engine's one read of them and join the
 * page with it. No card splits by team or by person: a team under three
 * people must never get a row of its own, and only the desk's own figures
 * know that rule.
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

const byState = (i: string, place: Place, en: string, state: string, icon: string, more: Json = {}, words: Words = {}): Json =>
  card(i, "kpi-stat-card", place, en, { ...COUNT, iconName: icon, href: "@staff", binding: query("tickets", { shape: "single-metric", aggregations: [count("tickets")], filters: [eq("state", state), CONFIRMED] }), ...more }, words);

export const OVERVIEW_LAYOUT = {
  version: 1,
  toolbar: {
    link: { label: "Open the desk", labels: others("Open the desk"), href: "@staff", icon: "external-link" },
  },
  items: [
    byState("new", [0, 0, 3, 3], "New", "new", "inbox", { iconTone: "accent" }, { subtitle: "Nobody has answered yet" }),
    byState("open", [3, 0, 3, 3], "Open", "open", "messages-square"),
    byState("waiting", [6, 0, 3, 3], "Waiting on customer", "waiting", "hourglass", {}, { subtitle: "Their clock is paused" }),
    byState("on-hold", [9, 0, 3, 3], "On hold", "on_hold", "pause-circle", {}, { subtitle: "The customer is still waiting" }),
    card("held", "kpi-stat-card", [0, 3, 3, 3], "Held mail", {
      ...COUNT,
      iconName: "shield-alert",
      iconTone: "warn",
      href: "@staff/held",
      binding: query("held_mail", { shape: "single-metric", aggregations: [count("held")], filters: [eq("state", "held")] }),
    }, { subtitle: "Waiting for a person to decide" }),
    card("unassigned", "mini-table", [3, 3, 9, 6], "Nobody has taken these", {
      limit: 6,
      columns: [
        { name: "code", label: "Ticket", labels: others("Ticket") },
        { name: "subject", label: "Subject", labels: others("Subject") },
        { name: "priority", label: "Priority", labels: others("Priority"), logicalType: "enum", enumValues: ["urgent", "high", "normal", "low"] },
        { name: "created_at", label: "Opened", labels: others("Opened"), logicalType: "datetime" },
      ],
      viewAllHref: "@staff",
      binding: query("tickets", {
        shape: "record-list",
        select: ["id", "code", "subject", "priority", "created_at"],
        filters: [{ column: "assignee_id", op: "is_null" }, { column: "state", op: "in", value: ["new", "open", "on_hold"] }, CONFIRMED],
        orderBy: [{ column: "priority_rank", dir: "asc" }, { column: "created_at", dir: "asc" }],
        limit: 6,
      }),
    }, { subtitle: "The most urgent first", empty: "Every request has someone on it" }),
  ],
};
