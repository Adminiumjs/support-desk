/**
 * Hearth's figures as a fresh install shows them, at the story's moment
 * (Tue 17 Nov 2026, 10:40 in Bristol).
 *
 * They are the plan's sample generator's figures (its `figures.md`), with
 * one rule of the desk's applied that the generator does not: a guest's
 * request still waiting for its sender to confirm their address is in no
 * figure and in no view but "Waiting to confirm". Hearth has one, HD-3535
 * (Technical, Device trouble, unassigned, new, made Tue 17 Nov 09:22), so
 * each count it would be in is one lower than the generator's, as written
 * below. `figures.test.ts` reads the sample through the engine's own desk
 * core to these; the desk contract reads them from a running server.
 */

/** The one request waiting to be confirmed, and how much it moves a count it is in. */
export const UNCONFIRMED = { code: "HD-3535", team: "tech", topic: "device" } as const;
const OUT = 1;

export interface ReportFigures {
  created: number;
  solved: number;
  /** Lower median minutes, met, of. */
  first: readonly [number, number, number];
  /** Met, of. */
  next: readonly [number, number];
  /** Lower median minutes, met, of. */
  resolution: readonly [number, number, number];
  /** Met, of: every round stopped in the window. */
  all: readonly [number, number];
  /** Answers, and the share of yes (null under ten answers). */
  rating: readonly [number, number | null];
}

/** Reports over the last 7, 30 and 90 days. */
export const REPORTS: Readonly<Record<7 | 30 | 90, ReportFigures>> = {
  7: { created: 60 - OUT, solved: 43, first: [71, 48, 54], next: [85, 88], resolution: [480, 41, 42], all: [175, 185], rating: [2, null] },
  30: { created: 160 - OUT, solved: 131, first: [75, 139, 151], next: [256, 267], resolution: [526, 122, 129], all: [519, 549], rating: [13, 77] },
  90: { created: 419 - OUT, solved: 374, first: [80, 364, 408], next: [714, 759], resolution: [462, 346, 368], all: [1430, 1541], rating: [41, 80] },
};

/** Ninety days by team: created, solved, first replies met %, resolutions met %, rating %, answers. */
export const TEAMS_90 = [
  ["Customer care", 169, 154, 89, 93, 72, 18],
  ["Technical", 250 - OUT, 220, 90, 95, 87, 23],
] as const;

/** The top five topics of ninety days, with their tickets. */
export const TOPICS_90 = [
  ["Device trouble", 116 - OUT],
  ["Connectivity", 81],
  ["Setup", 56],
  ["Order", 37],
  ["Warranty", 36],
] as const;

/** The open tickets by band, and the one waiting to be confirmed, which is in none. */
export const LIVE = { ok: 13, at_risk: 5, missed: 9, paused: 18 - OUT, unconfirmed: OUT } as const;

/**
 * Each person's views: all, mine, unassigned, at risk, missed, and the
 * requests waiting to be confirmed. Only the Technical team's people reach
 * HD-3535.
 */
export const QUEUES: Readonly<Record<string, readonly [number, number, number, number, number, number]>> = {
  maya: [15, 8, 0, 3, 3, 0],
  ingrid: [15, 7, 0, 3, 3, 0],
  tunde: [45 - OUT, 1, 3 - OUT, 5, 9, OUT],
  rafael: [30 - OUT, 19, 3 - OUT, 2, 6, OUT],
  mei: [30 - OUT, 7, 3 - OUT, 2, 6, OUT],
  farah: [0, 0, 0, 0, 0, 0],
  niamh: [45 - OUT, 0, 3 - OUT, 5, 9, OUT],
};

/** The first ticket at risk, and when it is due: about to miss its first reply. */
export const FIRST_AT_RISK = { code: "HD-3537", dueAt: "2026-11-17T10:46:00.000Z" } as const;
