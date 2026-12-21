import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { DESK_SETUP_FILE, deskSetupText } from "../../scripts/write-sample.ts";
import { REPORTS, TEAMS_90 } from "../sample/expected-figures.ts";
import { explainDays, pausedSpans } from "./clock-explain.ts";
import { DeskError } from "./port.ts";
import { sampleSetupPort, windowOf } from "./setup-sample.ts";
import { reportOf, ruleOf, settingsOf, staffSetupPort } from "./setup-staff.ts";
import type { StaffDeskConfig } from "./staff-port.ts";

const NOW = Date.parse("2026-11-17T10:40:00.000Z");

describe("the sample's setup", () => {
  it("is the file the bundle makes", () => {
    expect(readFileSync(DESK_SETUP_FILE, "utf8")).toBe(deskSetupText());
  });

  // The comp's figures, less the one request still waiting to be confirmed, which the server counts in none.
  it("counts the reports as the server does, to the comp's figures", async () => {
    const port = sampleSetupPort({ viewer: "niamh" });
    const month = windowOf(NOW, 30);
    const r = await port.report(month.from, month.to);
    expect([r.figures.created, r.figures.solved]).toEqual([REPORTS[30].created, REPORTS[30].solved]);
    expect(r.figures.firstReply).toEqual({ count: 151, met: 139, metPct: 92, medianMinutes: 75 });
    expect(r.figures.resolution).toEqual({ count: 129, met: 122, metPct: 95, medianMinutes: 526 });
    expect(r.figures.rating).toEqual({ answers: 13, shown: true, pct: 77 });
    expect(r.byTopic.slice(0, 5).map((x) => [x.name, x.count])).toEqual([
      ["Device trouble", 43],
      ["Connectivity", 34],
      ["Setup", 22],
      ["Order", 16],
      ["Warranty", 12],
    ]);
    // The eight weeks before the window's end, whatever its length, as the server gives them.
    expect(r.weeks).toHaveLength(8);
    expect(r.weeks.at(-1)?.to).toBe(month.to);
    const week = windowOf(NOW, 7);
    const w = await port.report(week.from, week.to);
    expect([w.figures.created, w.figures.solved, w.figures.firstReply.medianMinutes, w.figures.rating.shown, w.figures.rating.answers]).toEqual([REPORTS[7].created, 43, 71, false, 2]);
    const quarter = windowOf(NOW, 90);
    const q = await port.report(quarter.from, quarter.to);
    expect([q.figures.created, q.figures.solved]).toEqual([REPORTS[90].created, REPORTS[90].solved]);
    expect(q.byTeam.map((b) => [b.name, b.created, b.solved])).toEqual(TEAMS_90.map(([name, created, solved]) => [name, created, solved]));
    // Off by default: no person's count until the desk admin turns it on.
    expect(r.workload).toBeNull();
  });

  it("works a clock out day by day, closed days and the weekend at 0", async () => {
    const c = await sampleSetupPort({ viewer: "niamh" }).explainClock("HD-3459", "first");
    expect(c?.days.map((d) => [d.day, d.counted.join(", "), d.minutes, d.closedName])).toEqual([
      ["2026-11-06", "16:00–17:30", 90, null],
      ["2026-11-07", "09:00–13:00", 240, null],
      ["2026-11-08", "", 0, null],
      ["2026-11-09", "", 0, "Hearth team day"],
      ["2026-11-10", "08:30–10:20", 110, null],
    ]);
    expect([c?.used, c?.target, c?.outcome]).toEqual([440, 480, "met"]);
  });

  it("tests the rules on a ticket as if new, every matching rule in order", async () => {
    const port = sampleSetupPort({ viewer: "niamh" });
    const t = await port.testRules("hd-3537");
    expect([t?.team, t?.priority, t?.matched]).toEqual(["tech", "urgent", ["1", "2", "5"]]);
    expect(await port.testRules("HD-9999")).toBeNull();
  });

  it("holds the server's rules: release for held mail, always-allow on spam only, setup for the desk admin", async () => {
    const agent = sampleSetupPort({ viewer: "farah" });
    await expect(agent.held()).rejects.toMatchObject({ status: 403 });
    const lead = sampleSetupPort({ viewer: "tunde" });
    const held = await lead.held();
    expect(held.count).toBe(held.lines.length);
    const notSpam = held.lines.find((h) => h.reason !== "spam")!;
    await expect(lead.release(notSpam.id, { as: "message", always: true })).rejects.toBeInstanceOf(DeskError);
    // A different sender's mail is the customer's only when the person says so.
    const other = held.lines.find((h) => h.reason === "different-sender")!;
    await expect(lead.release(other.id, { as: "message" })).rejects.toMatchObject({ status: 409, code: "DESK_HELD_CONFIRM" });
    expect((await lead.release(other.id, { as: "note" })).as).toBe("note");
    await expect(lead.saveTargets([])).rejects.toMatchObject({ status: 403 });
    expect((await lead.held()).count).toBe(held.count - 1);
  });

  it("takes the paused spans out, and never pauses a data-protection request", () => {
    const at = (s: string) => Date.parse(s);
    const paused = pausedSpans([
      { kind: "state", from: "open", to: "waiting", at: at("2026-11-02T10:00:00Z") },
      { kind: "state", from: "waiting", to: "open", at: at("2026-11-02T12:00:00Z") },
      { kind: "assigned", from: null, to: null, at: at("2026-11-02T13:00:00Z") },
    ]);
    expect(paused).toEqual([[at("2026-11-02T10:00:00Z"), at("2026-11-02T12:00:00Z")]]);
    const calendar = { zone: "UTC", spans: ["mon", "tue", "wed", "thu", "fri"].map((weekday) => ({ weekday, starts: "09:00", ends: "17:00" })), closed: [] };
    const run = (p: typeof paused) => explainDays(calendar, { basis: "business", startedAt: at("2026-11-02T09:00:00Z"), stoppedAt: at("2026-11-02T17:00:00Z"), paused: p }, NOW);
    expect(run(paused).used).toBe(360);
    expect(run(paused).days[0]?.counted).toEqual(["09:00–10:00", "12:00–17:00"]);
    expect(run([]).used).toBe(480);
    expect(explainDays(calendar, { basis: "calendar", startedAt: at("2026-11-07T00:00:00Z"), stoppedAt: at("2026-11-08T12:00:00Z"), paused: [] }, NOW).used).toBe(36 * 60);
  });
});

describe("the sample's held mail, as the server shows it", () => {
  it("lists a mail on a ticket to whoever reaches the ticket, and one on none to whoever reaches its inbox", async () => {
    const ids = async (viewer: string) => (await sampleSetupPort({ viewer }).held()).lines.map((l) => l.id).sort();
    expect(await ids("niamh")).toEqual(["h-1", "h-2", "h-3", "h-5"]);
    // Tunde leads both teams, and reads the Support inbox's tickets.
    expect(await ids("tunde")).toEqual(["h-1", "h-2", "h-3", "h-5"]);
    await expect(sampleSetupPort({ viewer: "farah" }).held()).rejects.toMatchObject({ status: 403 });
  });

  it("asks to confirm whenever the sender isn't the ticket's, whatever it was held for", async () => {
    const port = sampleSetupPort({ viewer: "niamh" });
    // Held for its sender check, from the ticket's own address: no question.
    expect(await port.release("h-2", { as: "message" })).toMatchObject({ ticketId: "HD-3500", as: "message" });
    await expect(port.release("h-1", { as: "message" })).rejects.toMatchObject({ status: 409, code: "DESK_HELD_CONFIRM" });
    expect(await port.release("h-1", { as: "message", confirm: true })).toMatchObject({ ticketId: "HD-3493", as: "message" });
    expect(await port.release("h-5", { as: "note" })).toMatchObject({ as: "note" });
  });
});

describe("the staff port's setup", () => {
  const config: StaffDeskConfig = { connectionId: "c1", tables: { tickets: "hd_tickets" }, user: { id: "u1", name: "Niamh" }, csrfToken: "tok", roles: [], timezone: null, appName: null, locale: null };
  const reply = (status: number, body: unknown) => new Response(body === null ? null : JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

  it("sends the release with the CSRF token, and reads the server's refusal reason", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetchImpl = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return url.includes("/release") ? reply(200, { data: { ticketId: "7", messageId: null, noteId: "3", created: false, as: "note", allowed: false } }) : reply(422, { error: { code: "VALIDATION_FAILED", message: "", details: { reason: "DESK_ALWAYS_SPAM_ONLY" } } });
    }) as unknown as typeof fetch;
    const port = staffSetupPort(config, fetchImpl, async () => null);
    expect(await port.release("4", { as: "message" })).toEqual({ ticketId: "7", created: false, as: "note", allowed: false });
    expect(calls[0]?.url).toBe("/api/v1/desk/c1/hd_tickets/held/4/release");
    expect(new Headers(calls[0]?.init.headers).get("x-adminium-csrf")).toBe("tok");
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual({ as: "message", confirm: false, always: false });
    await expect(port.block("4")).rejects.toMatchObject({ status: 422, code: "DESK_ALWAYS_SPAM_ONLY" });
  });

  it("keeps a refusal's details, so a day's cap on confirm mails says whose it is", async () => {
    const fetchImpl = (async () => reply(429, { error: { code: "DESK_CONFIRM_LIMIT", message: "", details: { per: "address" } } })) as unknown as typeof fetch;
    await expect(staffSetupPort(config, fetchImpl, async () => null).block("4")).rejects.toMatchObject({ status: 429, code: "DESK_CONFIRM_LIMIT", details: { per: "address" } });
  });

  it("knows Holiday calendars from the staff config's add-ons", async () => {
    const never = (async () => reply(500, null)) as unknown as typeof fetch;
    expect(await staffSetupPort(config, never, async () => ({ addOns: { "holiday-calendars": { tables: {} } } })).holidayCalendars()).toBe(true);
    expect(await staffSetupPort(config, never, async () => ({ addOns: {} })).holidayCalendars()).toBe(false);
  });

  it("reads rule, settings and report rows the server sends", () => {
    expect(ruleOf({ id: 3, name: "R", position: 2, active: 0, when_match: '[{"field":"topic","op":"is","value":5}]', then_team_id: 2, then_priority: "high" })).toMatchObject({ id: "3", active: false, when: [{ field: "topic", op: "is", value: "5" }], team: "2", priority: "high", spread: false });
    const s = settingsOf({ id: 1, desk_name: "Support", state_names: '{"on_hold":"Parked","bogus":"x"}', look: null, announcements: { "de-DE": { text: "Hallo" } } });
    expect([s.stateNames, s.look.look, s.look.announcements["de-DE"]?.text, s.statusOn, s.kbOn]).toEqual([{ on_hold: "Parked" }, "hearth", "Hallo", false, true]);
    expect(reportOf({ figures: { created: 2, rating: { answers: 1, shown: false, pct: null } }, workload: null }).figures.rating).toEqual({ answers: 1, shown: false, pct: null });
  });
});

describe("a clock's working-out", () => {
  it("is refused for a ticket the reader does not reach", async () => {
    expect(await sampleSetupPort({ viewer: "farah" }).explainClock("HD-3459", "first")).toBeNull();
    expect((await sampleSetupPort({ viewer: "niamh" }).explainClock("HD-3459", "first"))?.used).toBe(440);
  });

  it("lists no pause from after the clock stopped", async () => {
    const c = await sampleSetupPort({ viewer: "niamh" }).explainClock("HD-3459", "first");
    const stopped = Date.parse(c?.stoppedAt ?? "");
    expect(c?.paused.every((p) => Date.parse(p.from) < stopped)).toBe(true);
  });
});
