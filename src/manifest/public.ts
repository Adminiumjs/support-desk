/**
 * What the customer side may READ, through the browser keys Adminium makes at
 * install. One write only, an article's "Was this helpful?" (one answer per
 * browser). A request, a reply, "This is solved" and a rating go through the
 * desk door's customer verbs, which check what a page may never be trusted
 * with (who the customer is, the state, the clock).
 *
 * Two keys reach a customer's own requests:
 *
 *   customer   signs in with an emailed link to `customers.email`, the one
 *              sign-in address, and then reads only their own requests: the
 *              ones whose `portal_open` the desk has set, which a pending guest
 *              and a chat-made ticket never have.
 *   ticket     the personal link in a ticket's mail: a hidden code with its
 *              own expiry, stopped by an address change, a merge or an erase.
 *              It opens that one request and nothing else.
 *
 * Neither ever selects `state` (a customer reads `customer_state`, where On
 * hold is Open), the first words, name or address a chat or form handed in
 * (`body`, `name`, `email`), an internal note, a note's file, a chat copy,
 * the history, the clocks, a Cc or held mail. Those tables have no entry at
 * all, so no filter mistake can show one.
 *
 * The help centre, the products and the topics are read by anyone. A look at
 * an article is counted, so "Popular" can come from real views; a signed-in
 * customer counts like any visitor and the view is never linked to them.
 */

const setting = (column: string) => ({ table: "desk_settings", column });

/** What a customer reads of a request. */
const REQUEST = ["id", "code", "subject", "customer_state", "topic_id", "product_id", "language", "follow_up_of", "created_at", "solved_at", "closed_at", "updated_at"];
/** What a customer reads of a message: the words, which side wrote it, and when. */
const MESSAGE = ["id", "ticket_id", "side", "author_id", "body", "created_at"];
const FILE = ["id", "ticket_id", "message_id", "file_id", "name", "type", "size", "scanned", "created_at"];
/** The public thread only: an automatic mail's copy and a message not sent stay off the customer's page. */
const THREAD = [{ column: "side", op: "in", value: ["customer", "agent"] }];

/** The customer's side of one ticket: read with it, by a customer who proved their mailbox. */
const THREAD_ENTRIES = [
  { table: "ticket_messages", methods: ["GET"], select: MESSAGE, filters: THREAD, visibleWith: { table: "tickets", via: "ticket_id" }, level: "verified" },
  { table: "ticket_files", methods: ["GET"], select: FILE, files: ["file_id"], visibleWith: { table: "tickets", via: "ticket_id" }, level: "verified" },
];

/**
 * "Did we help?": one answer per request (the table's unique ticket refuses a
 * second), on a request the reader holds, while the desk asks. The answer is
 * read back so the page knows it was given; nothing else of it is shown.
 */
const RATING_ENTRY = {
  table: "ticket_ratings",
  methods: ["GET", "POST"],
  select: ["id", "ticket_id", "score"],
  writable: ["ticket_id", "score", "comment"],
  requires: ["ticket_id", "score"],
  visibleWith: { table: "tickets", via: "ticket_id" },
  requireSetting: [setting("ratings_on")],
  level: "verified",
} as const;

export const PUBLIC_KEYS = {
  // A personal link opens one request: its key reads nothing but that row and its thread.
  ticket: {},
};

export const PUBLIC_ACCESS = [
  // The desk's name and which parts of the customer side are on: read on every surface, a closed one too.
  {
    table: "desk_settings",
    methods: ["GET"],
    everySurface: true,
    select: [
      "id",
      "desk_name",
      "kb_on",
      "status_on",
      "web_form_on",
      "ratings_on",
      "reopen_days",
      // How the help centre looks, its owner's one line and its accessibility statement.
      "logo",
      "accent",
      "accent_dark",
      "look",
      "shape",
      "heading_face",
      "text_face",
      "announcement",
      "announcement_link",
      "announcement_link_label",
      "announcements",
      "accessibility",
      "accessibility_at",
    ],
  },
  { table: "topics", methods: ["GET"], filters: [{ column: "active", op: "eq", value: true }, { column: "public", op: "eq", value: true }], select: ["id", "name", "kind", "asks_product", "asks_order", "asks_serial", "position"] },
  { table: "products", methods: ["GET"], filters: [{ column: "active", op: "eq", value: true }], select: ["id", "name", "model", "icon", "position"] },
  // The name an agent signs replies with, and nothing else of them: never a sign-in address or account.
  { table: "agents", methods: ["GET"], select: ["id", "name"] },
  // The support hours in the footer: the days and times, never who works them.
  { table: "hour_spans", methods: ["GET"], select: ["id", "hours_id", "weekday", "starts", "ends"] },

  // ── the help centre ──────────────────────────────────────────────────────
  { table: "kb_categories", methods: ["GET"], filters: [{ column: "active", op: "eq", value: true }], select: ["id", "name", "slug", "blurb", "icon", "position"], requireSetting: [setting("kb_on")] },
  {
    table: "kb_articles",
    methods: ["GET"],
    filters: [{ column: "visibility", op: "eq", value: "public" }],
    select: ["id", "category_id", "title", "slug", "summary", "body", "language", "position", "published_at", "updated_at"],
    requireSetting: [setting("kb_on")],
    counted: "Help articles",
  },
  {
    table: "kb_article_files",
    methods: ["GET"],
    // Not the file itself: the server serves a file only to a reader who claimed its row, never to anyone.
    select: ["id", "article_id", "name", "type", "size", "position"],
    requireSetting: [setting("kb_on")],
  },
  // "Was this helpful?": one answer per browser and article (the table's unique pair refuses a second).
  {
    table: "kb_votes",
    methods: ["POST"],
    select: ["id"],
    writable: ["article_id", "visitor_key", "helpful"],
    requires: ["article_id", "visitor_key"],
    sensitive: false,
    reason: "the reply names only the new answer's id",
    requireSetting: [setting("kb_on")],
  },

  // ── the service status, off until the owner publishes it ─────────────────
  { table: "status_components", methods: ["GET"], filters: [{ column: "shown", op: "eq", value: true }], select: ["id", "name", "blurb", "state", "position"], requireSetting: [setting("status_on")] },
  { table: "incidents", methods: ["GET"], filters: [{ column: "published", op: "eq", value: true }], select: ["id", "title", "state", "impact", "component_id", "started_at", "resolved_at"], requireSetting: [setting("status_on")] },
  { table: "incident_updates", methods: ["GET"], filters: [{ column: "published", op: "eq", value: true }], select: ["id", "incident_id", "body", "posted_at"], requireSetting: [setting("status_on")] },

  // ── a customer's own requests, after the emailed sign-in link ───────────
  { table: "customers", methods: ["GET"], select: ["id", "name"], claim: { verify: "email-link", email: "email" }, humanCheck: true },
  {
    table: "tickets",
    methods: ["GET"],
    select: REQUEST,
    filters: [{ column: "portal_open", op: "eq", value: true }],
    claimedBy: { table: "customers", column: "customer_id" },
    level: "verified",
  },
  ...THREAD_ENTRIES,
  RATING_ENTRY,

  // ── one request, by its personal link ────────────────────────────────────
  // The link is the request's own: mailed only to its confirmed address, so it may answer "Did we help?" for that request.
  {
    table: "tickets",
    key: "ticket",
    methods: ["GET"],
    select: REQUEST,
    filters: [{ column: "portal_open", op: "eq", value: true }],
    claim: { by: "token", column: "link_code", expires: "link_expires_at", stopped: "link_stopped", own: true },
  },
  { ...RATING_ENTRY, key: "ticket" },
  // Its thread is read through the desk's own request route, which answers the one request this key opened.
];
