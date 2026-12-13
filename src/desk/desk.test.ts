/**
 * The desk's logic without a browser: the sample port keeps the server's
 * rules (who sees what, the order, whole counts, a bulk change's refusals),
 * the queue's words count in every language, a target chip reads its clock,
 * and the sample file is the one the world makes.
 */
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { DESK_SAMPLE_FILE, deskSampleText } from "../../scripts/write-sample.ts";
import { LOCALE_TAGS } from "../i18n/locales.ts";
import { DESK_WORDS, makeI18n, makeT, pluralOrder, type DeskKey } from "./i18n.tsx";
import { askFor, type Line } from "./port.ts";
import { sampleDeskPort } from "./sample-port.ts";
import { initialsOf, tintOf, TINTS } from "./tiles.ts";
import { chipOf, refusedWhy } from "./words.ts";

describe("the sample desk", () => {
  it("lists Tunde's queue as the server orders it: missed first, then by what is due", async () => {
    const port = sampleDeskPort();
    const page = await port.queue("all", {}, null);
    expect(page.lines.slice(0, 4).map((l) => l.code)).toEqual(["HH-3452", "HH-3514", "HH-3515", "HH-3527"]);
    const bands = page.lines.map((l) => l.band);
    const rank = { missed: 0, at_risk: 1, ok: 2, paused: 3 } as const;
    expect(bands.map((b) => rank[b])).toEqual([...bands.map((b) => rank[b])].sort((a, b) => a - b));
    expect(page.counts).toMatchObject({ all: 44, mine: 1, unassigned: 2, at_risk: 5, missed: 9, unconfirmed: 1 });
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
    expect(unassigned.lines.map((l) => l.code)).not.toContain("HH-3535");
    const waiting = await port.queue("unconfirmed", {}, null);
    expect(waiting.lines.map((l) => l.code)).toEqual(["HH-3535"]);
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

  it("gives an agent without the assign right only themselves to hand a ticket to", async () => {
    const maya = sampleDeskPort({ viewer: "maya" });
    const me = await maya.me();
    expect(me.rights.assign).toBe(false);
    const line = (await maya.queue("all", {}, null)).lines.find((l) => l.teamId === "care" && l.assigneeId !== me.agentId)!;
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
    for (const code of ["DESK_NOT_IN_TEAM", "DESK_MOVE_REFUSED", "DESK_ADDRESS_PENDING", "DESK_ASSIGN_RIGHT", "DESK_NOT_AN_AGENT", "DESK_TICKET_MERGED", "DESK_NO_SUCH_TAG", "NOT_FOUND"])
      expect(refusedWhy(code, "refused", t)).toBe(t(`why_code_${code}` as DeskKey));
    expect(refusedWhy(null, "not_run", t)).toBe(t("why_code_not_run"));
    expect(refusedWhy("SOMETHING_NEW", "refused", t)).toBe(t("why_code_other"));
  });
});

describe("a target chip", () => {
  const i18n = makeI18n("en-US", "Europe/London", () => undefined);
  const line = (over: Partial<Line>): Line => ({
    id: "1",
    code: "HH-1",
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
