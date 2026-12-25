/**
 * Every table of the desk, prefixed `helpdesk_` at install.
 *
 * THREE KINDS, AND WHO WRITES EACH.
 *
 *  - The TICKET and the tables KEPT with it (its thread, notes, history,
 *    clocks, Cc's, files, chat copy, held mail, and the customers and their
 *    addresses): Adminium's desk door alone writes them (`desk.ts`). No role
 *    holds a write grant on any of them, no rule or formula writes them, and
 *    a sample or seed row arrives by import. Their column names are the
 *    engine's own (`desk-shape.ts` in the vendored validator).
 *  - The desk's SETUP: agents, teams, inboxes, topics, tags, saved replies,
 *    routing rules, targets, hours and settings. Staff edit them under their
 *    role's grants; the door reads them.
 *  - The app's OWN tables beside the desk: products, the help centre, the
 *    ratings, the service status and each person's saved views.
 *
 * A column that names a person on the staff side (an assignee, an author, who
 * decided) is a PERSON COLUMN. The engine names the desk's own; the app names
 * the rest in the desk word's `workload` (`DESK_WORKLOAD` below). No figure
 * splits by one while the desk's per-person switch is off.
 */
import { at, bool, choice, created, date, fk, id, int, json, mine, named, once, opt, prose, staff, text, type Column, type Table } from "./columns.ts";
import { TICKET_PREFIX } from "../ticket-code.ts";

// ── the words a ticket is made of ─────────────────────────────────────────────

/** The six states. Their meaning is the engine's; only their labels are the app's. */
export const STATE_WORDS = { new: "New", open: "Open", waiting: "Waiting on customer", on_hold: "On hold", solved: "Solved", closed: "Closed" };
/** What a customer reads a ticket's state as: On hold reads as Open. */
export const CUSTOMER_STATE_WORDS = { new: "Received", open: "Open", waiting: "Waiting for you", solved: "Solved", closed: "Closed" };
export const PRIORITY_WORDS = { urgent: "Urgent", high: "High", normal: "Normal", low: "Low" };
/** Where a ticket came in. */
export const SOURCE_WORDS = { web: "Web form", email: "E-mail", chat: "Live chat", staff: "Staff" };
export const LANGUAGE_WORDS = {
  "en-US": "English",
  "de-DE": "German",
  "fr-FR": "French",
  "da-DK": "Danish",
  "cs-CZ": "Czech",
  "ar-EG": "Arabic",
  "zh-CN": "Chinese (Simplified)",
  "zh-TW": "Chinese (Traditional)",
};
const WEEKDAYS = { mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday", sun: "Sunday" };

/** The moves between the states, exactly as the desk makes them (the engine refuses any other list). */
export const MOVES = {
  new: ["open", "waiting", "on_hold", "solved", "closed"],
  open: ["waiting", "on_hold", "solved"],
  waiting: ["open", "on_hold", "solved"],
  on_hold: ["open", "waiting", "solved"],
  solved: ["open", "closed"],
  closed: [],
};

/** A file kept with a ticket or a note: any kind a customer or an agent attaches, download-only unless a checked picture. */
const TICKET_FILE = { file: { accept: ["png", "jpeg", "webp", "gif", "pdf", "office", "zip", "csv", "text", "json", "mp4"], maxBytes: 26_214_400 } };
const scanned = () => choice("scanned", "Scan", { not_scanned: "Not scanned", clean: "Clean", infected: "Infected", failed: "Scan failed" }, { default: "not_scanned" });

/** Every row a merge can move keeps the ticket it came from, so an undo can move it back. */
const mergedFrom = () => fk("merged_from", "tickets", "Merged from", opt);
/** A table hanging off a ticket: whoever reaches the ticket reaches it. */
const OFF_A_TICKET = [{ via: "ticket_id" }];
const ticketLink = () => fk("ticket_id", "tickets", "Ticket");

// ── the ticket ────────────────────────────────────────────────────────────────

/**
 * The desk word: each of the engine's desk tables, by this app's ref. The
 * first thirteen are the setup staff edit, and the ratings are the customers'
 * answers the public door writes; the rest are kept, written by the desk door
 * alone.
 */
export const DESK_TABLES = {
  agents: "agents",
  teams: "teams",
  teamMembers: "team_members",
  inboxes: "inboxes",
  topics: "topics",
  tags: "tags",
  macros: "macros",
  rules: "routing_rules",
  targets: "sla_targets",
  hours: "hours",
  spans: "hour_spans",
  closures: "closed_days",
  settings: "desk_settings",
  ratings: "ticket_ratings",
  messages: "ticket_messages",
  notes: "ticket_notes",
  events: "ticket_events",
  people: "ticket_people",
  files: "ticket_files",
  noteFiles: "ticket_note_files",
  chatLines: "ticket_chat_lines",
  ticketTags: "ticket_tags",
  clocks: "ticket_clocks",
  mergeMoves: "ticket_merge_moves",
  held: "held_mail",
  customers: "customers",
  emails: "customer_emails",
} as const;

/**
 * The app's own PERSON COLUMNS: who a row belongs to or names on the staff
 * side, outside the desk's fixed tables. The engine already names the
 * ticket's assignee and the authors of its messages, notes, events and
 * decided held mail. Boards, alerts, the assistant and every other generic
 * figure refuse to group, filter or count by any of them while
 * `desk_settings.per_person` is off.
 */
export const DESK_WORKLOAD = [
  { table: "macros", column: "owner_user_id" },
  { table: "macros", column: "set_assignee_id" },
  { table: "routing_rules", column: "then_assignee_id" },
  { table: "kb_articles", column: "author_user_id" },
  { table: "saved_views", column: "user_id" },
] as const;

/** The help centre the desk searches: its public articles, and the searches that found nothing. */
export const DESK_HELP = { articles: "kb_articles", misses: "kb_misses" } as const;

/** The desk word the ticket table carries. */
export const DESK = { version: 1, tables: DESK_TABLES, workload: DESK_WORKLOAD, help: DESK_HELP } as const;

const tickets: Table = {
  ref: "tickets",
  ...named("Ticket", "Tickets"),
  keyField: "code",
  states: { column: "state", initial: "new", moves: MOVES },
  desk: DESK,
  // An agent reaches the tickets of the teams they are on, and any ticket handed to them.
  belongs: [
    { column: "assignee_id", person: "user_id" },
    { through: { table: "team_members", link: "team_id", on: "team_id", user: "agent_id", person: "user_id" } },
  ],
  indexes: [["state", "priority_rank"], ["sla_miss_at"], ["sla_risk_at"], ["customer_id"], ["assignee_id"], ["team_id"]],
  columns: [
    id,
    // The running number behind the code: the desk makes both for each ticket it opens, past the largest held.
    int("code_seq", "Ticket number", { ...opt, rules: { sequence: { start: 1001 } } }),
    { ...once(text("code", 24, "Code", opt)), rules: { format: { from: "code_seq", prefix: TICKET_PREFIX, pad: 4 } } },
    // A customer often writes who they are into the subject, so the erase step clears it too.
    mine(text("subject", 200, "Subject")),
    // What a chat or a web form hands in: the first words, the name and the address typed. No customer entry selects them.
    mine(prose("body", "First message", opt)),
    mine(text("name", 120, "Name given", opt)),
    mine(text("email", 254, "Address given", opt)),
    fk("customer_id", "customers", "Customer", opt),
    fk("inbox_id", "inboxes", "Inbox", opt),
    fk("team_id", "teams", "Team", opt),
    fk("assignee_id", "agents", "Assignee", opt),
    fk("topic_id", "topics", "Topic", opt),
    fk("product_id", "products", "Product", opt),
    text("order_ref", 60, "Order reference", opt),
    text("serial", 60, "Serial number", opt),
    choice("state", "State", STATE_WORDS, { default: "new", tones: { new: "accent", open: "info", waiting: "warn", on_hold: "neutral", solved: "pos", closed: "neutral" } }),
    choice("customer_state", "State the customer sees", CUSTOMER_STATE_WORDS, { default: "new" }),
    bool("portal_open", "In the customer's requests", false),
    choice("priority", "Priority", PRIORITY_WORDS, { default: "normal", tones: { urgent: "danger", high: "warn", normal: "neutral", low: "neutral" } }),
    int("priority_rank", "Priority order", { default: 2 }),
    choice("source", "Came in by", SOURCE_WORDS, { default: "web" }),
    choice("language", "Language", LANGUAGE_WORDS, { default: "en-US" }),
    int("thread_version", "Thread version", { default: 0 }),
    fk("merged_into", "tickets", "Merged into", opt),
    fk("follow_up_of", "tickets", "Follow-up of", opt),
    // The clock's checkpoints: when the running target is at risk, missed and due, so the queue sorts in SQL.
    at("sla_risk_at", "At risk from", opt),
    at("sla_miss_at", "Missed from", opt),
    at("sla_due_at", "Due", opt),
    bool("sla_running", "Clock running", false),
    // A guest who never confirms their address: the desk closes the request at this moment, left out of Reports.
    at("unconfirmed_until", "Waiting to confirm until", opt),
    // The personal link: a hidden code with its own expiry, stopped by an address change, a merge or an erase.
    { ...text("link_code", 64, "Personal link", opt), unique: true, rules: { code: { length: 16, hiddenFromStaff: true } } },
    // Never empty, or the link would never end: a ticket made before its first mail has a link that has already ended.
    at("link_expires_at", "Personal link expires", { default: "now" }),
    bool("link_stopped", "Personal link stopped", false),
    // How far the address is proven; only the desk moves it. Not personal data, though its name suggests an address: an
    // erase would try to empty it, and a choice that is never empty takes no blank.
    choice("address_state", "Address check", { unverified: "Not confirmed", pending: "Waiting to confirm", confirmed: "Confirmed" }, { default: "unverified", rules: { personal: false }, tones: { unverified: "warn", pending: "info", confirmed: "pos" } }),
    // The reply token is a keyed hash over the ticket and this number: nothing usable is stored.
    int("epoch", "Reply token round", { default: 0 }),
    created("Opened"),
    // When it was last given to a person: the next person is the one who has waited longest.
    at("assigned_at", "Assigned", opt),
    at("solved_at", "Solved", opt),
    at("closed_at", "Closed", opt),
    // When a person marked it as spam: out of every queue and figure, listed under held mail, until it is let back in.
    at("spam_at", "Marked as spam", opt),
    at("updated_at", "Last activity", opt),
  ],
};

// ── kept with the ticket: only the desk door writes these ─────────────────────

const ticketMessages: Table = {
  ref: "ticket_messages",
  ...named("Message", "Messages"),
  belongs: OFF_A_TICKET,
  indexes: [["ticket_id", "created_at"], ["message_id_key"]],
  columns: [
    id,
    ticketLink(),
    choice("side", "Side", { customer: "Customer", agent: "Agent", system: "Automatic" }),
    fk("author_id", "agents", "Agent", opt),
    fk("customer_id", "customers", "Customer", opt),
    mine(prose("body", "Message")),
    // The untrimmed plain text: "Full original" outlives the raw mail's short window.
    mine(prose("full_text", "Full original", opt)),
    choice("source", "Came in by", { email: "E-mail", web: "Web form", portal: "Customer's requests", chat: "Live chat", staff: "Staff" }),
    text("message_id", 998, "Message-ID", opt),
    text("message_id_key", 64, "Message-ID key", opt),
    once(text("inbound_event", 64, "Inbound event", opt)),
    once(text("dedupe_key", 64, "Posted once by", opt)),
    once(text("retry_key", 64, "Retry key", opt)),
    choice("delivery", "Delivery", { queued: "Queued", sent: "Sent", accepted: "Accepted", failed: "Not sent", bounced: "Bounced", suppressed: "Not sent (stopped)" }, { ...opt, tones: { failed: "danger", bounced: "danger", suppressed: "warn" } }),
    // An agent's reply: the state the ticket takes once its mail is accepted (never before), as the composer chose it.
    choice("then_state", "Then set the state to", { open: STATE_WORDS.open, waiting: STATE_WORDS.waiting, on_hold: STATE_WORDS.on_hold, solved: STATE_WORDS.solved }, opt),
    choice("sender_trust", "Sender check", { pass: "Passed", unknown: "Unknown", fail: "Failed" }, opt),
    // Who a mail's words are from, kept from the mail itself: empty for words typed here or on the customer side.
    mine(text("address", 254, "From", opt)),
    text("address_key", 64, "Address key", opt),
    at("received_at", "Received", opt),
    created("Written"),
    mergedFrom(),
  ],
};

const ticketNotes: Table = {
  ref: "ticket_notes",
  ...named("Internal note", "Internal notes"),
  belongs: OFF_A_TICKET,
  indexes: [["ticket_id", "created_at"]],
  columns: [
    id,
    ticketLink(),
    fk("author_id", "agents", "Agent", opt),
    mine(prose("body", "Note")),
    // A held mail let in as a note keeps its sender; empty for a note a person wrote.
    mine(text("address", 254, "From", opt)),
    text("address_key", 64, "Address key", opt),
    created("Written"),
    mergedFrom(),
  ],
};

const ticketEvents: Table = {
  ref: "ticket_events",
  ...named("Ticket event", "Ticket history"),
  belongs: OFF_A_TICKET,
  indexes: [["ticket_id", "at"]],
  columns: [
    id,
    ticketLink(),
    choice("kind", "What happened", {
      created: "Created",
      state: "State changed",
      assigned: "Assigned",
      team: "Team changed",
      priority: "Priority changed",
      tagged: "Tags changed",
      cc: "Cc changed",
      merged: "Merged",
      unmerged: "Merge undone",
      split: "Split",
      follow_up: "Follow-up opened",
      held: "Mail held",
      released: "Mail released",
      bounced: "Reply not delivered",
      confirmed: "Address confirmed",
      clock: "Target clock",
      link: "Personal link",
      erased: "Erased",
      chat: "Chat linked",
      transcript: "Chat copied",
      rating: "Rating asked",
    }),
    staff("by_user_id", "By"),
    choice("from_state", "From", STATE_WORDS, opt),
    choice("to_state", "To", STATE_WORDS, opt),
    json("data", "Details", opt),
    at("at", "When"),
  ],
};

const ticketPeople: Table = {
  ref: "ticket_people",
  ...named("Cc", "Cc's"),
  belongs: OFF_A_TICKET,
  unique: [["ticket_id", "address_key"]],
  columns: [id, ticketLink(), mine(text("address", 254, "Address")), text("address_key", 64, "Address key", opt), mine(text("name", 120, "Name", opt)), choice("state", "Cc", { kept: "On the mail", pending: "Waiting for an agent" }, { default: "kept" }), at("added_at", "Added"), mergedFrom()],
};

const fileColumns = (): Column[] => [
  { ...text("file_id", 64, "File"), rules: TICKET_FILE },
  mine(text("name", 255, "File name")),
  text("type", 120, "Type"),
  int("size", "Size in bytes"),
  scanned(),
  created("Added"),
  mergedFrom(),
];

const ticketFiles: Table = {
  ref: "ticket_files",
  ...named("Attachment", "Attachments"),
  belongs: OFF_A_TICKET,
  columns: [id, ticketLink(), fk("message_id", "ticket_messages", "Message", opt), ...fileColumns()],
};

const ticketNoteFiles: Table = {
  ref: "ticket_note_files",
  ...named("Note attachment", "Note attachments"),
  belongs: OFF_A_TICKET,
  columns: [id, ticketLink(), fk("note_id", "ticket_notes", "Note", opt), ...fileColumns()],
};

const ticketChatLines: Table = {
  ref: "ticket_chat_lines",
  ...named("Chat line", "Chat lines"),
  belongs: OFF_A_TICKET,
  unique: [["ticket_id", "chat_message_id"]],
  columns: [
    id,
    ticketLink(),
    text("chat_message_id", 64, "Chat message"),
    choice("side", "Side", { visitor: "Visitor", agent: "Agent", system: "Automatic" }),
    mine(prose("body", "Line")),
    // The address the visitor typed, on each line of their chat: an erase or a download follows it, whichever ticket the chat joined.
    mine(text("address", 254, "From", opt)),
    at("at", "When"),
    mergedFrom(),
  ],
};

const ticketTags: Table = {
  ref: "ticket_tags",
  ...named("Ticket tag", "Ticket tags"),
  belongs: OFF_A_TICKET,
  unique: [["ticket_id", "tag_id"]],
  columns: [id, ticketLink(), fk("tag_id", "tags", "Tag"), mergedFrom()],
};

const ticketClocks: Table = {
  ref: "ticket_clocks",
  ...named("Target clock round", "Target clock rounds"),
  belongs: OFF_A_TICKET,
  unique: [["ticket_id", "name", "round"]],
  indexes: [["team_id", "stopped_at"]],
  columns: [
    id,
    ticketLink(),
    fk("team_id", "teams", "Team", opt),
    fk("topic_id", "topics", "Topic", opt),
    choice("name", "Clock", { first: "First reply", next: "Next reply", resolution: "Resolution" }),
    int("round", "Round"),
    choice("basis", "Counted in", { business: "Working minutes", calendar: "Calendar minutes" }),
    int("target_min", "Target, minutes"),
    int("used_min", "Used, minutes", { default: 0 }),
    at("started_at", "Started"),
    at("running_since", "Running since", opt),
    at("miss_at", "Went past its target", opt),
    at("stopped_at", "Stopped", opt),
    choice("outcome", "Outcome", { running: "Running", met: "Met", missed: "Missed", void: "Void" }, { default: "running" }),
    // The desk's calendar a round was last counted on: empty until hours or closed days change under it.
    int("calendar_version", "Calendar version", opt),
  ],
};

const ticketMergeMoves: Table = {
  ref: "ticket_merge_moves",
  ...named("Merge move", "Merge moves"),
  indexes: [["merge_id"]],
  columns: [
    id,
    text("merge_id", 64, "Merge"),
    // The engine's own list, exactly: `held` a held mail, `clocks` a round the merge stopped, `chat` a chat linked to the ticket.
    choice("table_key", "Table", { messages: "Messages", notes: "Notes", files: "Attachments", noteFiles: "Note attachments", chatLines: "Chat lines", ticketTags: "Tags", held: "Held mail", clocks: "Clock rounds", chat: "Linked chat" }),
    text("row_id", 64, "Row"),
    fk("from_ticket", "tickets", "From ticket"),
    at("at", "When"),
  ],
};

const heldMail: Table = {
  ref: "held_mail",
  ...named("Held mail", "Held mail"),
  indexes: [["state", "received_at"], ["inbox_id"]],
  columns: [
    id,
    fk("inbox_id", "inboxes", "Inbox", opt),
    fk("ticket_id", "tickets", "Ticket", opt),
    once(text("inbound_event", 64, "Inbound event", opt)),
    // The desk's own words for why a mail waits (`DESK_HOLD_REASONS`).
    choice("reason", "Why it waits", {
      "sender-check": "Sender check failed",
      "not-verified": "Sender not proved",
      "different-sender": "Another address",
      "from-cc": "From a Cc on this ticket",
      unconfirmed: "Address not confirmed",
      "closed-unverified": "Reply to a closed ticket",
      "same-id-different-text": "Same Message-ID, other text",
      "too-large": "Too large to read",
      spam: "Marked as spam",
    }),
    mine(text("address", 254, "From")),
    text("address_key", 64, "Address key", opt),
    mine(text("subject", 998, "Subject", opt)),
    mine(prose("body", "Message", opt)),
    choice("sender_trust", "Sender check", { pass: "Passed", unknown: "Unknown", fail: "Failed" }, opt),
    at("received_at", "Received"),
    choice("state", "State", { held: "Waiting", released: "Released", blocked: "Blocked", allowed: "Always allowed" }, { default: "held", tones: { held: "warn", released: "pos", blocked: "danger", allowed: "pos" } }),
    staff("decided_by", "Decided by"),
    at("decided_at", "Decided", opt),
  ],
};

const customers: Table = {
  ref: "customers",
  ...named("Customer", "Customers"),
  keyField: "name",
  columns: [
    id,
    { ...mine(text("name", 120, "Name")), semantic: "name" },
    // The one address that signs in. A typed address grants nothing until it is confirmed.
    { ...mine(text("email", 254, "Sign-in address", opt)), semantic: "email", unique: true },
    // A language tag: the server's languages are open, so it is no fixed list.
    text("language", 35, "Language", { default: "en-US" }),
    // A number staff may call them on, as they gave it. Never a sign-in, never texted by the desk.
    mine(text("phone", 40, "Phone", { nullable: true, rules: { validation: { format: "phone" } } })),
    created("Since"),
    // Set when the customer's data is erased: the row stays, so a ticket's history still reads, with nothing of them in it.
    at("erased_at", "Erased", opt),
  ],
};

const customerEmails: Table = {
  ref: "customer_emails",
  ...named("Customer address", "Customer addresses"),
  columns: [
    id,
    fk("customer_id", "customers", "Customer"),
    mine(text("address", 254, "Address")),
    // A keyed hash of the address, made by the server with the install's own key: the desk door fills it.
    once(text("address_key", 64, "Address key", opt)),
    choice("state", "State", { unverified: "Not confirmed", confirmed: "Confirmed" }, { default: "unverified", tones: { unverified: "warn", confirmed: "pos" } }),
    at("confirmed_at", "Confirmed", opt),
  ],
};

// ── the desk's setup: staff edit these, the door reads them ───────────────────

const agents: Table = {
  ref: "agents",
  ...named("Agent", "Agents"),
  keyField: "name",
  columns: [
    id,
    // The staff account an admin makes an agent of. Who signs in. Their sign-in address never reaches a customer: mail goes out under the desk's own name.
    { ...staff("user_id", "Staff account"), unique: true },
    { ...text("name", 120, "Name shown to customers"), semantic: "name" },
    prose("signature", "Signature", opt),
    bool("active", "On the desk", true),
    created("Added"),
  ],
};

const teams: Table = {
  ref: "teams",
  ...named("Team", "Teams"),
  keyField: "name",
  columns: [id, once(text("name", 80, "Name")), fk("hours_id", "hours", "Working hours", opt), bool("active", "Active", true)],
};

const teamMembers: Table = {
  ref: "team_members",
  ...named("Team member", "Team members"),
  unique: [["team_id", "agent_id"]],
  columns: [id, fk("team_id", "teams", "Team"), fk("agent_id", "agents", "Agent"), bool("lead", "Leads the team", false)],
};

const inboxes: Table = {
  ref: "inboxes",
  ...named("Inbox", "Inboxes"),
  keyField: "name",
  columns: [
    id,
    once(text("name", 80, "Name")),
    text("address", 254, "Support address", { ...opt, rules: { validation: { format: "email" } } }),
    fk("team_id", "teams", "Team", opt),
    choice("priority", "Default priority", PRIORITY_WORDS, { default: "normal" }),
    // Off until the owner turns it on: a first install never answers a stranger by itself.
    bool("greeting", "Send an acknowledgement", false),
    // The inbox a web-form request lands in.
    bool("web_form", "Takes the web form's requests", false),
    bool("active", "Active", true),
  ],
};

const topics: Table = {
  ref: "topics",
  ...named("Topic", "Topics"),
  keyField: "name",
  columns: [
    id,
    once(text("name", 80, "Name")),
    // A data-protection request's clock runs on the calendar: a month, which waiting doesn't pause.
    choice("kind", "Kind", { general: "General", privacy: "Data protection" }, { default: "general" }),
    bool("asks_product", "Asks which product", false),
    bool("asks_order", "Asks for the order reference", false),
    bool("asks_serial", "Asks for the serial number", false),
    fk("team_id", "teams", "Team", opt),
    bool("public", "Customers can pick it", true),
    int("position", "Order", { default: 0 }),
    bool("active", "Active", true),
  ],
};

const tags: Table = {
  ref: "tags",
  ...named("Tag", "Tags"),
  keyField: "name",
  columns: [id, once(text("name", 40, "Name")), bool("active", "Active", true)],
};

const macros: Table = {
  ref: "macros",
  ...named("Saved reply", "Saved replies"),
  keyField: "name",
  belongs: [{ column: "owner_user_id", set: "self" }],
  columns: [
    id,
    text("name", 80, "Name"),
    // Placeholders such as {customer.first_name} are filled by the server when the reply is sent.
    prose("body", "Reply"),
    choice("scope", "Who can use it", { shared: "Everyone", personal: "Only me" }, { default: "shared" }),
    staff("owner_user_id", "Owner"),
    choice("set_state", "Then set the state to", STATE_WORDS, opt),
    choice("set_priority", "Then set the priority to", PRIORITY_WORDS, opt),
    fk("set_assignee_id", "agents", "Then assign to", opt),
    fk("set_team_id", "teams", "Then pass to the team", opt),
    fk("add_tag_id", "tags", "Then add the tag", opt),
    bool("active", "Active", true),
  ],
};

const routingRules: Table = {
  ref: "routing_rules",
  ...named("Routing rule", "Routing rules"),
  keyField: "name",
  columns: [
    id,
    text("name", 80, "Name"),
    int("position", "Order", { default: 0 }),
    bool("active", "Active", true),
    // WHEN: the inbox, topic, words in the subject or the sender's domain. THEN: a team, an assignee, a priority, a tag.
    json("when_match", "When", opt),
    fk("then_team_id", "teams", "Then send to the team", opt),
    fk("then_assignee_id", "agents", "Then assign to", opt),
    // Instead of one person: the next person of the ticket's team, in turn.
    bool("then_spread", "Then give it to the next person of the team", false),
    choice("then_priority", "Then set the priority to", PRIORITY_WORDS, opt),
    fk("then_tag_id", "tags", "Then add the tag", opt),
  ],
};

const slaTargets: Table = {
  ref: "sla_targets",
  ...named("Reply target", "Reply targets"),
  keyField: "priority",
  columns: [
    id,
    once(choice("priority", "Priority", PRIORITY_WORDS)),
    int("first_min", "First reply, working minutes", { rules: { validation: { min: 1 } } }),
    int("next_min", "Next reply, working minutes", { rules: { validation: { min: 1 } } }),
    int("resolution_min", "Resolution, working minutes", { rules: { validation: { min: 1 } } }),
  ],
};

const hours: Table = {
  ref: "hours",
  ...named("Working hours", "Working hours"),
  keyField: "name",
  columns: [id, once(text("name", 80, "Name")), text("time_zone", 64, "Time zone", { default: "Europe/London" }), int("version", "Version", { default: 1 })],
};

const hourSpans: Table = {
  ref: "hour_spans",
  ...named("Working span", "Working spans"),
  columns: [
    id,
    fk("hours_id", "hours", "Working hours"),
    choice("weekday", "Day", WEEKDAYS),
    // The calendar's own time, HH:MM. An end not after the start runs past midnight.
    text("starts", 5, "From", { rules: { validation: { minLength: 5, maxLength: 5 } } }),
    text("ends", 5, "Until", { rules: { validation: { minLength: 5, maxLength: 5 } } }),
  ],
};

const closedDays: Table = {
  ref: "closed_days",
  ...named("Closed day", "Closed days"),
  unique: [["hours_id", "day"]],
  columns: [
    id,
    fk("hours_id", "hours", "Working hours"),
    date("day", "Day"),
    text("name", 120, "Name"),
    // A public holiday is COPIED here from Holiday calendars, never read live, so a clock counted on it never moves.
    choice("source", "From", { typed: "Typed by the desk", "holiday-calendars": "Holiday calendars" }, { default: "typed" }),
    { ...int("holiday_id", "Public holiday", opt), rules: { addOnLink: { addOn: "holiday-calendars", table: "holidays" } } },
  ],
};

const deskSettings: Table = {
  ref: "desk_settings",
  ...named("Desk settings", "Desk settings"),
  columns: [
    id,
    text("desk_name", 80, "The desk's name", { default: "Support" }),
    // The business automatic mail names, until the owner names one in Studio › Legal texts.
    text("business_name", 120, "Business name", opt),
    text("business_email", 254, "Business e-mail", { ...opt, rules: { validation: { format: "email" } } }),
    // The switch that lets the desk's own figures show one person's workload. Off: every figure is the team's.
    bool("per_person", "Show each person's workload", false),
    // The desk's own name for a state, for staff: { "on_hold": "Parked" }. A state with none keeps its own; customers see their own words.
    json("state_names", "State names", opt),
    int("close_after_days", "Close a solved request after, days", { default: 7, rules: { validation: { min: 1, max: 30 } } }),
    int("reopen_days", "A reply reopens it within, days", { default: 7, rules: { validation: { min: 1, max: 30 } } }),
    int("unconfirmed_days", "Close a request nobody confirms after, days", { default: 14, rules: { validation: { min: 1, max: 30 } } }),
    int("at_risk_share", "At risk in the last, percent", { default: 25, rules: { validation: { min: 5, max: 50 } } }),
    bool("ratings_on", "Ask \"Did we help?\"", false),
    text("rating_form", 80, "Rating form", opt),
    bool("status_on", "Show the service status page", false),
    bool("kb_on", "Show the help centre", true),
    bool("web_form_on", "Take requests from the web form", true),
    // ── how the help centre looks (tokens only: no look reaches the desk) ──
    // The business's logo beside its name in the help centre's header.
    text("logo", 500, "Logo", { ...opt, semantic: "image" }),
    // The owner's accent, held to AA on every ground by the page: a colour that would not read is moved until it does.
    text("accent", 7, "Accent colour", opt),
    text("accent_dark", 7, "Accent colour, dark theme", opt),
    // The built-in look the help centre wears; empty is Front Desk.
    choice("look", "Look", { hearth: "Front Desk", editorial: "Editorial", lantern: "Lantern" }, opt),
    // Corners and faces, from the look's own list; empty keeps the look's.
    choice("shape", "Corners", { square: "Square", soft: "Soft", round: "Round" }, opt),
    text("heading_face", 60, "Heading face", opt),
    text("text_face", 60, "Text face", opt),
    // The owner's one line above the header: empty draws nothing. Its link goes to a help centre page or a checked https: or mailto: address.
    text("announcement", 200, "Announcement", opt),
    text("announcement_link", 500, "Announcement link", opt),
    text("announcement_link_label", 60, "Announcement link words", opt),
    // The same line in the other languages the help centre shows: { "de-DE": { text, link, linkLabel } }. A language with none shows the line above.
    json("announcements", "Announcement in other languages", opt),
    // The accessibility statement, the app's own page: small Markdown, hidden and not linked while empty.
    prose("accessibility", "Accessibility statement", opt),
    at("accessibility_at", "Accessibility statement updated", opt),
  ],
};

// ── the app's own tables beside the desk ──────────────────────────────────────

const products: Table = {
  ref: "products",
  ...named("Product", "Products"),
  keyField: "name",
  columns: [id, once(text("name", 80, "Name")), text("model", 40, "Model", opt), text("icon", 40, "Icon", opt), bool("active", "Active", true), int("position", "Order", { default: 0 })],
};

const kbCategories: Table = {
  ref: "kb_categories",
  ...named("Help centre category", "Help centre categories"),
  keyField: "name",
  columns: [
    id,
    once(text("name", 80, "Name")),
    once(text("slug", 80, "Address")),
    text("blurb", 200, "Line under the name", opt),
    text("icon", 40, "Icon", opt),
    int("position", "Order", { default: 0 }),
    bool("active", "Shown", true),
  ],
};

const kbArticles: Table = {
  ref: "kb_articles",
  ...named("Article", "Articles"),
  keyField: "title",
  indexes: [["category_id", "visibility"]],
  columns: [
    id,
    fk("category_id", "kb_categories", "Category"),
    text("title", 160, "Title"),
    once(text("slug", 120, "Address")),
    text("summary", 300, "Summary", opt),
    // Markdown with raw HTML off: one renderer, safe links and same-origin pictures only.
    prose("body", "Article"),
    choice("visibility", "Who can read it", { draft: "Draft", public: "Everyone", internal: "Staff only" }, { default: "draft", tones: { draft: "neutral", public: "pos", internal: "info" } }),
    choice("language", "Language", LANGUAGE_WORDS, { default: "en-US" }),
    int("position", "Order", { default: 0 }),
    staff("author_user_id", "Written by"),
    at("published_at", "Published", opt),
    at("updated_at", "Updated", opt),
  ],
};

const kbArticleFiles: Table = {
  ref: "kb_article_files",
  ...named("Article file", "Article files"),
  columns: [
    id,
    fk("article_id", "kb_articles", "Article"),
    { ...text("file", 64, "File"), rules: { file: { accept: ["pdf", "png", "jpeg", "webp", "zip", "text"], maxBytes: 26_214_400 } } },
    text("name", 255, "File name"),
    text("type", 120, "Type"),
    int("size", "Size in bytes"),
    int("position", "Order", { default: 0 }),
  ],
};

/** One answer to "Was this helpful?", once per visitor and article. Never linked to a signed-in customer. */
const kbVotes: Table = {
  ref: "kb_votes",
  ...named("Article vote", "Article votes"),
  unique: [["article_id", "visitor_key"]],
  columns: [id, fk("article_id", "kb_articles", "Article"), text("visitor_key", 64, "Visitor"), bool("helpful", "Helpful", true), created("Answered")],
};

/** A search that found nothing, counted per words and language. A query holding an address or a long number is never stored. */
const kbMisses: Table = {
  ref: "kb_misses",
  ...named("Search with no answer", "Searches with no answer"),
  unique: [["query", "language"]],
  columns: [id, text("query", 120, "Searched for"), choice("language", "Language", LANGUAGE_WORDS, { default: "en-US" }), int("count", "Times", { default: 1 }), at("last_at", "Last searched")],
};

/** "Did we help?": one answer per ticket, fed by the Forms add-on, kept after the form's own sweep. */
const ticketRatings: Table = {
  ref: "ticket_ratings",
  ...named("Rating", "Ratings"),
  belongs: OFF_A_TICKET,
  columns: [
    id,
    once(ticketLink()),
    choice("score", "Answer", { good: "Yes, it helped", bad: "No, it didn't" }, { tones: { good: "pos", bad: "danger" } }),
    mine(prose("comment", "Comment", opt)),
    fk("team_id", "teams", "Team", opt),
    // Stamped by the database when the customer's answer is written: a browser never says when.
    at("answered_at", "Answered", { default: "now" }),
  ],
};

const statusComponents: Table = {
  ref: "status_components",
  ...named("Service", "Services"),
  keyField: "name",
  columns: [
    id,
    once(text("name", 80, "Name")),
    text("blurb", 200, "Line under the name", opt),
    choice("state", "State", { working: "Working", degraded: "Slower than usual", outage: "Not working", maintenance: "Maintenance" }, { default: "working", tones: { working: "pos", degraded: "warn", outage: "danger", maintenance: "info" } }),
    int("position", "Order", { default: 0 }),
    bool("shown", "Shown", true),
  ],
};

const incidents: Table = {
  ref: "incidents",
  ...named("Incident", "Incidents"),
  keyField: "title",
  columns: [
    id,
    text("title", 160, "Title"),
    choice("state", "State", { draft: "Draft", investigating: "Investigating", identified: "Found the cause", monitoring: "Watching", resolved: "Resolved" }, { default: "draft" }),
    choice("impact", "Impact", { degraded: "Slower than usual", outage: "Not working", maintenance: "Maintenance" }, { default: "degraded" }),
    fk("component_id", "status_components", "Service", opt),
    at("started_at", "Started"),
    at("resolved_at", "Resolved", opt),
    bool("published", "Published", false),
  ],
};

const incidentUpdates: Table = {
  ref: "incident_updates",
  ...named("Incident update", "Incident updates"),
  columns: [id, fk("incident_id", "incidents", "Incident"), prose("body", "Update"), at("posted_at", "Posted"), bool("published", "Published", false)],
};

/** A person's own saved queue views: their filters, kept for them alone. */
const savedViews: Table = {
  ref: "saved_views",
  ...named("Saved view", "Saved views"),
  // Set to whoever saves it, and read only by them.
  belongs: [{ column: "user_id", set: "self" }],
  columns: [id, staff("user_id", "Whose"), text("name", 60, "Name"), json("filters", "Filters"), int("position", "Order", { default: 0 })],
};

export const TABLES: Table[] = [
  // setup first, so a seed's link always points at a table made before it
  hours,
  hourSpans,
  closedDays,
  teams,
  agents,
  teamMembers,
  inboxes,
  topics,
  products,
  tags,
  macros,
  routingRules,
  slaTargets,
  deskSettings,
  customers,
  customerEmails,
  tickets,
  ticketMessages,
  ticketNotes,
  ticketEvents,
  ticketPeople,
  ticketFiles,
  ticketNoteFiles,
  ticketChatLines,
  ticketTags,
  ticketClocks,
  ticketMergeMoves,
  heldMail,
  ticketRatings,
  kbCategories,
  kbArticles,
  kbArticleFiles,
  kbVotes,
  kbMisses,
  statusComponents,
  incidents,
  incidentUpdates,
  savedViews,
];

/** The ticket tables a team's reach is declared on: one test per table reads them as an agent of the other team. */
export const TEAM_REACH_TABLES = ["tickets", "ticket_messages", "ticket_notes", "ticket_events", "ticket_people", "ticket_files", "ticket_note_files", "ticket_chat_lines", "ticket_tags", "ticket_clocks", "ticket_ratings"] as const;
