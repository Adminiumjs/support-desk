/**
 * The desk's logic without a browser: the sample port keeps the server's
 * rules (who sees what, the order, whole counts, a bulk change's refusals),
 * the queue's words count in every language, a target chip reads its clock,
 * and the sample file is the one the world makes. Spam, Cc and the ask to
 * confirm refuse as the server does.
 */
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { DESK_SAMPLE_FILE, DESK_THREADS_FILE, deskSampleText, deskThreadsText } from "../../scripts/write-sample.ts";
import { DESK_PLACEHOLDERS } from "../desk-core/index.ts";
import { LOCALE_TAGS } from "../i18n/locales.ts";
import { DESK_WORDS, makeI18n, makeT, pluralOrder, type DeskKey } from "./i18n.tsx";
import { askFor, type Line } from "./port.ts";
import { sampleDeskPort } from "./sample-port.ts";
import { lineOf } from "./staff-port.ts";
import { initialsOf, tintOf, TINTS } from "./tiles.ts";
import { autoMail, isPicture, replyBlock, ticketActions, ticketName } from "./ticket-read.ts";
import { assignRefusal, chipOf, refusedWhy } from "./words.ts";

describe("the sample desk", () => {
  it("lists Tunde's queue as the server orders it: missed first, then by what is due", async () => {
    const port = sampleDeskPort();
    const page = await port.queue("all", {}, null);
    expect(page.lines.slice(0, 4).map((l) => l.code)).toEqual(["HD-3452", "HD-3514", "HD-3515", "HD-3527"]);
    const bands = page.lines.map((l) => l.band);
    const rank = { missed: 0, at_risk: 1, ok: 2, paused: 3 } as const;
    expect(bands.map((b) => rank[b])).toEqual([...bands.map((b) => rank[b])].sort((a, b) => a - b));
    expect(page.counts).toMatchObject({ all: 44, mine: 1, unassigned: 2, at_risk: 5, missed: 9, unconfirmed: 1 });
  });

  it("draws a mail's file as a picture only where the server serves one", () => {
    // A mail's file: the server's word, whatever its type says.
    expect(isPicture({ served: "preview", scan: "not_scanned", type: "image/png" })).toBe(true);
    expect(isPicture({ served: "download", scan: "clean", type: "image/png" })).toBe(false);
    // An agent's upload: its type and a clean scan.
    expect(isPicture({ scan: "clean", type: "image/webp" })).toBe(true);
    expect(isPicture({ scan: "clean", type: "image/heic" })).toBe(false);
    expect(isPicture({ scan: "not_scanned", type: "image/png" })).toBe(false);
  });

  it("names the customer as the cause of a move only where the history says so", async () => {
    const view = await sampleDeskPort().ticket("HD-3118");
    const moves = view.events.filter((e) => e.kind === "state" && e.byAgentId === null);
    expect(moves.map((e) => [e.to, e.data["why"], e.byCustomer])).toEqual([
      ["open", "customer-reply", true],
      ["open", "customer-reply", true],
      ["open", "customer-reply", true],
      ["open", "customer-reply", true],
      ["closed", "closed-after", false],
    ]);
    // An agent's own move is theirs, never the customer's.
    expect(view.events.filter((e) => e.byAgentId !== null).every((e) => !e.byCustomer)).toBe(true);
  });

  it("keeps the counts whole while a filter narrows the lines", async () => {
    const port = sampleDeskPort();
    const page = await port.queue("all", { product: "doorbell" }, null);
    expect(page.lines.length).toBeGreaterThan(0);
    expect(page.lines.length).toBeLessThan(44);
    expect(page.lines.every((l) => l.productId === "doorbell")).toBe(true);
    expect(page.counts.all).toBe(44);
  });

  it("finds solved tickets through their own view, and keeps the guest who has not confirmed out of the open ones", async () => {
    const port = sampleDeskPort();
    const solved = await port.queue("solved", {}, null);
    expect(solved.lines.every((l) => l.state === "solved")).toBe(true);
    const unassigned = await port.queue("unassigned", {}, null);
    expect(unassigned.lines.map((l) => l.code)).not.toContain("HD-3535");
    const waiting = await port.queue("unconfirmed", {}, null);
    expect(waiting.lines.map((l) => l.code)).toEqual(["HD-3535"]);
  });

  it("shows somebody who does not work tickets no tickets", async () => {
    const editor = sampleDeskPort({ viewer: "farah" });
    expect((await editor.me()).works).toBe(false);
    expect((await editor.queue("all", {}, null)).lines).toEqual([]);
  });

  it("refuses a bulk change per ticket, with the server's codes", async () => {
    const port = sampleDeskPort();
    const page = await port.queue("all", {}, null);
    const tech = page.lines.find((l) => l.teamId === "tech")!;
    const care = page.lines.find((l) => l.teamId === "care")!;
    const careOnly = port.data.agents.find((a) => a.teams.length === 1 && a.teams[0] === "care" && a.active)!;
    const out = await port.bulk([tech.id, care.id, "no-such"], { kind: "assign", assignee: careOnly.id });
    expect(out).toEqual([
      { ticket: tech.id, outcome: "refused", code: "DESK_NOT_IN_TEAM" },
      { ticket: care.id, outcome: "done", code: null },
      { ticket: "no-such", outcome: "refused", code: "NOT_FOUND" },
    ]);
    const states = await port.bulk([tech.id], { kind: "state", state: "closed" });
    expect(states[0]).toMatchObject({ outcome: "refused", code: "DESK_NOT_A_HAND_STATE" });
  });

  it("gives an agent without the assign right only themselves to hand a free ticket to", async () => {
    const maya = sampleDeskPort({ viewer: "rafael" });
    const me = await maya.me();
    expect(me.rights.assign).toBe(false);
    const line = (await maya.queue("all", {}, null)).lines.find((l) => l.teamId === "tech" && l.assigneeId === null)!;
    const other = maya.data.agents.find((a) => a.id !== me.agentId && line.teamId !== null && a.teams.includes(line.teamId))!;
    expect((await maya.bulk([line.id], { kind: "assign", assignee: other.id }))[0]).toMatchObject({ code: "DESK_ASSIGN_RIGHT" });
    expect((await maya.bulk([line.id], { kind: "assign", assignee: me.agentId! }))[0]).toMatchObject({ outcome: "done" });
  });

  it("loses a read when the server is gone, but still says who signed in", async () => {
    const port = sampleDeskPort({ offline: true });
    await expect(port.me()).resolves.toMatchObject({ name: "Tunde Adeyemi" });
    await expect(port.queue("all", {}, null)).rejects.toMatchObject({ name: "LostReply" });
  });

  it("is the sample the world makes", () => {
    expect(readFileSync(DESK_SAMPLE_FILE, "utf8")).toBe(deskSampleText());
    expect(readFileSync(DESK_THREADS_FILE, "utf8")).toBe(deskThreadsText());
  });
});

describe("a sample ticket", () => {
  it("reads its thread, its three clocks and its customer", async () => {
    const view = await sampleDeskPort().ticket("HD-3537");
    expect(view.ticket).toMatchObject({ subject: "Heating stopped, thermostat shows a red ring", state: "new", priority: "urgent", teamId: "tech", assigneeId: "rafael" });
    expect(view.messages[0]).toMatchObject({ side: "customer" });
    expect(view.clocks.map((c) => [c.name, c.state])).toEqual([
      ["first", "at_risk"],
      ["next", "not_running"],
      ["resolution", "ok"],
    ]);
    expect(view.customer).toMatchObject({ name: "Aisha Rahman", emails: [{ address: "aisha.rahman@example.org", confirmed: true }] });
  });

  it("is not there for an agent outside its team", async () => {
    await expect(sampleDeskPort({ viewer: "maya" }).ticket("HD-3537")).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("refuses a reply written before the customer's newest message, and sets the state it was sent with", async () => {
    const port = sampleDeskPort();
    const view = await port.ticket("HD-3537");
    const send = { body: "On our way.", then: "waiting" as const, files: [], retryKey: "k-00000001" };
    await expect(port.reply(view.ticket.id, { ...send, version: view.ticket.threadVersion - 1 })).rejects.toMatchObject({ code: "DESK_NEW_MESSAGE" });
    await port.reply(view.ticket.id, { ...send, version: view.ticket.threadVersion });
    const after = await port.ticket("HD-3537");
    expect(after.ticket.state).toBe("waiting");
    expect(after.messages.at(-1)).toMatchObject({ side: "agent", body: "On our way.", thenState: "waiting" });
    expect(after.events.at(-1)).toMatchObject({ kind: "state", from: "new", to: "waiting", byAgentId: "tunde" });
    // The reply met the first-reply round that was running; resolution still runs.
    expect(after.clocks.find((c) => c.name === "first")?.state).toBe("met");
    expect(after.clocks.find((c) => c.name === "resolution")?.state).toBe("ok");
  });

  it("fills a saved reply with the server's words, naming what it can't fill", async () => {
    const port = sampleDeskPort();
    const replies = await port.savedReplies();
    const wifi = replies.find((r) => r.name === "Check Wi-Fi signal")!;
    expect(wifi.actions).toMatchObject({ state: "waiting", tag: "wifi" });
    const view = await port.ticket("HD-3537");
    const filled = await port.fillReply(view.ticket.id, wifi.id);
    expect(filled).toEqual({ text: expect.stringContaining("Thanks Aisha.") as string, missing: [], unknown: [] });
  });

  it("writes its saved replies with only the placeholders the server fills", async () => {
    const { data } = sampleDeskPort();
    const used = data.savedReplies.flatMap((r) => [...r.body.matchAll(/\{\{\s*([\w.]+)\s*\}\}/g)].map((m) => m[1]!));
    expect(used.length).toBeGreaterThan(0);
    for (const name of used) expect(DESK_PLACEHOLDERS).toContain(name);
  });

  it("merges into the customer's other ticket and undoes it", async () => {
    const port = sampleDeskPort();
    const view = await port.ticket("HD-3536");
    const into = await port.mergeCandidates(view.ticket.id);
    expect(into.map((t) => t.code)).toEqual(["HD-3517"]);
    const target = into[0]!;
    const before = (await port.ticket(target.code)).messages.length;
    await port.merge(view.ticket.id, target.id);
    const merged = await port.ticket("HD-3536");
    expect(merged.ticket.mergedInto).toEqual({ id: target.id, code: target.code });
    expect(merged.messages).toEqual([]);
    expect(merged.clocks).toEqual([]);
    expect((await port.ticket(target.code)).messages.length).toBe(before + view.messages.length);
    await expect(port.reply(view.ticket.id, { body: "x", version: merged.ticket.threadVersion, then: null, files: [], retryKey: "k-00000002" })).rejects.toMatchObject({ code: "DESK_TICKET_MERGED" });
    await port.unmerge(view.ticket.id);
    const back = await port.ticket("HD-3536");
    expect(back.messages.length).toBe(view.messages.length);
    expect(back.clocks.map((c) => c.name)).toEqual(view.clocks.map((c) => c.name));
    expect((await port.ticket(target.code)).messages.length).toBe(before);
  });

  it("refuses to split off every message, and makes a new ticket of some", async () => {
    const port = sampleDeskPort();
    const code = Object.values((await import("./desk-threads.json")).default.tickets).find((t) => t.messages.filter((m) => m.side === "customer").length > 2 && t.ticket.mergedInto === null && ["open", "new", "waiting"].includes(t.ticket.state) && t.ticket.teamId !== null)!.ticket.code;
    const view = await port.ticket(code);
    const all = view.messages.filter((m) => m.side !== "system").map((m) => m.id);
    await expect(port.split(view.ticket.id, all, null)).rejects.toMatchObject({ code: "DESK_SPLIT_ALL" });
    const made = await port.split(view.ticket.id, [all.at(-1)!], "The other question");
    const fresh = await port.ticket(made.code);
    expect(fresh.ticket.subject).toBe("The other question");
    expect(fresh.messages.map((m) => m.id)).toEqual([all.at(-1)]);
  });

  it("follows up a closed ticket once, and points at the same follow-up after", async () => {
    const port = sampleDeskPort();
    const closed = port.data.tickets.find((t) => t.state === "closed" && t.mergedInto === null)!;
    await expect(port.followUp(port.data.tickets.find((t) => t.state === "open")!.id)).rejects.toMatchObject({ code: "DESK_NOT_CLOSED" });
    const first = await port.followUp(closed.id);
    expect(first.created).toBe(true);
    expect(await port.followUp(closed.id)).toEqual({ code: first.code, created: false });
    expect((await port.ticket(first.code)).ticket.followUpOf).toEqual({ id: closed.id, code: closed.code });
  });
});

describe("what the assign right holds", () => {
  const tech = (port: ReturnType<typeof sampleDeskPort>, who: string | null) => port.data.tickets.find((t) => ["new", "open"].includes(t.state) && !t.mergedInto && !t.spamAt && t.teamId === "tech" && t.assigneeId === who)!;

  it("lets a person without it take a ticket nobody has and let go of their own, but not a colleague's or another team", async () => {
    const port = sampleDeskPort({ viewer: "rafael" });
    const me = await port.me();
    expect(me.rights.assign).toBe(false);
    const free = tech(port, null);
    const theirs = tech(port, "mei");
    expect(ticketActions(await port.ticket(free.code), me)).toContain("take");
    expect(ticketActions(await port.ticket(theirs.code), me)).not.toContain("take");
    await expect(port.change(theirs.id, { kind: "take" })).rejects.toMatchObject({ code: "DESK_ASSIGN_RIGHT" });
    // The bulk bar's Take is an assign to oneself: a colleague's ticket is refused there too.
    expect(await port.bulk([theirs.id], { kind: "assign", assignee: me.agentId })).toEqual([{ ticket: theirs.id, outcome: "refused", code: "DESK_ASSIGN_RIGHT" }]);
    await port.change(free.id, { kind: "take" });
    expect(port.data.tickets.find((t) => t.id === free.id)?.assigneeId).toBe("rafael");
    await port.change(free.id, { kind: "assign", assignee: null });
    expect(port.data.tickets.find((t) => t.id === free.id)?.assigneeId).toBeNull();
    await expect(port.change(free.id, { kind: "team", team: "care" })).rejects.toMatchObject({ code: "DESK_ASSIGN_RIGHT" });
    // A team lead moves it.
    const lead = sampleDeskPort();
    await lead.change(free.id, { kind: "team", team: "care" });
    expect(lead.data.tickets.find((t) => t.id === free.id)?.teamId).toBe("care");
  });

  it("says the right's one refusal as the verb asked it", () => {
    const t = makeT("en-US");
    expect(assignRefusal("DESK_ASSIGN_RIGHT", "assign")).toBe("DESK_ASSIGN_RIGHT");
    expect(assignRefusal("DESK_ASSIGN_RIGHT", "take")).toBe("DESK_ASSIGN_RIGHT_THEIRS");
    expect(assignRefusal("DESK_ASSIGN_RIGHT", "team")).toBe("DESK_ASSIGN_RIGHT_THEIRS");
    expect(assignRefusal("DESK_NOT_IN_TEAM", "take")).toBe("DESK_NOT_IN_TEAM");
    for (const code of ["DESK_ASSIGN_RIGHT_THEIRS", "DESK_NO_UPDATE_REACH"]) expect(refusedWhy(code, "refused", t)).toBe(t(`why_code_${code}` as DeskKey));
  });
});

describe("spam, Cc and the ask to confirm", () => {
  const openOne = (port: ReturnType<typeof sampleDeskPort>) => port.data.tickets.find((t) => t.state === "open" && t.mergedInto === null && t.unconfirmedUntil === null && t.teamId === "care" && t.email !== null)!;

  it("takes a ticket marked as spam out of the queue, refuses work on it, and lets it back in", async () => {
    const port = sampleDeskPort();
    const t = openOne(port);
    const before = await port.queue("all", {}, null);
    const me = await port.me();
    expect(ticketActions(await port.ticket(t.code), me)).toContain("spam");
    await port.spam(t.id);
    const marked = await port.ticket(t.code);
    expect(marked.ticket.spamAt).not.toBeNull();
    expect(replyBlock(marked)).toBe("spam");
    expect(ticketActions(marked, me)).toEqual([]);
    expect(marked.events.at(-1)).toMatchObject({ kind: "held", data: { reason: "spam", by: "agent" } });
    const after = await port.queue("all", {}, null);
    expect(after.counts.all).toBe(before.counts.all - 1);
    expect(after.lines.some((l) => l.id === t.id)).toBe(false);
    await expect(port.reply(t.id, { body: "x", version: marked.ticket.threadVersion, then: null, files: [], retryKey: "k-00000003" })).rejects.toMatchObject({ code: "DESK_TICKET_SPAM" });
    await expect(port.note(t.id, "x", [])).rejects.toMatchObject({ code: "DESK_TICKET_SPAM" });
    await expect(port.change(t.id, { kind: "priority", priority: "high" })).rejects.toMatchObject({ code: "DESK_TICKET_SPAM" });
    await expect(port.spam(t.id)).rejects.toMatchObject({ code: "DESK_TICKET_SPAM" });
    await port.notSpam(t.id, true);
    const back = await port.ticket(t.code);
    expect(back.ticket.spamAt).toBeNull();
    expect(back.events.at(-1)).toMatchObject({ kind: "released", data: { reason: "spam", allowed: true } });
    expect((await port.queue("all", {}, null)).counts.all).toBe(before.counts.all);
    await expect(port.notSpam(t.id, false)).rejects.toMatchObject({ code: "DESK_TICKET_NOT_SPAM" });
  });

  it("lets only a person with the release right say a ticket is not spam", async () => {
    const port = sampleDeskPort({ viewer: "maya" });
    const t = openOne(port);
    await port.spam(t.id);
    await expect(port.notSpam(t.id, false)).rejects.toMatchObject({ code: "NO_DESK_RELEASE_ACCESS" });
  });

  it("marks tickets as spam in bulk, refusing one marked already", async () => {
    const port = sampleDeskPort();
    const [a, b] = port.data.tickets.filter((t) => t.state === "open" && t.mergedInto === null && t.teamId === "care");
    await port.spam(a!.id);
    expect(await port.bulk([a!.id, b!.id], { kind: "spam" })).toEqual([
      { ticket: a!.id, outcome: "refused", code: "DESK_TICKET_SPAM" },
      { ticket: b!.id, outcome: "done", code: null },
    ]);
    // Undo: both back in, as Not spam; a person without the release right may not.
    const maya = sampleDeskPort({ viewer: "maya" });
    await maya.spam(a!.id);
    expect(await maya.bulk([a!.id], { kind: "not_spam", always: false })).toEqual([{ ticket: a!.id, outcome: "refused", code: "NO_DESK_RELEASE_ACCESS" }]);
    expect((await port.bulk([a!.id, b!.id], { kind: "not_spam", always: false })).map((o) => o.outcome)).toEqual(["done", "done"]);
    expect(port.data.tickets.filter((t) => t.id === a!.id || t.id === b!.id).map((t) => t.spamAt)).toEqual([null, null]);
  });

  it("adds a Cc at once, refuses the desk's and the customer's own addresses, and takes one off", async () => {
    const port = sampleDeskPort();
    const t = openOne(port);
    await expect(port.cc(t.id, { add: [{ address: "not an address", name: null }], keep: [], remove: [] })).rejects.toMatchObject({ code: "DESK_CC_ADDRESS" });
    await expect(port.cc(t.id, { add: [{ address: "help+x@hearth.example", name: null }], keep: [], remove: [] })).rejects.toMatchObject({ code: "DESK_CC_OWN_ADDRESS" });
    await expect(port.cc(t.id, { add: [{ address: t.email!.toUpperCase(), name: null }], keep: [], remove: [] })).rejects.toMatchObject({ code: "DESK_CC_TICKET_ADDRESS" });
    const people = await port.cc(t.id, { add: [{ address: "office@example.org", name: null }], keep: [], remove: [] });
    expect(people.map((p) => [p.address, p.state])).toEqual([["office@example.org", "kept"]]);
    expect((await port.ticket(t.code)).events.at(-1)).toMatchObject({ kind: "cc", data: { added: 1 } });
    expect(await port.cc(t.id, { add: [], keep: [], remove: [people[0]!.id] })).toEqual([]);
  });

  it("asks a chat's customer to confirm once in ten minutes, and never a confirmed address", async () => {
    const port = sampleDeskPort();
    const chat = port.data.tickets.find((t) => t.code === "HD-3528")!;
    const asked = await port.confirmAsk(chat.id);
    expect(asked.againAt).toBe(port.now() + 10 * 60_000);
    expect((await port.ticket(chat.code)).events.at(-1)).toMatchObject({ kind: "link", data: { by: "confirm-ask" } });
    await expect(port.confirmAsk(chat.id)).rejects.toMatchObject({ code: "DESK_ASKED_JUST_NOW" });
    const confirmed = (await Promise.all(port.data.tickets.filter((t) => t.state === "open" && t.teamId === "care").map((t) => port.ticket(t.code)))).find((v) => v.ticket.addressState === "confirmed")!;
    await expect(port.confirmAsk(confirmed.ticket.id)).rejects.toMatchObject({ code: "DESK_ADDRESS_CONFIRMED" });
  });

  it("refuses a reply to a chat whose address nobody confirmed, and blocks the box the same way", async () => {
    const port = sampleDeskPort();
    const view = await port.ticket("HD-3528");
    expect(replyBlock(view)).toBe("chat");
    // Any address a chat gave that isn't confirmed, not only one marked unverified.
    expect(replyBlock({ ...view, ticket: { ...view.ticket, addressState: null } })).toBe("chat");
    expect(replyBlock({ ...view, ticket: { ...view.ticket, addressState: "confirmed" } })).toBeNull();
    await expect(port.reply(view.ticket.id, { body: "Hello", version: view.ticket.threadVersion, then: "waiting", files: [], cc: [] } as never)).rejects.toMatchObject({ status: 409, code: "DESK_ADDRESS_UNCONFIRMED" });
  });

  it("names every refusal the new verbs can give", () => {
    const t = makeT("en-US");
    for (const code of ["DESK_ADDRESS_UNCONFIRMED", "DESK_CONFIRM_LIMIT", "DESK_CONFIRM_LIMIT_ADDRESS", "DESK_TICKET_SPAM", "DESK_TICKET_NOT_SPAM", "DESK_CC_ADDRESS", "DESK_CC_OWN_ADDRESS", "DESK_CC_TICKET_ADDRESS", "DESK_CC_FULL", "DESK_ADDRESS_CONFIRMED", "DESK_NO_ADDRESS", "DESK_ASKED_JUST_NOW", "DESK_LINK_STOPPED", "DESK_MAIL_UNAVAILABLE", "NO_DESK_RELEASE_ACCESS", "DESK_HELD_DECIDED"])
      expect(t(`why_code_${code}` as DeskKey)).not.toBe(`why_code_${code}`);
  });
});

describe("the filters as the server takes them", () => {
  it("makes a done state its own view and lets an open one narrow the tab", () => {
    expect(askFor("mine", { state: "solved", team: "tech" })).toEqual({ view: "solved", filters: { team: "tech" } });
    expect(askFor("mine", { state: "open" })).toEqual({ view: "mine", filters: { state: "open" } });
  });
});

describe("the desk's words", () => {
  const en = DESK_WORDS["en-US"];
  const plural = Object.keys(en).filter((key) => en[key]!.includes("|"));

  it.each(LOCALE_TAGS)("has every key in %s, with a variant for each plural form", (tag) => {
    const words = DESK_WORDS[tag];
    expect(Object.keys(words).sort()).toEqual(Object.keys(en).sort());
    for (const key of plural) expect(words[key]!.split("|"), `${tag} ${key}`).toHaveLength(pluralOrder(tag).length);
  });

  it("counts in Czech and Arabic by their own rules", () => {
    const cs = makeT("cs-CZ");
    expect(cs("queueSubAll", {}, 1)).toBe("1 otevřený tiket");
    expect(cs("queueSubAll", {}, 3)).toBe("3 otevřené tikety");
    expect(cs("queueSubAll", {}, 5)).toBe("5 otevřených tiketů");
    const ar = makeT("ar-EG");
    expect(ar("queueSubAll", {}, 2)).toBe("تذكرتان مفتوحتان");
    expect(ar("queueSubAll", {}, 11)).toContain("11");
  });

  it("formats the count it puts in a sentence", () => {
    expect(makeT("en-US")("queueSubAll", {}, 1200)).toBe("1,200 open tickets");
    expect(makeT("de-DE")("queueSubAll", {}, 1200)).toBe("1.200 offene Tickets");
  });

  it("names every bulk refusal code, and a ticket that was not run", () => {
    const t = makeT("en-US");
    for (const code of ["DESK_NOT_IN_TEAM", "DESK_MOVE_REFUSED", "DESK_ADDRESS_PENDING", "DESK_ASSIGN_RIGHT", "DESK_NOT_AN_AGENT", "DESK_TICKET_MERGED", "DESK_TICKET_SPAM", "DESK_NO_SUCH_TAG", "NOT_FOUND"])
      expect(refusedWhy(code, "refused", t)).toBe(t(`why_code_${code}` as DeskKey));
    expect(refusedWhy(null, "not_run", t)).toBe(t("why_code_not_run"));
    expect(refusedWhy("SOMETHING_NEW", "refused", t)).toBe(t("why_code_other"));
  });
});

describe("a mail the desk writes by itself", () => {
  it("says it went, or why it did not, and shows the words without the server's note", () => {
    const words = "We got your request.";
    for (const delivery of ["queued", "sent", "accepted"] as const) expect(autoMail({ body: words, delivery })).toEqual({ unsent: null, words });
    expect(autoMail({ body: `Sample data (never sent): ${words}`, delivery: "suppressed" })).toEqual({ unsent: "sample", words });
    expect(autoMail({ body: words, delivery: "suppressed" })).toEqual({ unsent: "stopped", words });
    expect(autoMail({ body: words, delivery: "failed" })).toEqual({ unsent: "failed", words });
  });

  it("has a line for each reason in every language", () => {
    for (const tag of LOCALE_TAGS) {
      const t = makeT(tag);
      const lines = [t("autoSent"), t("autoNotSent"), t("autoSample"), t("mSuppressedHelp"), t("autoNoMail")];
      expect(new Set(lines).size, tag).toBe(5);
    }
  });
});

describe("a ticket's name", () => {
  it("is its own, the erased word once its customer was erased, or no name given", () => {
    const t = makeT("en-US");
    expect(ticketName("Sam Ashworth", true, t)).toBe("Sam Ashworth");
    expect(ticketName(null, true, t)).toBe(t("erasedCustomer"));
    expect(ticketName(null, false, t)).toBe(t("noName"));
  });

  it("reads the erase from the server's stopped link", () => {
    const row = { id: 7, code: "HD-7", subject: "s", state: "open", priority: "normal", created_at: "2026-12-01T10:00:00Z" };
    expect(lineOf({ row: { ...row, link_stopped: 1 }, band: "paused", clock: null }).erased).toBe(true);
    expect(lineOf({ row: { ...row, link_stopped: false }, band: "paused", clock: null }).erased).toBe(false);
    expect(lineOf({ row, band: "paused", clock: null }).erased).toBe(false);
  });
});

describe("a target chip", () => {
  const i18n = makeI18n("en-US", "Europe/London", () => undefined);
  const line = (over: Partial<Line>): Line => ({
    id: "1",
    code: "HD-1",
    subject: "s",
    name: null,
    snippet: "",
    state: "open",
    priority: "normal",
    teamId: null,
    assigneeId: null,
    topicId: null,
    inboxId: null,
    productId: null,
    source: "email",
    addressState: "confirmed",
    createdAt: "2026-11-17T08:00:00.000Z",
    updatedAt: null,
    unconfirmedUntil: null,
    erased: false,
    band: "ok",
    clock: null,
    ...over,
  });
  const clock = (over: Partial<NonNullable<Line["clock"]>>): NonNullable<Line["clock"]> => ({
    name: "first",
    band: "ok",
    left: 90,
    target: 240,
    dueAt: "2026-11-17T12:10:00.000Z",
    basis: "business",
    noHours: false,
    ...over,
  });

  it("says a chat nobody asked to confirm has no clock yet", () => {
    expect(chipOf(line({ source: "chat", addressState: "unverified" }), i18n).label).toBe(makeT("en-US")("chipNotAsked"));
    expect(chipOf(line({}), i18n).label).toBe(makeT("en-US")("chipNone"));
  });

  it("reads a missed, a running, a paused and a calendar clock", () => {
    expect(chipOf(line({ clock: clock({ band: "missed", left: -130 }) }), i18n)).toMatchObject({ tone: "danger", label: "Missed by 2 h 10 min" });
    expect(chipOf(line({ clock: clock({ band: "at_risk", left: 6 }) }), i18n)).toMatchObject({ tone: "warn", label: "6 min left" });
    expect(chipOf(line({ clock: clock({ band: "paused" }) }), i18n)).toMatchObject({ icon: "paused" });
    expect(chipOf(line({ clock: clock({ basis: "calendar", dueAt: "2026-12-17T10:00:00.000Z" }) }), i18n).label).toContain("Dec");
  });
});

describe("a person's tile", () => {
  it("takes two initials and a tint from the palette", () => {
    expect(initialsOf("Tunde Adeyemi")).toBe("TA");
    expect(initialsOf("Mei Lin Zhou")).toBe("MZ");
    expect(tintOf(TINTS + 2)).toBe(2);
  });
});
