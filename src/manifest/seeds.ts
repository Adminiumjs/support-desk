/**
 * The rows a fresh install starts with, so the desk works before anyone adds
 * sample data, and removing sample data can never take them away: one team,
 * one inbox with its acknowledgement off, a target for each priority, working
 * hours, the topics, and the settings row. Each name is written in the
 * installing person's language.
 *
 * Who works on the desk is not known where a manifest is written, so no agent
 * is seeded: the owner adds themself from the desk's People tab.
 */
import { l } from "./labels.ts";

const t = (en: string) => ({ "@t": l(en) });
const ref = (label: string) => ({ "@ref": label });
const WORKDAYS = ["mon", "tue", "wed", "thu", "fri"] as const;

/** Minutes per priority: first reply, each next reply, resolution, all in working minutes. */
export const TARGETS = {
  urgent: { first: 30, next: 60, resolution: 240 },
  high: { first: 60, next: 120, resolution: 540 },
  normal: { first: 240, next: 480, resolution: 1620 },
  low: { first: 480, next: 1080, resolution: 2700 },
} as const;

export const SEEDS = [
  { table: "hours", rows: [{ "@label": "hours", name: t("Working hours"), time_zone: "Europe/London", version: 1 }] },
  { table: "hour_spans", rows: WORKDAYS.map((weekday) => ({ hours_id: ref("hours"), weekday, starts: "09:00", ends: "17:00" })) },
  { table: "teams", rows: [{ "@label": "team", name: t("Support"), hours_id: ref("hours") }] },
  { table: "inboxes", rows: [{ "@label": "inbox", name: t("Support"), team_id: ref("team"), priority: "normal", greeting: false, web_form: true }] },
  {
    table: "topics",
    rows: [
      { name: t("General question"), kind: "general", position: 1 },
      { name: t("Something isn't working"), kind: "general", asks_product: true, asks_serial: true, position: 2 },
      { name: t("Order or delivery"), kind: "general", asks_order: true, position: 3 },
      { name: t("Data protection request"), kind: "privacy", position: 4 },
    ],
  },
  {
    table: "sla_targets",
    rows: Object.entries(TARGETS).map(([priority, target]) => ({ priority, first_min: target.first, next_min: target.next, resolution_min: target.resolution })),
  },
  { table: "desk_settings", rows: [{ desk_name: t("Support") }] },
];
