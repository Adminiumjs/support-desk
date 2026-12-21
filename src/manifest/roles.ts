/**
 * Who may do what, enforced by Adminium on every read and write.
 *
 *   agent             their teams' tickets and any handed to them: reply,
 *                     note, take (through the desk door), their own saved
 *                     replies, the customers and the help centre, read;
 *                     with Live chat, its page: answer, take and hand a chat,
 *                     and make one a ticket (the desk door decides that).
 *   lead              also: hand tickets to anyone, merge, release held mail,
 *                     the shared saved replies, their teams' reports.
 *   knowledge         the help centre's articles and categories, nothing else.
 *   admin             also: inboxes, routing, targets, hours, the service
 *                     status and the desk's settings; every ticket.
 *   intake            for another service's API key (adminium.app's help
 *                     form): the desk's trusted door (`desk:@:intake`) and
 *                     nothing else, or Adminium refuses the key as too wide.
 *
 * The first four open screens only. Grants add up across a person's roles, so every
 * read of a ticket table carries its own row limit: one plain read would lift
 * the others. Nobody holds a write on the ticket or a table kept with it: a
 * ticket changes only through the desk door, and what only some staff may do
 * there is a desk right (`desk:@:<right>`), never a table grant.
 *
 * Export and erase are Adminium's own privacy right (`privacy:@:people`),
 * which the desk admin carries: Adminium lets a screens-only role hold it when
 * the app has a desk, and narrows it to this app's tables. The desk's Export
 * and Erase show to whoever the desk's own answer says holds it.
 */
import { titles } from "./labels.ts";
import { TABLES, TEAM_REACH_TABLES } from "./tables.ts";

const grant = (table: string, ...actions: string[]) => actions.map((action) => `table:@${table}:${action}`);
const pii = (table: string) => `table:@${table}:read_pii`;
const desk = (...rights: string[]) => rights.map((right) => `desk:@:${right}`);
const hasPersonal = (ref: string) => TABLES.find((t) => t.ref === ref)!.columns.some((c) => c.rules?.["personal"] === true);
/** Read a table, and its personal columns where it has any. */
const reads = (...tables: string[]) => tables.flatMap((table) => [...grant(table, "read"), ...(hasPersonal(table) ? [pii(table)] : [])]);
const edits = (...tables: string[]) => tables.flatMap((table) => [...reads(table), ...grant(table, "create", "update", "delete")]);

/** The desk's setup, read by everyone on it: the queue's filters, the clocks' calendars, the composer's lists. */
const SETUP = ["agents", "teams", "team_members", "inboxes", "topics", "products", "tags", "sla_targets", "hours", "hour_spans", "closed_days", "desk_settings"];
/** The setup only a desk admin changes. */
const ADMIN_SETUP = ["agents", "teams", "team_members", "inboxes", "topics", "products", "tags", "routing_rules", "sla_targets", "hours", "hour_spans", "closed_days", "desk_settings"];
/** The help centre. */
const KB = ["kb_categories", "kb_articles", "kb_article_files"];
const STATUS = ["status_components", "incidents", "incident_updates"];
/** The ticket tables beside the team-reached ones: the customer record and the history a merge leaves. */
const CUSTOMER = ["customers", "customer_emails"];

const OWN = { reach: "own" } as const;
/** A ticket table, read only where the person reaches the ticket: their team's, or one handed to them. */
const teamRead = Object.fromEntries(TEAM_REACH_TABLES.map((table) => [table, { rows: { read: OWN } }]));
/** A person's own rows of a table, to read and change. */
const ownRows = { rows: { read: OWN, update: OWN, delete: OWN } };

/** Every page of the app's section the role opens. */
const pageGrants = (...pages: string[]) => pages.map((page) => `page:@${page}:view`);

const role = (key: string, name: string, permissions: string[], more: Record<string, unknown> = {}) => ({ key, name, names: titles(name), screensOnly: true, permissions: ["app:@:staff", ...permissions], ...more });

/**
 * Live chat's page and the hold on its tables an agent answers chats with. A chat becomes a ticket through the desk
 * door, which checks the person is an active agent: the role holds no write on the ticket for it.
 */
const CHAT_PAGE = ["page:@live-chat:view"];
const CHAT_TABLES = [
  { addOn: "live-chat", table: "conversations", actions: ["read", "update"] },
  { addOn: "live-chat", table: "messages", actions: ["read"] },
  { addOn: "live-chat", table: "answers", actions: ["read"] },
  { addOn: "live-chat", table: "settings", actions: ["read"] },
];

const AGENT_GRANTS = [
  ...reads(...TEAM_REACH_TABLES, ...CUSTOMER, ...SETUP, ...KB, ...STATUS),
  ...CHAT_PAGE,
  // Saved replies: the shared ones read, their own written (the desk's "macros" right writes the shared ones).
  ...grant("macros", "read", "create", "update", "delete"),
  ...grant("saved_views", "read", "create", "update", "delete"),
];

/** A person's own saved replies and the shared ones: never another person's personal one. */
const SHARED_OR_OWN = [{ reach: "own" }, { reach: "all", while: { column: "scope", in: ["shared"] } }];
const REPLY_FIELDS = ["name", "body", "set_state", "set_priority", "set_assignee_id", "set_team_id", "add_tag_id", "active"];

const agentLimits = {
  ...teamRead,
  macros: { rows: { read: SHARED_OR_OWN, update: OWN, delete: OWN }, creatable: ["scope", "owner_user_id", ...REPLY_FIELDS], creatableValues: { scope: ["personal"] }, writable: REPLY_FIELDS },
  saved_views: ownRows,
};

/** A lead also writes the shared ones (the server asks the desk's macros right for each such write). */
const leadLimits = {
  ...agentLimits,
  macros: { rows: { read: SHARED_OR_OWN, update: SHARED_OR_OWN, delete: SHARED_OR_OWN }, creatable: ["scope", "owner_user_id", ...REPLY_FIELDS], writable: ["scope", "owner_user_id", ...REPLY_FIELDS] },
};

export const ROLES = [
  role("agent", "Agent", AGENT_GRANTS, { limits: agentLimits, tables: CHAT_TABLES }),
  role("lead", "Team lead", [...AGENT_GRANTS, ...desk("assign", "merge", "release", "macros", "reports"), ...reads("held_mail", "ticket_merge_moves")], {
    limits: leadLimits,
    tables: CHAT_TABLES,
  }),
  role("knowledge", "Knowledge editor", [...edits(...KB), ...reads("products"), ...grant("kb_misses", "read")]),
  role(
    "admin",
    "Desk admin",
    [
      ...reads(...TEAM_REACH_TABLES, ...CUSTOMER, "held_mail", "ticket_merge_moves", "kb_votes", "kb_misses"),
      ...edits(...ADMIN_SETUP, ...KB, ...STATUS),
      ...grant("macros", "read", "create", "update", "delete"),
      ...grant("saved_views", "read", "create", "update", "delete"),
      ...desk("assign", "merge", "release", "macros", "reports", "settings"),
      "privacy:@:people",
      ...pageGrants("hd-overview", "hd-products", "hd-settings"),
    ],
    {
      limits: { saved_views: ownRows },
      // Copying a country's public holidays into the desk's closed days reads them from Holiday calendars.
      tables: [{ addOn: "holiday-calendars", table: "holidays", actions: ["read"] }],
    },
  ),
  // A key's role, never a person's: it opens desk requests through the trusted door, and holds nothing else.
  { key: "intake", name: "Service intake", names: titles("Service intake"), permissions: desk("intake") },
];
