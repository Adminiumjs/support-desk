/**
 * HEARTH'S DESK: THE SAMPLE, THE DOOR AND WHO SEES WHICH TICKETS.
 *
 * On each engine: the sample goes in whole (its kept tables by import, the
 * one writer besides the desk door), the desk's Reports, queue and Overview
 * cards read Hearth's figures from its clocks, the generic data door refuses
 * every write to a ticket and the tables kept with it, an agent reads only
 * their team's tickets and those given to them, and removing the sample
 * leaves only the install's starting rows.
 */
import { randomBytes } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { sampleBundle } from "../sample/hearth.ts";
import { manualPdf } from "../sample/manual.ts";
import { FIRST_AT_RISK, QUEUES, REPORTS, TEAMS_90, TOPICS_90 } from "../sample/expected-figures.ts";
import { OVERVIEW_LAYOUT } from "../manifest/overview.ts";
import { SEEDS } from "../manifest/seeds.ts";
import { loadStaffDeskConfig, staffDeskPort } from "../desk/staff-port.ts";
import { DESK_TABLES, TABLES, TEAM_REACH_TABLES } from "../manifest/tables.ts";
import { Caller, ENGINES, missing, ok, PORTS_PER_ENGINE, type Engine } from "./harness.ts";
import { CLOCK, PORT_BASE, PREFIX, standUp, type Row, type Stand } from "./stand.ts";

const why = missing();
if (why !== null && process.env["ADMINIUM_REQUIRE_CONTRACT"] === "1") throw new Error(`the desk contract must run here, and cannot: ${why}`);

const SAMPLE = sampleBundle();
const seeded = (ref: string) => SEEDS.find((s) => s.table === ref)?.rows.length ?? 0;
const inSample = (ref: string) => SAMPLE.tables.find((t) => t.ref === ref)?.rows.length ?? 0;
/** The tables only the desk door writes: the ticket and every table kept with it. */
const KEPT = ["tickets", ...["messages", "notes", "events", "people", "files", "noteFiles", "chatLines", "ticketTags", "clocks", "mergeMoves", "held", "customers", "emails"].map((key) => DESK_TABLES[key as keyof typeof DESK_TABLES])];
const password = () => `${randomBytes(18).toString("base64url")}Aa1!`;

describe.skipIf(why !== null)(`Hearth's desk${why === null ? "" : ` — skipped: ${why}`}`, () => {
  ENGINES.forEach(([engine, available], index) => {
    describe.skipIf(!available)(`on ${engine}`, () => {
      let stand: Stand;

      beforeAll(async () => {
        stand = await standUp(engine as Engine, PORT_BASE + 10 + index * PORTS_PER_ENGINE, "desk");
      }, 900_000);

      afterAll(async () => {
        await stand?.server.stop();
      });

      /** Every row a caller reads of a table, page by page. */
      const rowsAs = async (caller: Caller, ref: string): Promise<Row[]> => {
        const out: Row[] = [];
        for (let offset = 0; ; offset += 200) {
          const page = ok(await caller.get<{ data: Row[] }>(`${stand.data(ref)}?limit=200&offset=${String(offset)}`)).data;
          out.push(...page);
          if (page.length < 200) return out;
        }
      };

      it("adds every row of the sample beside the starting rows", async () => {
        const counts = Object.fromEntries(await Promise.all(TABLES.map(async (t) => [t.ref, (await stand.rows(t.ref)).length] as const)));
        expect(counts).toEqual(Object.fromEntries(TABLES.map((t) => [t.ref, seeded(t.ref) + inSample(t.ref)])));
      }, 300_000);

      it("keeps the thermostat's manual as the PDF the sample ships, a download of its article", async () => {
        const [row, ...more] = await stand.rows("kb_article_files");
        expect(more).toEqual([]);
        const reply = await stand.staff.fetchAs()(`/api/v1/files/${encodeURIComponent(String(row!["file"]))}/content`);
        expect(reply.status).toBe(200);
        expect(reply.headers.get("content-type")).toMatch(/^application\/pdf/);
        expect(reply.headers.get("content-disposition")).toMatch(/^attachment; filename="hearth-thermostat-manual\.pdf"/);
        expect(Buffer.from(await reply.arrayBuffer()).equals(manualPdf())).toBe(true);
      }, 120_000);

      it("keeps the moments the sample's tickets were stamped with", async () => {
        const tickets = await stand.rows("tickets");
        const first = tickets.find((t) => t["code"] === "HH-3118")!;
        expect(new Date(String(first["created_at"])).toISOString()).toBe("2026-08-19T16:27:00.000Z");
        expect(tickets.filter((t) => t["state"] === "new").length).toBe(SAMPLE.tables.find((t) => t.ref === "tickets")!.rows.filter((r) => r["state"] === "new").length);
      }, 120_000);

      describe("Hearth's figures, read from the sample's clocks", () => {
        const DAY = 86_400_000;
        const desk = () => `/api/v1/desk/${stand.connectionId}/${encodeURIComponent(`${PREFIX}tickets`)}`;
        type Stat = { count: number; met: number; metPct: number | null; medianMinutes: number | null };
        type Part = { created: number; solved: number; firstReply: Stat; nextReply: Stat; resolution: Stat; targetsMet: { met: number; of: number }; rating: { answers: number; pct: number | null } };
        const read = (part: Part) => ({
          created: part.created,
          solved: part.solved,
          first: [part.firstReply.medianMinutes, part.firstReply.met, part.firstReply.count],
          next: [part.nextReply.met, part.nextReply.count],
          resolution: [part.resolution.medianMinutes, part.resolution.met, part.resolution.count],
          all: [part.targetsMet.met, part.targetsMet.of],
          rating: [part.rating.answers, part.rating.pct],
        });
        /** One of the Overview's cards, as the install binds it. */
        const card = async <T>(i: string): Promise<T> => {
          const item = (OVERVIEW_LAYOUT.items as unknown as { i: string; config: { binding: Record<string, unknown> & { source: Record<string, unknown> } } }[]).find((one) => one.i === i)!;
          const { binding } = item.config;
          const descriptor = { ...binding, connectionId: stand.connectionId, source: { ...binding.source, name: `${PREFIX}${String(binding.source["name"])}` } };
          return ok(await stand.staff.post<{ result: T }>("/api/v1/widget-data/query", { descriptor })).result;
        };

        // The story's moment, held still: a band moves by the minute.
        beforeAll(async () => stand.server.setClock(CLOCK, true));
        afterAll(async () => stand.server.setClock(CLOCK));

        for (const days of [7, 30, 90] as const) {
          it(`works out the ${String(days)} days' Reports`, async () => {
            const at = (ms: number) => encodeURIComponent(new Date(ms).toISOString());
            const reply = ok(await stand.staff.get<{ data: { figures: Part; byTeam: (Part & { name: string; firstReply: Stat; resolution: Stat })[]; byTopic: { name: string; count: number }[]; teamsWithheld: number } }>(`${desk()}/reports?from=${at(CLOCK - days * DAY)}&to=${at(CLOCK)}`)).data;
            expect(read(reply.figures)).toEqual(REPORTS[days]);
            if (days === 90) {
              expect(reply.byTeam.map((t) => [t.name, t.created, t.solved, t.firstReply.metPct, t.resolution.metPct, t.rating.pct, t.rating.answers])).toEqual(TEAMS_90);
              expect(reply.byTopic.slice(0, 5).map((t) => [t.name, t.count])).toEqual(TOPICS_90);
              // The install's own starting team has nobody on it, so it gets no row of its own.
              expect(reply.teamsWithheld).toBe(seeded("teams"));
            }
          }, 120_000);
        }

        it("reads the queue in the desk's order, the request waiting to be confirmed under its own view", async () => {
          const reply = ok(await stand.staff.get<{ data: { lines: { band: string; dueAt: string | null; row: Row }[]; counts: Record<string, number> } }>(`${desk()}/queue?view=all&limit=100`)).data;
          const [all, , unassigned, atRisk, missed, unconfirmed] = QUEUES["niamh"]!;
          expect(reply.counts).toEqual({ all, mine: 0, unassigned, at_risk: atRisk, missed, unconfirmed });
          const order = { missed: 0, at_risk: 1, ok: 2, paused: 3 } as Record<string, number>;
          const bands = reply.lines.map((line) => order[line.band]!);
          expect(bands).toEqual([...bands].sort((a, b) => a - b));
          const first = reply.lines.find((line) => line.band === "at_risk")!;
          expect([first.row["code"], first.dueAt === null ? null : new Date(first.dueAt).toISOString()]).toEqual([FIRST_AT_RISK.code, FIRST_AT_RISK.dueAt]);
          const waiting = ok(await stand.staff.get<{ data: { lines: { row: Row }[] } }>(`${desk()}/queue?view=unconfirmed`)).data;
          expect(waiting.lines.map((line) => line.row["code"])).toEqual(["HH-3535"]);
        }, 120_000);

        it("answers each of the Overview's desk cards", async () => {
          const [all, , , atRisk, missed] = QUEUES["niamh"]!;
          expect([(await card<{ value: number }>("open")).value, (await card<{ value: number }>("at-risk")).value, (await card<{ value: number }>("missed")).value]).toEqual([all, atRisk, missed]);
          expect((await card<{ value: number | null }>("rating")).value).toBe(REPORTS[30].rating[1]);
          const weeks = await card<{ series: { key: string; points: unknown[] }[] }>("weeks");
          expect(weeks.series.map((one) => [one.key, one.points.length])).toEqual([["created", 8], ["solved", 8]]);
          const topics = await card<{ total: number }>("topics");
          expect(topics.total).toBe(REPORTS[30].created);
          const needs = await card<{ rows: { kind: string; code?: string }[] }>("needs-you");
          expect(needs.rows[0]).toMatchObject({ kind: "at-risk", code: FIRST_AT_RISK.code });
        }, 120_000);
      });

      it("refuses, at the generic door, every write to a ticket and the tables kept with it", async () => {
        const ticket = (await stand.rows("tickets"))[0]!;
        const made = await stand.staff.post(stand.data("tickets"), { values: { code: "HH-9999", subject: "By the back door", state: "new", priority: "normal", source: "web" } });
        expect([made.status, made.code]).toEqual([403, "DESK_DOOR_ONLY"]);
        const moved = await stand.staff.patch(`${stand.data("tickets")}/${String(ticket["id"])}`, { values: { state: "solved" } });
        expect([moved.status, moved.code]).toEqual([403, "DESK_DOOR_ONLY"]);
        // Confirmed past the review of the rows that name it, so the answer is the gate's.
        const gone = await stand.staff.send("DELETE", `${stand.data("tickets")}/${String(ticket["id"])}?confirm=true`);
        expect([gone.status, gone.code], JSON.stringify(gone.body)).toEqual([403, "DESK_DOOR_ONLY"]);
        for (const ref of KEPT.filter((r) => r !== "tickets")) {
          // A column the table has, so the answer is the gate's and not an unknown name's.
          const column = TABLES.find((t) => t.ref === ref)!.columns.find((c) => c.ref !== "id")!.ref;
          const reply = await stand.staff.post(stand.data(ref), { values: { [column]: column === "ticket_id" ? ticket["id"] : null } });
          expect([reply.status, reply.code], ref).toEqual([403, "DESK_DOOR_ONLY"]);
        }
      }, 120_000);

      it("lets the setup tables be changed at the generic door", async () => {
        const topic = (await stand.rows("topics"))[0]!;
        ok(await stand.staff.patch(`${stand.data("topics")}/${String(topic["id"])}`, { values: { name: "General questions" } }));
      }, 60_000);

      it("shows an agent only their team's tickets and those given to them", async () => {
        const roles = ok(await stand.staff.get<{ roles: { id: string; name: string; key?: string }[] }>("/api/v1/roles")).roles;
        const agentRole = roles.find((r) => r.key === "helpdesk:agent" || /^agent$/i.test(r.name));
        if (agentRole === undefined) throw new Error(`no agent role in ${JSON.stringify(roles.map((r) => [r.key, r.name]))}`);
        await stand.server.setClock(CLOCK + 61_000);
        const email = `care.${engine}@hearth-staff.dev`;
        const invited = ok(await stand.staff.post<{ user?: { id: string }; id?: string; invite: { token: string } }>("/api/v1/users", { email, name: "Care agent", roleIds: [agentRole.id] }), 201);
        const userId = invited.user?.id ?? invited.id!;
        const secret = password();
        ok(await new Caller(stand.server.base, { origin: stand.server.base }).post("/api/v1/auth/password/reset", { token: invited.invite.token, newPassword: secret }));
        const care = (await stand.rows("teams")).find((t) => t["name"] === "Customer care")!;
        const agent = ok(await stand.staff.post<{ data: Row }>(stand.data("agents"), { values: { user_id: userId, name: "Care agent", active: true } }), 201).data;
        const member = ok(await stand.staff.post<{ data: Row }>(stand.data("team_members"), { values: { team_id: care["id"], agent_id: agent["id"], lead: false } }), 201).data;
        await stand.server.setClock(CLOCK + 122_000);
        const caller = new Caller(stand.server.base, { origin: stand.server.base });
        await caller.signInToScreens(email, secret, "helpdesk");

        const all = await stand.rows("tickets");
        const theirs = all.filter((t) => String(t["team_id"]) === String(care["id"]));
        const seen = await rowsAs(caller, "tickets");
        expect(seen.map((t) => t["code"]).sort()).toEqual(theirs.map((t) => t["code"]).sort());
        expect(theirs.length).toBeLessThan(all.length);
        // …and of every table kept with a ticket, only the rows of the tickets they see.
        const codes = new Set(theirs.map((t) => String(t["id"])));
        for (const ref of TEAM_REACH_TABLES.filter((r) => r !== "tickets")) {
          const rows = await rowsAs(caller, ref);
          expect(rows.filter((r) => !codes.has(String(r["ticket_id"]))), ref).toEqual([]);
        }
        // The desk's own screens, through the port they read with: who they are, and the queue as it narrows.
        const fetchAs = caller.fetchAs();
        const config = await loadStaffDeskConfig((input, init) => fetchAs(String(input).endsWith("surface-config.json") ? "/apps/helpdesk/staff/surface-config.json" : input, init), "/");
        expect(config).not.toBeNull();
        const port = staffDeskPort(config!, fetchAs, () => Promise.resolve(config));
        const me = await port.me();
        expect(me).toMatchObject({ agentId: String(agent["id"]), name: "Care agent", teams: [String(care["id"])], works: true });
        expect(Object.values(me.rights).some(Boolean)).toBe(false);
        const page = await port.queue("all", {}, null);
        expect(page.lines.length).toBeGreaterThan(0);
        expect(page.lines.every((l) => l.teamId === String(care["id"]))).toBe(true);
        expect(page.lines.every((l) => l.clock === null || ["missed", "at_risk", "ok", "paused"].includes(l.clock.band))).toBe(true);
        const urgent = await port.queue("all", { priority: "urgent" }, null);
        expect(urgent.lines.every((l) => l.priority === "urgent")).toBe(true);
        expect(urgent.counts).toEqual(page.counts);
        const solved = await port.queue("solved", {}, null);
        expect(solved.lines.every((l) => l.state === "solved")).toBe(true);
        const setup = await port.setup();
        expect(setup.teams.map((t) => t.name)).toContain("Customer care");
        // A change they may not make is refused per ticket, with its code.
        const other = setup.agents.find((a) => a.id !== String(agent["id"]));
        if (other !== undefined) expect((await port.bulk([page.lines[0]!.id], { kind: "assign", assignee: other.id }))[0]).toMatchObject({ outcome: "refused" });

        // Held mail and merge moves are a lead's.
        expect([403, 404]).toContain((await caller.get(stand.data("held_mail"))).status);

        // The desk's own rows, not the sample's: taken away again, so the sample's removal is read alone.
        ok(await stand.staff.send("DELETE", `${stand.data("team_members")}/${String(member["id"])}?confirm=true`));
        ok(await stand.staff.send("DELETE", `${stand.data("agents")}/${String(agent["id"])}?confirm=true`));
      }, 180_000);

      it("removes the sample and leaves only the starting rows", async () => {
        ok(await stand.staff.post("/api/v1/apps/helpdesk/sample-data/remove-plan"));
        const removed = ok(await stand.staff.post<{ removed: number; kept: number }>("/api/v1/apps/helpdesk/sample-data/remove", { keepChanged: false }));
        expect(removed.kept).toBe(0);
        const counts = Object.fromEntries(await Promise.all(TABLES.map(async (t) => [t.ref, (await stand.rows(t.ref)).length] as const)));
        expect(counts).toEqual(Object.fromEntries(TABLES.map((t) => [t.ref, seeded(t.ref)])));
      }, 300_000);
    });
  });
});
