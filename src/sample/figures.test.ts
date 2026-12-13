/**
 * The sample's figures, read through the engine's own desk core.
 *
 * The plan's sample generator states Hearth's figures (its `figures.md`): the
 * Reports of 7, 30 and 90 days, the split by team, the live clocks and each
 * person's queue. Here the rows this app ships are read the way the server
 * reads them (`desk/figures.ts`, `desk/queue.ts`) and worked out with the
 * vendored core, so the numbers a fresh install shows are those figures.
 *
 * ONE RULE MOVES THEM, AND THE TEST SAYS BY HOW MUCH. A guest's request still
 * waiting for its sender to confirm their address is in no figure and in no
 * view but "Waiting to confirm" (the desk's rule for unconfirmed requests).
 * The generator counts it. Hearth has one, HH-3535 (Technical, unassigned,
 * new, made on Tue 17 Nov 09:22), so every count it is in is one lower here.
 */
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import * as desk from "../desk-core/index.ts";
import { hearthCalendar } from "./clocks.ts";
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
  // created · solved · first reply median, met, of · next met, of · resolution median, met, of · all met, of · rating answers, shown share
  const FIGURES = {
    7: { created: 60, solved: 43, first: [71, 48, 54], next: [85, 88], resolution: [480, 41, 42], all: [175, 185], rating: [2, null] },
    30: { created: 160, solved: 131, first: [75, 139, 151], next: [256, 267], resolution: [526, 122, 129], all: [519, 549], rating: [13, 77] },
    90: { created: 419, solved: 374, first: [80, 364, 408], next: [714, 759], resolution: [462, 346, 368], all: [1430, 1541], rating: [41, 80] },
  } as const;
  /** HH-3535 came in on 17 Nov, inside every window, and is in no figure. */
  const UNCONFIRMED_IN_WINDOW = 1;

  for (const days of [7, 30, 90] as const) {
    it(`gives the ${String(days)} days' figures, without the request waiting to be confirmed`, () => {
      const part = desk.reportPart(facts, window(days));
      const f = FIGURES[days];
      expect({
        created: part.created,
        solved: part.solved,
        first: [part.firstReply.medianMinutes, part.firstReply.met, part.firstReply.count],
        next: [part.nextReply.met, part.nextReply.count],
        resolution: [part.resolution.medianMinutes, part.resolution.met, part.resolution.count],
        all: [part.targetsMet.met, part.targetsMet.of],
        rating: [part.rating.answers, part.rating.pct],
      }).toEqual({ ...f, created: f.created - UNCONFIRMED_IN_WINDOW });
    });
  }

  it("splits 90 days by team, each team big enough for its own row", () => {
    const members = WORLD["TEAM_MEMBERS"] as Row[];
    const teams = (WORLD["TEAMS"] as Row[]).map((t) => ({ id: String(t["id"]), name: String(t["name"]), active: members.filter((m) => m["team"] === t["id"]).length }));
    const split = desk.byTeam(facts, teams, window(90)).map((t) => [t.name, t.created, t.solved, t.firstReply.metPct, t.resolution.metPct, t.rating.pct, t.rating.answers]);
    // figures.md: Customer care 169 · 154 · 89% · 93% · 72% of 18; Technical 250 · 220 · 90% · 95% · 87% of 23 (HH-3535 is Technical's).
    expect(split).toEqual([
      ["Customer care", 169, 154, 89, 93, 72, 18],
      ["Technical", 250 - 1, 220, 90, 95, 87, 23],
    ]);
  });

  it("lists the top topics of 90 days", () => {
    const names = new Map((WORLD["TOPICS"] as Row[]).map((t) => [String(t["id"]), String(t["name"])]));
    const top = desk.byTopic(facts.tickets, window(90), (id) => names.get(id) ?? id).slice(0, 5).map((t) => `${names.get(t.topic)!} ${String(t.count)}`);
    // figures.md: Device trouble 116 · Connectivity 81 · Setup 56 · Order 37 · Warranty 36. HH-3535 is a device trouble.
    expect(byCode.get("HH-3535")!.topic).toBe("device");
    expect(top).toEqual([`Device trouble ${String(116 - 1)}`, "Connectivity 81", "Setup 56", "Order 37", "Warranty 36"]);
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

  it("bands the live clocks as figures.md does: ok 13 · at risk 5 · missed 9 · paused 18, one of them waiting to be confirmed", () => {
    const all = tickets.filter(open);
    const count = (name: keyof typeof BAND) => all.filter((t) => !t.unconfirmed && band(t) === name).length;
    expect([count("ok"), count("at_risk"), count("missed"), count("paused"), all.filter((t) => t.unconfirmed).length]).toEqual([13, 5, 9, 17, 1]);
  });

  it("counts each person's views, the request waiting to be confirmed only under its own view", () => {
    // figures.md (all · mine · unassigned · at risk · missed), which counts HH-3535 for the Technical team's people.
    const FIGURES: Record<string, [number, number, number, number, number]> = {
      maya: [15, 8, 0, 3, 3],
      ingrid: [15, 7, 0, 3, 3],
      tunde: [45, 1, 3, 5, 9],
      rafael: [30, 19, 3, 2, 6],
      mei: [30, 7, 3, 2, 6],
      farah: [0, 0, 0, 0, 0],
      niamh: [45, 0, 3, 5, 9],
    };
    for (const [person, [all, mine, unassigned, atRisk, missed]] of Object.entries(FIGURES)) {
      const rows = queue(person);
      const listed = rows.filter((t) => !t.unconfirmed);
      const waiting = rows.length - listed.length;
      expect(
        [listed.length, listed.filter((t) => t.assignee === person).length, listed.filter((t) => t.assignee === null).length, listed.filter((t) => band(t) === "at_risk").length, listed.filter((t) => band(t) === "missed").length, waiting],
        person,
      ).toEqual([all - waiting, mine, unassigned - waiting, atRisk, missed, waiting]);
    }
    expect(queue("rafael").filter((t) => t.unconfirmed).map((t) => t.code)).toEqual(["HH-3535"]);
    expect(queue("maya").filter((t) => t.unconfirmed)).toEqual([]);
  });

  it("puts the missed first and HH-3537, about to miss its first reply at 10:46, first of those at risk", () => {
    const rows = queue("niamh").filter((t) => !t.unconfirmed);
    const bands = rows.map((t) => BAND[band(t)]);
    expect(bands).toEqual([...bands].sort((a, b) => a - b));
    expect(rows.filter((t) => band(t) === "at_risk")[0]!.code).toBe("HH-3537");
    expect(new Date(byCode.get("HH-3537")!.stamps.dueAt!).toISOString()).toBe("2026-11-17T10:46:00.000Z");
    expect(band(byCode.get("HH-3527")!)).toBe("missed");
  });
});
