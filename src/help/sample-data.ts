/**
 * THE HELP CENTRE'S SAMPLE: the part of Hearth's sample a customer could see.
 *
 * Cut from the sample bundle (`seeds/helpdesk.sample.json`) by one pure
 * function, written beside the screens as `help-sample.json` by
 * `npm run sample`, and held to the bundle by a test. It carries only what a
 * customer's own page shows: the help centre, the service status, and one
 * customer's requests (Sam's) with their public thread (the customer's and the
 * agents' messages; never a note, an automatic copy, a chat line or held mail).
 *
 * "Popular" in the sample is the articles' "Yes, it helped" votes over the server's
 * floor of five: each vote is one visitor who read the article, so it is a
 * floor under the views a real install counts, never more than happened.
 */

type Doc = Record<string, unknown>;
interface Bundle {
  tables: { ref: string; rows: Doc[] }[];
}

/** The sample's clock: Tuesday 17 November 2026, 10:40 in Bristol (GMT). */
export const SAMPLE_NOW = "2026-11-17T10:40:00.000Z";

/** The one customer the sample's "My requests" is drawn for. */
export const SAMPLE_CUSTOMER = "customer:1";

/** The server's floor for a popular article, in views. */
const POPULAR_FLOOR = 5;
const POPULAR_MAX = 10;

export interface HelpSample {
  now: string;
  settings: { name: string; kbOn: boolean; statusOn: boolean; webFormOn: boolean; ratingsOn: boolean; reopenDays: number };
  hours: { weekday: string; starts: string; ends: string }[];
  topics: { id: string; name: string; kind: string; asksProduct: boolean; asksOrder: boolean; asksSerial: boolean }[];
  products: { id: string; name: string; icon: string | null }[];
  categories: { id: string; slug: string; name: string; blurb: string | null; icon: string | null }[];
  articles: { id: string; categoryId: string | null; slug: string; title: string; summary: string | null; body: string; publishedAt: string | null; updatedAt: string | null }[];
  articleFiles: { id: string; articleId: string; name: string; type: string | null; size: number | null; asset: string | null }[];
  popular: string[];
  components: { id: string; name: string; blurb: string | null; state: string }[];
  incidents: { id: string; title: string; state: string; impact: string; componentId: string | null; startedAt: string | null; resolvedAt: string | null }[];
  updates: { id: string; incidentId: string; body: string; postedAt: string | null }[];
  customer: { name: string; email: string };
  requests: {
    code: string;
    subject: string;
    state: string;
    topicId: string | null;
    productId: string | null;
    followUpOf: string | null;
    createdAt: string | null;
    updatedAt: string | null;
    solvedAt: string | null;
    closedAt: string | null;
  }[];
  messages: { id: string; code: string; side: "customer" | "agent"; author: string | null; body: string; at: string | null }[];
}

const refOf = (v: unknown): string | null => (v !== null && typeof v === "object" && "@ref" in v ? String((v as { "@ref": unknown })["@ref"]) : null);
const s = (v: unknown): string | null => (typeof v === "string" ? v : null);

export function helpSampleOf(bundle: Bundle): HelpSample {
  const T = (ref: string): Doc[] => bundle.tables.find((t) => t.ref === ref)?.rows ?? [];
  const label = (row: Doc): string => String(row["@label"]);
  const publicArticles = T("kb_articles").filter((a) => a["visibility"] === "public" && s(a["published_at"]) !== null && String(a["published_at"]) <= SAMPLE_NOW);
  const publicIds = new Set(publicArticles.map(label));
  const votes = new Map<string, number>();
  for (const v of T("kb_votes")) {
    const article = refOf(v["article_id"]);
    if (article !== null && publicIds.has(article) && v["helpful"] === true) votes.set(article, (votes.get(article) ?? 0) + 1);
  }
  const popular = [...votes.entries()]
    .filter(([, n]) => n >= POPULAR_FLOOR)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "en", { numeric: true }))
    .slice(0, POPULAR_MAX)
    .map(([id]) => id);
  const agents = new Map(T("agents").map((a) => [label(a), String(a["name"])]));
  const customer = T("customers").find((c) => label(c) === SAMPLE_CUSTOMER)!;
  const theirs = T("tickets").filter((t) => refOf(t["customer_id"]) === SAMPLE_CUSTOMER && t["portal_open"] === true && t["merged_into"] === null);
  const codeOf = new Map(T("tickets").map((t) => [label(t), String(t["code"])]));
  const theirLabels = new Set(theirs.map(label));
  return {
    now: SAMPLE_NOW,
    // The install seed's settings row, with the sample's status page published (it carries an incident) and
    // "Did we help?" asked, as the desk's own sample setup has it.
    settings: { name: "Hearth", kbOn: true, statusOn: true, webFormOn: true, ratingsOn: true, reopenDays: 7 },
    hours: T("hour_spans").map((h) => ({ weekday: String(h["weekday"]), starts: String(h["starts"]), ends: String(h["ends"]) })),
    topics: T("topics")
      .filter((t) => t["active"] !== false && t["public"] !== false)
      .map((t) => ({ id: label(t), name: String(t["name"]), kind: String(t["kind"]), asksProduct: t["asks_product"] === true, asksOrder: t["asks_order"] === true, asksSerial: t["asks_serial"] === true })),
    products: T("products").map((p) => ({ id: label(p), name: String(p["name"]), icon: s(p["icon"]) })),
    categories: T("kb_categories").map((c) => ({ id: label(c), slug: String(c["slug"]), name: String(c["name"]), blurb: s(c["blurb"]), icon: s(c["icon"]) })),
    articles: publicArticles.map((a) => ({
      id: label(a),
      categoryId: refOf(a["category_id"]),
      slug: String(a["slug"]),
      title: String(a["title"]),
      summary: s(a["summary"]),
      body: String(a["body"] ?? ""),
      publishedAt: s(a["published_at"]),
      updatedAt: s(a["updated_at"]),
    })),
    articleFiles: T("kb_article_files")
      .filter((f) => publicIds.has(refOf(f["article_id"]) ?? ""))
      .map((f, i) => {
        const file = f["file"];
        const asset = file !== null && typeof file === "object" && "@asset" in file ? String((file as { "@asset": unknown })["@asset"]) : null;
        return { id: `file:${String(i + 1)}`, articleId: refOf(f["article_id"])!, name: String(f["name"]), type: s(f["type"]), size: typeof f["size"] === "number" ? f["size"] : null, asset };
      }),
    popular,
    components: T("status_components").map((c) => ({ id: label(c), name: String(c["name"]), blurb: s(c["blurb"]), state: String(c["state"]) })),
    incidents: T("incidents")
      .filter((i) => i["published"] === true)
      .map((i) => ({ id: label(i), title: String(i["title"]), state: String(i["state"]), impact: String(i["impact"]), componentId: refOf(i["component_id"]), startedAt: s(i["started_at"]), resolvedAt: s(i["resolved_at"]) })),
    updates: T("incident_updates")
      .filter((u) => u["published"] === true)
      .map((u, i) => ({ id: `update:${String(i + 1)}`, incidentId: refOf(u["incident_id"])!, body: String(u["body"]), postedAt: s(u["posted_at"]) })),
    customer: { name: String(customer["name"]), email: String(customer["email"]) },
    requests: theirs.map((t) => ({
      code: String(t["code"]),
      subject: String(t["subject"]),
      state: String(t["customer_state"]),
      topicId: refOf(t["topic_id"]),
      productId: refOf(t["product_id"]),
      followUpOf: (() => {
        const earlier = refOf(t["follow_up_of"]);
        // Named only when the earlier request is theirs too.
        return earlier !== null && theirLabels.has(earlier) ? (codeOf.get(earlier) ?? null) : null;
      })(),
      createdAt: s(t["created_at"]),
      updatedAt: s(t["updated_at"]),
      solvedAt: s(t["solved_at"]),
      closedAt: s(t["closed_at"]),
    })),
    messages: T("ticket_messages")
      .filter((m) => theirLabels.has(refOf(m["ticket_id"]) ?? "") && (m["side"] === "customer" || m["side"] === "agent"))
      .map((m) => ({
        id: label(m),
        code: codeOf.get(refOf(m["ticket_id"])!)!,
        side: m["side"] as "customer" | "agent",
        author: m["side"] === "agent" ? (agents.get(refOf(m["author_id"]) ?? "") ?? null) : null,
        body: String(m["body"]),
        at: s(m["created_at"]),
      })),
  };
}
