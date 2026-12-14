/**
 * The help centre's logic without a browser: its addresses, the article
 * markdown, the footer hours, where the config is read, the words in every
 * language, the sample it shows in Preview, and the public port's way with
 * the server (a refused session, a link's reopen, a vote answered twice).
 */
import { readFileSync } from "node:fs";

import { PublicApiError, type PublicClient } from "@adminiumjs/public-client";
import { describe, expect, it, vi } from "vitest";

import { helpSampleText, HELP_SAMPLE_FILE } from "../../scripts/write-sample.ts";
import { configBase } from "./config.ts";
import { articleBlocks, readMinutes, snippetOf, wordCount } from "./markdown.ts";
import { RequestRefused } from "./port.ts";
import { announcementOf, announcementsOf, deskOf, hoursLines, publicHelpPort, sortBy, uploadRefusalOf } from "./public-port.ts";
import { baseOf, parseRoute, pathOf, type Route } from "./route.ts";
import { SAMPLE_CODE, SAMPLE_TOKEN, sampleHelpPort } from "./sample-port.ts";

describe("the help centre's addresses", () => {
  const routes: Route[] = [
    { view: "home" },
    { view: "results", q: "wifi drops" },
    { view: "category", slug: "setup" },
    { view: "article", slug: "a-mount-doorbell", category: "setup" },
    { view: "new", topic: null },
    { view: "new", topic: "connectivity" },
    { view: "sent" },
    { view: "signin" },
    { view: "code" },
    { view: "mine" },
    { view: "thread", code: "HH-3506" },
    { view: "status" },
    { view: "legal", page: "privacy" },
  ];

  it.each(routes)("reads back what it writes: %o", (route) => {
    const [path, search = ""] = pathOf(route).split("?");
    expect(parseRoute(path ?? "", search === "" ? "" : `?${search}`, "")).toEqual(route);
  });

  it("takes a link's secret from the fragment, never the path or query", () => {
    expect(parseRoute("confirm", "", "#tok-1")).toEqual({ view: "confirm", token: "tok-1" });
    expect(parseRoute("c", "", "#abcd")).toEqual({ view: "signinLink", token: "abcd" });
    expect(parseRoute("c", "", "#ab")).toEqual({ view: "signinLink", token: null });
    expect(parseRoute("request", "", "")).toEqual({ view: "requestLink", token: null });
  });

  it("carries the survey mail's answer beside a request's link, and nothing else from the fragment", () => {
    expect(parseRoute("request", "", "#link-code-1&answer=yes")).toEqual({ view: "requestLink", token: "link-code-1", answer: "yes" });
    expect(parseRoute("request", "", "#link-code-1&answer=no")).toEqual({ view: "requestLink", token: "link-code-1", answer: "no" });
    expect(parseRoute("request", "", "#link-code-1&answer=maybe")).toEqual({ view: "requestLink", token: "link-code-1" });
    expect(parseRoute("request", "", "#link-code-1")).toEqual({ view: "requestLink", token: "link-code-1" });
  });

  it("answers an address it does not know with Not found, and an empty search with the home page", () => {
    expect(parseRoute("help/a/b/c", "", "").view).toBe("notfound");
    expect(parseRoute("requests/HH-1/more", "", "").view).toBe("notfound");
    expect(parseRoute("nowhere", "", "").view).toBe("notfound");
    expect(parseRoute("help", "?q=%20%20", "")).toEqual({ view: "home" });
  });

  it("finds its base where Adminium serves it, an instance's mount too", () => {
    expect(baseOf("/apps/helpdesk/customer/requests", "/")).toBe("/apps/helpdesk/customer/");
    expect(baseOf("/apps/helpdesk/north/customer/", "/")).toBe("/apps/helpdesk/north/customer/");
    expect(baseOf("/requests", "/help")).toBe("/help/");
  });
});

describe("where the config document is read", () => {
  it("follows an instance's mount and a mapped domain, and keeps the baked base otherwise", () => {
    expect(configBase("/apps/helpdesk/customer/", "/apps/helpdesk/customer/requests")).toBe("/apps/helpdesk/customer/");
    expect(configBase("/apps/helpdesk/customer/", "/apps/helpdesk/north/customer/")).toBe("/apps/helpdesk/north/customer/");
    expect(configBase("/apps/helpdesk/customer/", "/requests/HH-1")).toBe("/");
    expect(configBase("/", "/anything")).toBe("/");
  });
});

describe("an article's markdown", () => {
  it("turns a quoted Tip or Warning into a callout and keeps the kit's blocks", () => {
    const blocks = articleBlocks("## Before you start\n\n> **Tip:** Charge it first.\n\n1. Open the app\n2. Tap Add\n\n> **Warning:** Turn the power off.");
    expect(blocks.map((b) => b.kind)).toEqual(["heading", "callout", "list", "callout"]);
    expect(blocks[1]).toMatchObject({ kind: "callout", tone: "tip" });
    expect(blocks[3]).toMatchObject({ kind: "callout", tone: "warning" });
  });

  it("counts words without the markup and reads at least a minute", () => {
    expect(wordCount("**Bold** words and a [link](https://x.example)")).toBe(5);
    expect(readMinutes("")).toBe(1);
    expect(readMinutes(Array.from({ length: 1000 }, () => "word").join(" "))).toBe(5);
    expect(snippetOf("# Title\n\nFirst line of the body that runs on.", 20).length).toBeLessThanOrEqual(21);
  });
});

describe("the footer's support hours", () => {
  it("runs consecutive days with the same times together", () => {
    const spans = ["mon", "tue", "wed", "thu", "fri"].map((weekday) => ({ weekday, starts: "08:30", ends: "17:30" }));
    expect(hoursLines([...spans, { weekday: "sat", starts: "09:00", ends: "12:00" }])).toEqual([
      { from: 1, to: 5, open: "08:30", close: "17:30" },
      { from: 6, to: 6, open: "09:00", close: "12:00" },
    ]);
    expect(hoursLines([{ weekday: "mon", starts: "09:00", ends: "17:00" }, { weekday: "wed", starts: "09:00", ends: "17:00" }])).toHaveLength(2);
  });
});

describe("the sample the help centre shows in Preview", () => {
  it("is what `npm run sample` writes from the app's sample", () => {
    expect(readFileSync(HELP_SAMPLE_FILE, "utf8") === helpSampleText()).toBe(true);
  });

  it("signs in with the sample code, lists the reader's requests and takes a reply", async () => {
    const port = sampleHelpPort();
    expect(port.reader().kind).toBe("guest");
    expect((await port.verifyCode("sam@example.com", "123456")).ok).toBe(false);
    expect((await port.verifyCode("sam@example.com", SAMPLE_CODE)).ok).toBe(true);
    const mine = await port.requests();
    expect(mine.length).toBeGreaterThan(0);
    const waiting = mine.find((r) => r.state === "waiting");
    expect(waiting).toBeDefined();
    await port.reply(waiting!.code, "It holds now.", "retry-1", []);
    const thread = await port.thread(waiting!.code);
    expect(thread?.request.state).toBe("open");
    expect(thread?.messages.at(-1)?.body).toBe("It holds now.");
  });

  it("holds a guest's request until the confirm link, which takes the sample token only", async () => {
    const port = sampleHelpPort();
    expect(await port.peekConfirm("wrong")).toBe(false);
    expect(await port.peekConfirm(SAMPLE_TOKEN)).toBe(true);
    // A press with nothing waiting confirms and opens nothing.
    expect(await port.confirm(SAMPLE_TOKEN)).toEqual({ ok: true, code: null });
    expect(await port.confirm("wrong")).toEqual({ ok: false });
  });

  it("starts the waiting request at the press, with its files, and opens it for the one who pressed", async () => {
    const port = sampleHelpPort();
    const file = new File(["photo"], "thermostat.jpg", { type: "image/jpeg" });
    const up = await port.uploadFile(file);
    expect(up).toMatchObject({ ok: true, file: { name: "thermostat.jpg", size: 5 } });
    if (!up.ok) return;
    const input = { topicId: "topic:connectivity", productId: null, orderRef: null, serial: null, subject: "Schedule", body: "Forgets the evening", name: "Ruth", email: "ruth@example.net", language: "en-US", files: [up.file.id], retryKey: "k-press" };
    expect(await port.send({ ...input, files: ["made-up"] })).toEqual({ ok: false, reason: "files" });
    expect(await port.send(input)).toEqual({ ok: true, code: null, waitsForConfirm: true });
    const pressed = await port.confirm(SAMPLE_TOKEN);
    expect(pressed.ok && pressed.code).toMatch(/^HH-\d+$/);
    const code = (pressed as { code: string }).code;
    expect(port.reader()).toEqual({ kind: "link", code });
    const thread = await port.thread(code);
    expect(thread?.messages[0]?.files.map((f) => f.name)).toEqual(["thermostat.jpg"]);
    // A file is taken once: the next form can't name it again.
    expect(await port.send({ ...input, retryKey: "k-2" })).toEqual({ ok: false, reason: "files" });
    expect(await port.uploadFile(new File([new Uint8Array(21 * 1024 * 1024)], "big.zip"))).toEqual({ ok: false, reason: "too-big" });
  });
});

/** A public client that answers only what a test hands it. */
function fakeClient(desk: Record<string, unknown>, more: Partial<Record<keyof PublicClient, unknown>> = {}): PublicClient {
  return { isClaimed: () => true, desk, list: async () => ({ data: [] }), ...more } as unknown as PublicClient;
}

describe("the public port", () => {
  it("names the Adminium it needs when the client has no desk calls", () => {
    expect(() => deskOf({} as PublicClient)).toThrow(/0\.4\.0-rc\.4/);
  });

  it("reads a list as the public read allows it: pages of at most 200, no order asked, sorted in the page", async () => {
    const all = Array.from({ length: 450 }, (_, i) => ({ id: i, name: `t${String(i)}`, position: 450 - i }));
    const asked: Record<string, unknown>[] = [];
    const list = vi.fn(async (_ref: string, options: { limit: number; offset: number } & Record<string, unknown>) => {
      asked.push(options);
      return { data: all.slice(options.offset, options.offset + options.limit) };
    });
    const port = publicHelpPort({ client: fakeClient({}, { list }), linkClient: null, tables: {} });
    const topics = await port.topics();
    expect(asked.map((o) => [o["limit"], o["offset"], "order" in o])).toEqual([
      [200, 0, false],
      [200, 200, false],
      [200, 400, false],
    ]);
    expect(topics).toHaveLength(450);
    expect(topics[0]!.name).toBe("t449");
    expect(sortBy([{ p: null }, { p: "2" }, { p: 10 }, { p: 1 }], "p").map((r) => r["p"])).toEqual([1, "2", 10, null]);
  });

  it("turns the server's refusals into the screens' reasons", async () => {
    const claim = new PublicApiError("PUBLIC_CLAIM_LEVEL" as never, 403, "verify");
    const port = publicHelpPort({ client: fakeClient({ requests: vi.fn().mockRejectedValue(claim) }), linkClient: null, tables: {} });
    await expect(port.requests()).rejects.toEqual(new RequestRefused("signin"));
    const gone = new PublicApiError("PUBLIC_REF_NOT_FOUND" as never, 404, "gone");
    const port2 = publicHelpPort({ client: fakeClient({ request: vi.fn().mockRejectedValue(gone) }), linkClient: null, tables: {} });
    expect(await port2.thread("HH-1")).toBeNull();
  });

  it("reopens a personal link's ended session once and asks again with the same retry key", async () => {
    const claim = new PublicApiError("PUBLIC_CLAIM_LEVEL" as never, 403, "verify");
    const reply = vi.fn().mockRejectedValueOnce(claim).mockResolvedValue({ code: "HH-9", followsUp: null, created: true });
    const openShared = vi.fn().mockResolvedValue("opened");
    const linkClient = fakeClient({ requests: async () => [{ code: "HH-9" }], reply }, { openShared, isClaimed: () => false });
    const port = publicHelpPort({ client: fakeClient({}, { isClaimed: () => false }), linkClient, tables: {} });
    expect(await port.openRequestLink("link-code")).toEqual({ ok: true, code: "HH-9" });
    await port.reply("HH-9", "Thanks", "retry-7", []);
    expect(openShared).toHaveBeenCalledTimes(2);
    expect(reply.mock.calls.map((c) => (c[1] as { retryKey: string }).retryKey)).toEqual(["retry-7", "retry-7"]);
  });

  it("records \"Did we help?\" on the link's own request, and says when it was answered already", async () => {
    const lists: { ref: string; options: Record<string, unknown> }[] = [];
    const created: { ref: string; values: Record<string, unknown> }[] = [];
    let taken = false;
    let reason: string | undefined;
    const linkClient = fakeClient(
      { requests: async () => [{ code: "HH-9" }] },
      {
        openShared: async () => "opened",
        isClaimed: () => false,
        list: async (ref: string, options: Record<string, unknown>) => {
          lists.push({ ref, options });
          if (ref === "tickets_claimed") return { data: [{ id: "41", code: "HH-9" }] };
          return { data: taken ? [{ id: "1", ticket_id: "41", score: "bad" }] : [] };
        },
        create: async (ref: string, values: Record<string, unknown>) => {
          if (reason !== undefined) throw new PublicApiError("PUBLIC_WRITE_REFUSED" as never, 400, "refused", undefined, { reason });
          // Two presses racing: the unique ticket refuses the second, with no reason.
          if (taken) throw new PublicApiError("PUBLIC_WRITE_REFUSED" as never, 400, "refused");
          created.push({ ref, values });
          taken = true;
          return { id: "1" };
        },
      },
    );
    const port = publicHelpPort({ client: fakeClient({}, { isClaimed: () => false }), linkClient, tables: {} });
    await port.openRequestLink("link-code");
    expect(await port.rating("HH-9")).toBeNull();
    expect(await port.rate("HH-9", "bad", "  The hub still drops at night.  ")).toBe("done");
    expect(created).toHaveLength(1);
    expect(created[0]!.values).toEqual({ ticket_id: "41", score: "bad", comment: "The hub still drops at night." });
    expect(await port.rating("HH-9")).toBe("bad");
    // A second answer racing the first: no reason, and the answer is there.
    expect(await port.rate("HH-9", "good", null)).toBe("answered");
    // The desk's reasons: rated already (the mail's other button, a second tab), and not solved (reopened since).
    reason = "DESK_RATING_ANSWERED";
    expect(await port.rate("HH-9", "good", null)).toBe("answered");
    reason = "DESK_RATING_NOT_SOLVED";
    expect(await port.rate("HH-9", "good", null)).toBe("unsolved");
    reason = "SOMETHING_ELSE";
    await expect(port.rate("HH-9", "good", null)).rejects.toEqual(new RequestRefused("state"));
    // Through the link's own key, at the addresses Adminium gives its entries.
    // A claimed entry takes no filter from a caller: the reader's own rows are read whole and picked in the page.
    expect(lists.map((l) => l.ref)).toContain("tickets_claimed");
    expect(lists.map((l) => l.ref)).toContain("ticket_ratings_verified_2");
    expect(lists.every((l) => !("where" in l.options))).toBe(true);
    expect(created[0]!.ref).toBe("ticket_ratings_verified_2");
  });

  it("keeps one answer a request in the sample, and only on the reader's own", async () => {
    const port = sampleHelpPort();
    await port.verifyCode("sam@example.com", SAMPLE_CODE);
    const mine = await port.requests();
    const first = mine.find((r) => r.state === "solved" || r.state === "closed");
    const open = mine.find((r) => r.state !== "solved" && r.state !== "closed");
    // As the desk holds it: an open request is not rated.
    expect(await port.rate(open!.code, "good", null)).toBe("unsolved");
    expect(await port.rating(open!.code)).toBeNull();
    expect(await port.rating(first!.code)).toBeNull();
    expect(await port.rate(first!.code, "good", "Quick, thanks")).toBe("done");
    expect(await port.rating(first!.code)).toBe("good");
    expect(await port.rate(first!.code, "bad", null)).toBe("answered");
    await expect(port.rate("HH-0000", "good", null)).rejects.toEqual(new RequestRefused("gone"));
  });

  it("says a closed link is closed", async () => {
    const linkClient = fakeClient({}, { openShared: async () => "closed" });
    const port = publicHelpPort({ client: fakeClient({}), linkClient, tables: {} });
    expect(await port.openRequestLink("x")).toEqual({ ok: false, reason: "closed" });
  });

  it("sends a guest's form with their name and address, a customer's without, and maps an unreachable server", async () => {
    const send = vi.fn().mockResolvedValue({ ok: true, code: null, created: true, waitsForConfirm: true });
    const guest = publicHelpPort({ client: fakeClient({ send }, { isClaimed: () => false }), linkClient: null, tables: {} });
    const input = { topicId: "t1", productId: "p1", orderRef: "", serial: "SN-1", subject: "S", body: "B", name: "Sam", email: "sam@example.com", language: "en-US", files: [] as string[], retryKey: "k1" };
    expect(await guest.send(input)).toEqual({ ok: true, code: null, waitsForConfirm: true });
    expect(send.mock.calls[0]?.[0]).toMatchObject({ name: "Sam", email: "sam@example.com", columns: { product_id: "p1", serial: "SN-1" } });
    expect(send.mock.calls[0]?.[0].columns).not.toHaveProperty("order_ref");
    const customer = publicHelpPort({ client: fakeClient({ send }), linkClient: null, tables: {} });
    await customer.send(input);
    expect(send.mock.calls[1]?.[0]).not.toHaveProperty("email");
    const down = publicHelpPort({ client: fakeClient({ send: vi.fn().mockRejectedValue(new PublicApiError("PUBLIC_NETWORK_UNAVAILABLE" as never, 0, "down")) }), linkClient: null, tables: {} });
    expect(await down.send(input)).toEqual({ ok: false, reason: "unreachable" });
  });

  it("sends files ahead of the form and the reply, names them, and says why one wasn't taken", async () => {
    const uploadFile = vi.fn().mockResolvedValueOnce({ id: "u1", name: "a.pdf", size: 3, kind: "pdf" }).mockRejectedValueOnce(new PublicApiError("PUBLIC_UPLOAD_REFUSED" as never, 422, "found", undefined, { reason: "found" }));
    const send = vi.fn().mockResolvedValue({ ok: true, code: "HH-1", created: true, waitsForConfirm: false });
    const reply = vi.fn().mockResolvedValue({ code: "HH-1", followsUp: null, created: false });
    const port = publicHelpPort({ client: fakeClient({ uploadFile, send, reply }), linkClient: null, tables: {} });
    expect(await port.uploadFile(new File(["pdf"], "a.pdf"))).toEqual({ ok: true, file: { id: "u1", name: "a.pdf", size: 3, kind: "pdf" } });
    expect(uploadFile.mock.calls[0]?.[1]).toEqual({ name: "a.pdf" });
    expect(await port.uploadFile(new File(["x"], "x.exe"))).toEqual({ ok: false, reason: "found" });
    await port.send({ topicId: "t1", productId: null, orderRef: null, serial: null, subject: "S", body: "B", name: "", email: "", language: "en-US", files: ["u1"], retryKey: "k" });
    expect(send.mock.calls[0]?.[0]).toMatchObject({ files: ["u1"] });
    await port.send({ topicId: "t1", productId: null, orderRef: null, serial: null, subject: "S", body: "B", name: "", email: "", language: "en-US", files: [], retryKey: "k2" });
    expect(send.mock.calls[1]?.[0]).not.toHaveProperty("files");
    await port.reply("HH-1", "Here", "r1", ["u2"]);
    expect(reply.mock.calls[0]?.[1]).toEqual({ body: "Here", retryKey: "r1", files: ["u2"] });
    // An Adminium before the desk's files takes none, and says so.
    const old = publicHelpPort({ client: fakeClient({}), linkClient: null, tables: {} });
    expect(await old.uploadFile(new File(["x"], "x.png"))).toEqual({ ok: false, reason: "off" });
    expect(uploadRefusalOf(new PublicApiError("PUBLIC_NETWORK_UNAVAILABLE" as never, 0, "down"))).toBe("unreachable");
    expect(uploadRefusalOf(new PublicApiError("PUBLIC_UPLOAD_REFUSED" as never, 413, "big", undefined, { reason: "too-big" }))).toBe("too-big");
    expect(uploadRefusalOf(new PublicApiError("PUBLIC_UPLOAD_REFUSED" as never, 507, "full", undefined, { reason: "quota" }))).toBe("quota");
  });

  it("opens the request a confirm press proved on the ticket key, and reads it there", async () => {
    const confirmAndOpen = vi.fn().mockResolvedValue({ request: { code: "HH-3535", key: "ticket", session: "s".repeat(43), expiresAt: 9_999 } });
    const adoptSession = vi.fn();
    const linkRequests = vi.fn().mockResolvedValue([{ code: "HH-3535", subject: "S", state: "new", topicId: null, createdAt: null, updatedAt: null, solvedAt: null, closedAt: null, followsUp: null, reopenUntil: null, canSolve: false, replyFollowsUp: false, productId: "p2" }]);
    const linkClient = fakeClient({ requests: linkRequests }, { adoptSession, isClaimed: () => false });
    const port = publicHelpPort({ client: fakeClient({ confirmAndOpen }, { isClaimed: () => false }), linkClient, tables: {} });
    expect(await port.confirm("t")).toEqual({ ok: true, code: "HH-3535" });
    expect(adoptSession).toHaveBeenCalledWith({ token: "s".repeat(43), expiresAt: 9_999, level: "verified" });
    expect(port.reader()).toEqual({ kind: "link", code: "HH-3535" });
    expect((await port.requests())[0]?.productId).toBe("p2");
    // Confirmed with nothing to open, ended, and an Adminium that answers only true or false.
    confirmAndOpen.mockResolvedValueOnce({ request: null }).mockResolvedValueOnce(null);
    expect(await port.confirm("t")).toEqual({ ok: true, code: null });
    expect(await port.confirm("t")).toEqual({ ok: false });
    const old = publicHelpPort({ client: fakeClient({ confirm: async () => true }), linkClient, tables: {} });
    expect(await old.confirm("t")).toEqual({ ok: true, code: null });
  });

  it("lists a published article's files and downloads them through the desk's help route", async () => {
    const helpFile = vi.fn().mockResolvedValue({ blob: new Blob(["manual"]), filename: "Manual.pdf", inline: false });
    const list = vi.fn(async (ref: string) => ({ data: ref === "kb_article_files" ? [{ id: 4, article_id: 9, name: "Manual.pdf", type: "application/pdf", size: 6, file: { id: "f" } }, { id: 5, article_id: 8, name: "Other", file: { id: "g" } }, { id: 6, article_id: 9, name: "Empty", file: null }] : [] }));
    const port = publicHelpPort({ client: fakeClient({ helpFile }, { list }), linkClient: null, tables: {} });
    const files = await port.articleFiles("9");
    expect(files).toEqual([{ id: "4", articleId: "9", name: "Manual.pdf", type: "application/pdf", size: 6 }]);
    expect(await port.articleFileUrl(files[0]!)).toMatch(/^blob:/);
    expect(helpFile).toHaveBeenCalledWith("4");
    const old = publicHelpPort({ client: fakeClient({}, { list }), linkClient: null, tables: {} });
    expect(await old.articleFiles("9")).toEqual([]);
  });

  it("keeps a visitor's first answer to an article: a second is not an error", async () => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) });
    const create = vi.fn().mockResolvedValueOnce({ id: 1 }).mockRejectedValueOnce(new PublicApiError("PUBLIC_CONFLICT" as never, 409, "taken"));
    const port = publicHelpPort({ client: fakeClient({}, { create }), linkClient: null, tables: { kb_votes: "kb_votes" } });
    await port.vote("a1", true);
    await port.vote("a1", false);
    const [first, second] = create.mock.calls.map((call) => call[1] as { visitor_key: string; helpful: boolean });
    expect(first?.visitor_key).toMatch(/^[0-9a-f]{32}$/);
    expect(second?.visitor_key).toBe(first?.visitor_key);
    vi.unstubAllGlobals();
  });

  it("shows no hours when the desk keeps more than one calendar", async () => {
    const list = vi.fn(async (table: string) => ({
      data:
        table === "hour_spans"
          ? [
              { hours_id: 1, weekday: "mon", starts: "09:00", ends: "17:00" },
              { hours_id: 2, weekday: "mon", starts: "07:00", ends: "15:00" },
            ]
          : [{ desk_name: "Hearth", kb_on: true }],
    }));
    const port = publicHelpPort({ client: fakeClient({}, { list }), linkClient: null, tables: {} });
    expect((await port.settings()).hours).toBeNull();
  });
});

describe("the help centre's words", () => {
  it("picks each language's plural form in the order the words are written", async () => {
    const { makeT } = await import("./i18n.tsx");
    expect(makeT("fr-FR")("resultsCount", {}, 1)).toBe("1 résultat");
    expect(makeT("fr-FR")("resultsCount", {}, 2)).toBe("2 résultats");
    expect(makeT("de-DE")("resultsCount", {}, 3)).toMatch(/^3 /);
    expect(makeT("ar-EG")("resultsCount", {}, 2)).not.toBe(makeT("ar-EG")("resultsCount", {}, 11));
  });
});

describe("the owner's line", () => {
  it("is the desk's own, and the same line written for other languages, with a safe link only", () => {
    const row = {
      announcement: "Closed on Fri 25 Dec.",
      announcement_link: "status",
      announcement_link_label: "Status",
      announcements: JSON.stringify({ "de-DE": { text: "Am Fr. 25. Dez. geschlossen.", link: "javascript:alert(1)", linkLabel: "Mehr" }, "fr-FR": { text: "  " }, "not a tag": { text: "x" } }),
    };
    expect(announcementOf(row)).toEqual({ text: "Closed on Fri 25 Dec.", link: { label: "Status", to: "status" } });
    expect(announcementsOf(row)).toEqual({ "de-DE": { text: "Am Fr. 25. Dez. geschlossen.", link: null } });
    expect(announcementsOf({ announcements: { "ar-EG": { text: "مغلق", link: "https://hearth.example", linkLabel: "المزيد" } } })).toEqual({ "ar-EG": { text: "مغلق", link: { label: "المزيد", to: "https://hearth.example" } } });
    expect(announcementsOf({ announcements: "{broken" })).toEqual({});
    expect(announcementsOf(undefined)).toEqual({});
  });
});
