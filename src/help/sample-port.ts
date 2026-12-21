/**
 * THE HELP CENTRE ON HEARTH'S SAMPLE, at the sample's clock.
 *
 * For the demo build and for drawing every state without a server. It holds
 * the customer-side cut of the sample (`help-sample.json`, see
 * `sample-data.ts`) and keeps every write in memory for this page only:
 * nothing is sent anywhere, and a reload starts again.
 *
 * The sign-in, code and link screens are drawn as the real ones work, so the
 * demo's own words are the help centre's: any address and the code 000000
 * sign in as the sample's customer (Sam); a confirm link is `sample`.
 */
import SAMPLE from "./help-sample.json" with { type: "json" };
import { hoursLines } from "./public-port.ts";
import {
  asCustomerState,
  NO_LEGAL,
  NO_OWNER_LOOK,
  RequestRefused,
  type ArticleLine,
  type ComponentState,
  type ConfirmOutcome,
  FILE_MAX_BYTES,
  type FormInput,
  type FormOutcome,
  type HelpPort,
  type Reader,
  type RequestLine,
  type SentFile,
  type Thread,
  type ThreadFile,
  type ThreadMessage,
  type UploadOutcome,
  type Score,
} from "./port.ts";
import type { HelpSample } from "./sample-data.ts";
import { SAMPLE_ACCESSIBILITY, SAMPLE_ANNOUNCEMENT, SAMPLE_ANNOUNCEMENTS, SAMPLE_LEGAL, SAMPLE_LEGAL_GERMAN } from "./sample-legal.ts";
import { TICKET_PREFIX } from "../ticket-code.ts";

const DATA = SAMPLE as HelpSample;
const DAY = 86_400_000;

/** The code that signs in on the sample. */
export const SAMPLE_CODE = "000000";
/** The confirm link and personal link the sample takes. */
export const SAMPLE_TOKEN = "sample";

const words = (q: string): string[] =>
  q
    .toLowerCase()
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w !== "")
    .slice(0, 6);

export interface SampleOptions {
  signedIn?: boolean;
  /** The built-in look the sample wears (`?look=` in Preview). */
  look?: string | null;
  /** The owner's texts as a fresh install has them: none written. */
  noLegal?: boolean;
  /** The legal notice written in German (`?legal=de` in the demo). */
  germanNotice?: boolean;
  emptyAccessibility?: boolean;
}

export function sampleHelpPort(options: SampleOptions = {}): HelpPort {
  const now = Date.parse(DATA.now);
  const requests = DATA.requests.map((r) => ({ ...r }));
  const messages: (ThreadMessage & { code: string })[] = DATA.messages.map((m) => ({ ...m, files: [] }));
  let reader: Reader = options.signedIn === true ? { kind: "customer", name: DATA.customer.name, email: DATA.customer.email } : { kind: "guest" };
  let nextCode = Math.max(...DATA.requests.map((r) => Number(r.code.replace(/\D/g, "")))) + 7;
  /** A guest's requests waiting for the confirm press, by their retry keys. */
  const pending = new Map<string, FormInput>();
  const sent = new Map<string, string>();
  /** Files sent ahead of a form or reply, for this page only: nothing leaves it. */
  const uploads = new Map<string, SentFile>();
  const filesOf = (ids: readonly string[]): ThreadFile[] =>
    ids.flatMap((id) => {
      const f = uploads.get(id);
      if (f === undefined) return [];
      uploads.delete(id);
      return [{ id: f.id, name: f.name, type: null, size: f.size, scanned: "not-scanned" }];
    });
  const sendFiles = (ids: readonly string[]): boolean => ids.every((id) => uploads.has(id));

  /** A request started from a form, with its first message and files. */
  const open = (input: FormInput): string => {
    const code = `${TICKET_PREFIX}${String(nextCode++)}`;
    const at = new Date(now).toISOString();
    requests.unshift({ code, subject: input.subject, state: "new", topicId: input.topicId, productId: input.productId, followUpOf: null, createdAt: at, updatedAt: at, solvedAt: null, closedAt: null });
    messages.push({ id: `m-${String(messages.length + 1)}`, code, side: "customer", author: null, body: input.body, at, files: filesOf(input.files) });
    return code;
  };

  const line = (r: (typeof requests)[number]): RequestLine => {
    const state = asCustomerState(r.state);
    const solvedAt = r.solvedAt === null ? null : Date.parse(r.solvedAt);
    const reopenUntil = state === "solved" && solvedAt !== null ? new Date(solvedAt + DATA.settings.reopenDays * DAY).toISOString() : null;
    const pastWindow = reopenUntil !== null && Date.parse(reopenUntil) <= now;
    return {
      code: r.code,
      subject: r.subject,
      state,
      topicId: r.topicId,
      productId: r.productId,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
      solvedAt: r.solvedAt,
      closedAt: r.closedAt,
      followsUp: r.followUpOf,
      reopenUntil: pastWindow ? null : reopenUntil,
      canSolve: state === "new" || state === "open" || state === "waiting",
      replyFollowsUp: state === "closed" || pastWindow,
    };
  };
  /** "Did we help?" answers given here, one a request. */
  const ratings = new Map<string, Score>();
  const mine = (code: string) => {
    if (reader.kind === "guest") throw new RequestRefused("signin");
    if (reader.kind === "link" && reader.code !== code) return null;
    return requests.find((r) => r.code === code) ?? null;
  };
  const stamp = (): string => new Date(now + (messages.length % 60) * 1000).toISOString();

  return {
    kind: "sample",
    settings: async () => ({
      ...DATA.settings,
      hours: hoursLines(DATA.hours),
      look: { ...NO_OWNER_LOOK, look: options.look ?? null },
      announcement: SAMPLE_ANNOUNCEMENT,
      announcements: SAMPLE_ANNOUNCEMENTS,
      accessibility: options.emptyAccessibility === true ? null : SAMPLE_ACCESSIBILITY,
    }),
    legal: async () => (options.noLegal === true ? NO_LEGAL : options.germanNotice === true ? SAMPLE_LEGAL_GERMAN : SAMPLE_LEGAL),
    topics: async () => DATA.topics,
    products: async () => DATA.products,
    categories: async () => DATA.categories,
    articles: async () => DATA.articles.map((a) => ({ ...a, language: null })),
    articleFiles: async (articleId) => DATA.articleFiles.filter((f) => f.articleId === articleId).map(({ asset: _asset, ...f }) => f),
    // The sample's manual is a file of the sample bundle, not of this page: it downloads on a real install only.
    articleFileUrl: async () => null,
    async search(query): Promise<ArticleLine[]> {
      const ws = words(query);
      if (ws.length === 0) return [];
      return DATA.articles
        .filter((a) => ws.every((w) => `${a.title}\n${a.summary ?? ""}\n${a.body}`.toLowerCase().includes(w)))
        .slice(0, 20)
        .map((a) => ({ id: a.id, title: a.title, summary: a.summary, slug: a.slug }));
    },
    popular: async () =>
      DATA.popular.flatMap((id) => {
        const a = DATA.articles.find((x) => x.id === id);
        return a === undefined ? [] : [{ id: a.id, title: a.title, summary: a.summary, slug: a.slug }];
      }),
    // Held for this page only, like every sample write.
    async vote() {},
    components: async () => DATA.components.map((c) => ({ ...c, state: c.state as ComponentState })),
    incidents: async () =>
      DATA.incidents.map((i) => ({
        ...i,
        updates: DATA.updates
          .filter((u) => u.incidentId === i.id)
          .map((u) => ({ id: u.id, body: u.body, postedAt: u.postedAt }))
          .sort((a, b) => (b.postedAt ?? "").localeCompare(a.postedAt ?? "")),
      })),

    reader: () => reader,
    async requestSignIn() {},
    async verifyCode(_email, code) {
      if (code !== SAMPLE_CODE) return { ok: false, triesLeft: 4 };
      reader = { kind: "customer", name: DATA.customer.name, email: DATA.customer.email };
      return { ok: true };
    },
    async openSignInLink(token) {
      if (token !== SAMPLE_TOKEN) return false;
      reader = { kind: "customer", name: DATA.customer.name, email: DATA.customer.email };
      return true;
    },
    async openRequestLink(linkCode) {
      if (linkCode !== SAMPLE_TOKEN) return { ok: false, reason: "closed" };
      const code = DATA.requests.find((r) => r.state === "open")?.code ?? null;
      reader = { kind: "link", code };
      return { ok: true, code };
    },
    async renewRequestLink() {},
    async signOut() {
      reader = { kind: "guest" };
    },

    async requests() {
      if (reader.kind === "guest") throw new RequestRefused("signin");
      const rows = reader.kind === "link" ? requests.filter((r) => r.code === (reader as { code: string | null }).code) : requests;
      return rows.map(line).sort((a, b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? ""));
    },
    async thread(code): Promise<Thread | null> {
      const r = mine(code);
      if (r === null) return null;
      return {
        request: line(r),
        messages: messages
          .filter((m) => m.code === code)
          .map(({ code: _c, ...m }) => m)
          .sort((a, b) => (a.at ?? "").localeCompare(b.at ?? "")),
      };
    },
    threadFileUrl: async () => null,
    async reply(code, body, retryKey, files) {
      const r = mine(code);
      if (r === null) throw new RequestRefused("gone");
      const done = sent.get(retryKey);
      if (done !== undefined) return { code: done, followsUp: done === code ? null : code };
      if (!sendFiles(files)) throw new RequestRefused("state");
      const at = stamp();
      if (line(r).replyFollowsUp) {
        const fresh = `${TICKET_PREFIX}${String(nextCode++)}`;
        requests.unshift({ ...r, code: fresh, state: "open", followUpOf: code, createdAt: at, updatedAt: at, solvedAt: null, closedAt: null });
        messages.push({ id: `m-${String(messages.length + 1)}`, code: fresh, side: "customer", author: null, body, at, files: filesOf(files) });
        sent.set(retryKey, fresh);
        return { code: fresh, followsUp: code };
      }
      messages.push({ id: `m-${String(messages.length + 1)}`, code, side: "customer", author: null, body, at, files: filesOf(files) });
      if (r.state === "waiting" || r.state === "solved") r.state = "open";
      r.solvedAt = r.state === "open" ? null : r.solvedAt;
      r.updatedAt = at;
      sent.set(retryKey, code);
      return { code, followsUp: null };
    },
    async rating(code) {
      if (mine(code) === null) throw new RequestRefused("gone");
      return ratings.get(code) ?? null;
    },
    async rate(code, score) {
      const r = mine(code);
      if (r === null) throw new RequestRefused("gone");
      // As the desk holds it: a request is rated once it is solved, and once.
      if (r.state !== "solved" && r.state !== "closed") return "unsolved";
      if (ratings.has(code)) return "answered";
      ratings.set(code, score);
      return "done";
    },
    async solve(code) {
      const r = mine(code);
      if (r === null) throw new RequestRefused("gone");
      if (!line(r).canSolve) throw new RequestRefused("state");
      r.state = "solved";
      r.solvedAt = new Date(now).toISOString();
      r.updatedAt = r.solvedAt;
    },
    async reopen(code) {
      const r = mine(code);
      if (r === null) throw new RequestRefused("gone");
      if (line(r).reopenUntil === null) throw new RequestRefused("state");
      r.state = "open";
      r.solvedAt = null;
      r.updatedAt = new Date(now).toISOString();
    },

    async send(input: FormInput): Promise<FormOutcome> {
      if (!DATA.settings.webFormOn) return { ok: false, reason: "off" };
      if (!DATA.topics.some((t) => t.id === input.topicId)) return { ok: false, reason: "topic" };
      if (!sendFiles(input.files)) return { ok: false, reason: "files" };
      if (reader.kind === "customer") return { ok: true, code: open(input), waitsForConfirm: false };
      pending.set(input.retryKey, input);
      return { ok: true, code: null, waitsForConfirm: true };
    },
    async uploadFile(file: File): Promise<UploadOutcome> {
      if (file.size > FILE_MAX_BYTES) return { ok: false, reason: "too-big" };
      const kept: SentFile = { id: `up-${String(uploads.size + 1)}-${String(Date.now())}`, name: file.name, size: file.size, kind: file.type.split("/")[1] ?? "file" };
      uploads.set(kept.id, kept);
      return { ok: true, file: kept };
    },
    async confirmAgain() {},
    async withdraw(retryKey) {
      return pending.delete(retryKey);
    },
    peekConfirm: async (token) => token === SAMPLE_TOKEN,
    async confirm(token): Promise<ConfirmOutcome> {
      if (token !== SAMPLE_TOKEN) return { ok: false };
      // The newest waiting request starts, and opens for the one who pressed, as its own link would.
      const waiting = [...pending.values()].pop();
      if (waiting === undefined) return { ok: true, code: null };
      pending.delete(waiting.retryKey);
      const code = open(waiting);
      if (reader.kind !== "customer") reader = { kind: "link", code };
      return { ok: true, code };
    },
  };
}
