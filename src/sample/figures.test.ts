/**
 * The sample's figures, read through the engine's own desk core.
 *
 * The plan's sample generator states Hearth's figures (its `figures.md`): the
 * Reports of 7, 30 and 90 days, the split by team, the live clocks and each
 * person's queue. Here the rows this app ships are read the way the server
 * reads them (`desk/figures.ts`, `desk/queue.ts`) and worked out with the
 * vendored core, so the numbers a fresh install shows are those figures.
 *
 * One rule of the desk's moves a few of them by one: a guest's request
 * still waiting to be confirmed is in no figure (`expected-figures.ts`).
 */
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import * as desk from "../desk-core/index.ts";
import { hearthCalendar } from "./clocks.ts";
import { FIRST_AT_RISK, LIVE, QUEUES, REPORTS, TEAMS_90, TOPICS_90, UNCONFIRMED } from "./expected-figures.ts";
import { WORLD, instantOf, sampleBundle } from "./hearth.ts";

type Row = Record<string, unknown>;
const bundle = sampleBundle();
const rows = (ref: string) => bundle.tables.find((t) => t.ref === ref)?.rows ?? [];
const label = (value: unknown, kind: string) => {
  const target = (value as { "@ref"?: string } | null)?.["@ref"];
  return typeof target === "string" && target.startsWith(`${kind}:`) ? target.slice(kind.length + 1) : null;
};
const at = (value: unknown) => (typeof value === "string" ? Date.parse(value) : null);

const { calendar, now } = hearthCalendar(WORLD, instantOf);
const DAY = 86_400_000;
const window = (days: number) => ({ from: now - days * DAY, to: now });

const tickets = rows("tickets").map((t) => ({
  code: String(t["code"]),
  team: label(t["team_id"], "team"),
  topic: label(t["topic_id"], "topic"),
  state: String(t["state"]),
  assignee: label(t["assignee_id"], "agent"),
  priorityRank: Number(t["priority_rank"]),
  createdAt: at(t["created_at"])!,
  merged: t["merged_into"] !== null && t["merged_into"] !== undefined,
  unconfirmed: t["unconfirmed_until"] !== null && t["unconfirmed_until"] !== undefined,
  stamps: { riskAt: at(t["sla_risk_at"]), missAt: at(t["sla_miss_at"]), dueAt: at(t["sla_due_at"]), running: t["sla_running"] === true },
}));
const byCode = new Map(tickets.map((t) => [t.code, t]));
/** What the server counts: neither merged away nor waiting for its sender to confirm. */
const counted = tickets.filter((t) => !t.merged && !t.unconfirmed);
const countedCodes = new Set(counted.map((t) => t.code));

const clockRows = rows("ticket_clocks");
const roundOf = (r: Row): desk.DeskClockRound => ({
  basis: r["basis"] as desk.DeskClockBasis,
  target: Number(r["target_min"]),
  used: Number(r["used_min"]),
  runningSince: at(r["running_since"]),
  missAt: at(r["miss_at"]),
  stoppedAt: at(r["stopped_at"]),
  outcome: r["outcome"] === "running" ? null : (r["outcome"] as desk.DeskClockOutcome),
});
const facts = {
  tickets: counted.map((t) => ({ id: t.code, team: t.team, topic: t.topic, createdAt: t.createdAt })),
  rounds: clockRows
    .filter((r) => countedCodes.has(label(r["ticket_id"], "ticket")!))
    .map((r) => ({
      ticket: label(r["ticket_id"], "ticket")!,
      team: label(r["team_id"], "team"),
      name: r["name"] as "first" | "next" | "resolution",
      basis: r["basis"] as desk.DeskClockBasis,
      target: Number(r["target_min"]),
      used: Number(r["used_min"]),
      stoppedAt: at(r["stopped_at"]),
      outcome: r["outcome"] as "running" | "met" | "missed" | "void",
    })),
  ratings: rows("ticket_ratings")
    .filter((r) => countedCodes.has(label(r["ticket_id"], "ticket")!))
    .map((r) => ({ ticket: label(r["ticket_id"], "ticket")!, score: r["score"] as "good" | "bad", at: at(r["answered_at"])! })),
};

const PRODUCT = process.env.ADMINIUM_REPO || fileURLToPath(new URL("../../../adminium", import.meta.url));
const HAS_PRODUCT = existsSync(join(PRODUCT, "packages", "manifest", "src", "desk"));

describe("the vendored desk core is the product's", () => {
  it.skipIf(!HAS_PRODUCT && process.env.ADMINIUM_REQUIRE_VALIDATOR !== "true")("matches packages/manifest/src/desk: run `node scripts/sync-desk-core.mjs` after it moves", () => {
    const script = fileURLToPath(new URL("../../scripts/sync-desk-core.mjs", import.meta.url));
    expect(() => execFileSync(process.execPath, [script, "--check"], { env: { ...process.env, ADMINIUM_REPO: PRODUCT }, stdio: "pipe" })).not.toThrow();
  });
});

describe("the clocks are written as the door keeps them", () => {
  it("gives every ticket the stamps of its own live rounds", () => {
    const live = new Map<string, desk.DeskClockRound[]>();
    for (const r of clockRows) (live.get(label(r["ticket_id"], "ticket")!) ?? live.set(label(r["ticket_id"], "ticket")!, []).get(label(r["ticket_id"], "ticket")!)!).push(roundOf(r));
    const wrong = tickets.filter((t) => JSON.stringify(t.stamps) !== JSON.stringify(desk.ticketStamps(calendar, live.get(t.code) ?? []))).map((t) => t.code);
    expect(wrong).toEqual([]);
  });

  it("starts no clock for a merged ticket or one waiting for its sender, and writes instants as UTC", () => {
    const codes = new Set(clockRows.map((r) => label(r["ticket_id"], "ticket")));
    expect(tickets.filter((t) => (t.merged || t.unconfirmed) && codes.has(t.code)).map((t) => t.code)).toEqual([]);
    const instants = clockRows.flatMap((r) => ["started_at", "running_since", "miss_at", "stopped_at"].map((key) => r[key]).filter((v) => v !== null));
    expect(instants.filter((v) => typeof v !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:00\.000Z$/.test(v))).toEqual([]);
  });

  it("keeps a stopped round's outcome to the minutes it used, and holds no round twice", () => {
    const bad = clockRows.filter((r) => r["stopped_at"] !== null && r["outcome"] !== (Number(r["used_min"]) > Number(r["target_min"]) ? "missed" : "met"));
    expect(bad).toEqual([]);
    const keys = clockRows.map((r) => `${label(r["ticket_id"], "ticket")}|${String(r["name"])}|${String(r["round"])}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("counts a weekend and the closed day out of HH-3459's first reply: 440 of 480 working minutes", () => {
    const first = clockRows.find((r) => label(r["ticket_id"], "ticket") === "HH-3459" && r["name"] === "first")!;
    expect([first["used_min"], first["target_min"], first["outcome"]]).toEqual([440, 480, "met"]);
  });
});

describe("Reports, as figures.md states them", () => {
  for (const days of [7, 30, 90] as const) {
    it(`gives the ${String(days)} days' figures, without the request waiting to be confirmed`, () => {
      const part = desk.reportPart(facts, window(days));
      expect({
        created: part.created,
        solved: part.solved,
        first: [part.firstReply.medianMinutes, part.firstReply.met, part.firstReply.count],
        next: [part.nextReply.met, part.nextReply.count],
        resolution: [part.resolution.medianMinutes, part.resolution.met, part.resolution.count],
        all: [part.targetsMet.met, part.targetsMet.of],
        rating: [part.rating.answers, part.rating.pct],
      }).toEqual(REPORTS[days]);
    });
  }

  it("splits 90 days by team, each team big enough for its own row", () => {
    const members = WORLD["TEAM_MEMBERS"] as Row[];
    const teams = (WORLD["TEAMS"] as Row[]).map((t) => ({ id: String(t["id"]), name: String(t["name"]), active: members.filter((m) => m["team"] === t["id"]).length }));
    const split = desk.byTeam(facts, teams, window(90)).map((t) => [t.name, t.created, t.solved, t.firstReply.metPct, t.resolution.metPct, t.rating.pct, t.rating.answers]);
    expect(split).toEqual(TEAMS_90);
  });

  it("lists the top topics of 90 days", () => {
    const names = new Map((WORLD["TOPICS"] as Row[]).map((t) => [String(t["id"]), String(t["name"])]));
    const top = desk.byTopic(facts.tickets, window(90), (id) => names.get(id) ?? id).slice(0, 5).map((t) => [names.get(t.topic)!, t.count]);
    expect(top).toEqual(TOPICS_90);
  });

  it("leaves out exactly the one request waiting to be confirmed", () => {
    expect(tickets.filter((t) => t.unconfirmed).map((t) => [t.code, t.team, t.topic])).toEqual([[UNCONFIRMED.code, UNCONFIRMED.team, UNCONFIRMED.topic]]);
  });
});

describe("the queue, as the server reads it", () => {
  const open = (t: (typeof tickets)[number]) => !t.merged && t.state !== "solved" && t.state !== "closed";
  const band = (t: (typeof tickets)[number]) => desk.bandOf(t.stamps, now);
  const BAND = { missed: 0, at_risk: 1, ok: 2, paused: 3 } as const;
  const staff = WORLD["STAFF"] as Row[];
  /** A person's queue: the open tickets of their teams, banded and sorted by the server's order. */
  const queue = (person: string) => {
    const teams = (staff.find((s) => s["id"] === person)!["teams"] as string[]) ?? [];
    return tickets
      .filter((t) => open(t) && t.team !== null && teams.includes(t.team))
      .sort((a, b) => BAND[band(a)] - BAND[band(b)] || (a.stamps.dueAt ?? Infinity) - (b.stamps.dueAt ?? Infinity) || a.priorityRank - b.priorityRank || a.createdAt - b.createdAt || (a.code < b.code ? -1 : 1));
  };

  it("bands the live clocks, the request waiting to be confirmed in none of them", () => {
    const all = tickets.filter(open);
    const count = (name: keyof typeof BAND) => all.filter((t) => !t.unconfirmed && band(t) === name).length;
    expect({ ok: count("ok"), at_risk: count("at_risk"), missed: count("missed"), paused: count("paused"), unconfirmed: all.filter((t) => t.unconfirmed).length }).toEqual(LIVE);
  });

  it("counts each person's views, the request waiting to be confirmed only under its own view", () => {
    for (const [person, figures] of Object.entries(QUEUES)) {
      const rows = queue(person);
      const listed = rows.filter((t) => !t.unconfirmed);
      expect(
        [listed.length, listed.filter((t) => t.assignee === person).length, listed.filter((t) => t.assignee === null).length, listed.filter((t) => band(t) === "at_risk").length, listed.filter((t) => band(t) === "missed").length, rows.length - listed.length],
        person,
      ).toEqual(figures);
    }
  });

  it("puts the missed first and HH-3537, about to miss its first reply at 10:46, first of those at risk", () => {
    const rows = queue("niamh").filter((t) => !t.unconfirmed);
    const bands = rows.map((t) => BAND[band(t)]);
    expect(bands).toEqual([...bands].sort((a, b) => a - b));
    const first = rows.find((t) => band(t) === "at_risk")!;
    expect([first.code, new Date(first.stamps.dueAt!).toISOString()]).toEqual([FIRST_AT_RISK.code, FIRST_AT_RISK.dueAt]);
    expect(band(byCode.get("HH-3527")!)).toBe("missed");
  });
});
