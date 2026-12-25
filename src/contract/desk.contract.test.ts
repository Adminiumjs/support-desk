/**
 * HEARTH'S DESK: THE SAMPLE, THE DOOR AND WHO SEES WHICH TICKETS.
 *
 * On each engine: the sample goes in whole (its kept tables by import, the
 * one writer besides the desk door), the desk's Reports, queue and Overview
 * cards read Hearth's figures from its clocks, the generic data door refuses
 * every write to a ticket and the tables kept with it, an agent reads only
 * their team's tickets and those given to them, a guest's request goes
 * through the help centre's own public client (a file on the form, the
 * confirm press that opens it, a reply with a file, the help manual),
 * removing the sample leaves only the install's starting rows and theirs, and
 * an export or an erase says whom it is about where two people write from one
 * address.
 */
import { randomBytes } from "node:crypto";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { sampleBundle } from "../sample/hearth.ts";
import { manualPdf } from "../sample/manual.ts";
import { FIRST_AT_RISK, QUEUES, REPORTS, TEAMS_90, TOPICS_90 } from "../sample/expected-figures.ts";
import { OVERVIEW_LAYOUT } from "../manifest/overview.ts";
import { SEEDS } from "../manifest/seeds.ts";
import { confirmWord, mustChoose, tickedAtFirst } from "../desk/address-people.ts";
import { loadStaffDeskConfig, staffDeskPort } from "../desk/staff-port.ts";
import type { ReplyInput } from "../desk/records-port.ts";
import { staffRecordsPort } from "../desk/records-staff.ts";
import { sampleRecordsPort } from "../desk/records-sample.ts";
import { sampleSetupPort, windowOf } from "../desk/setup-sample.ts";
import { staffSetupPort } from "../desk/setup-staff.ts";
import { publicRefOf } from "../manifest/public-refs.ts";
import { DESK_TABLES, TABLES, TEAM_REACH_TABLES } from "../manifest/tables.ts";
import { ADMINIUM_REPO, Caller, ENGINES, missing, ok, PORTS_PER_ENGINE, type Engine } from "./harness.ts";
import { ADMIN, CLOCK, PORT_BASE, PREFIX, standUp, type Row, type Stand } from "./stand.ts";

const why = missing();
if (why !== null && process.env["ADMINIUM_REQUIRE_CONTRACT"] === "1") throw new Error(`the desk contract must run here, and cannot: ${why}`);

const SAMPLE = sampleBundle();
const seeded = (ref: string) => SEEDS.find((s) => s.table === ref)?.rows.length ?? 0;
const inSample = (ref: string) => SAMPLE.tables.find((t) => t.ref === ref)?.rows.length ?? 0;
/** The tables only the desk door writes: the ticket and every table kept with it. */
const KEPT = ["tickets", ...["messages", "notes", "events", "people", "files", "noteFiles", "chatLines", "ticketTags", "clocks", "mergeMoves", "held", "customers", "emails"].map((key) => DESK_TABLES[key as keyof typeof DESK_TABLES])];
const password = () => `${randomBytes(18).toString("base64url")}Aa1!`;

/** The public client the help centre ships with, as the Adminium under test builds it (its desk calls are newer than the registry's). */
interface File_ { blob: Blob; filename: string | null; inline: boolean }
interface DeskClient {
  adoptSession(session: { token: string; expiresAt: number; level?: "verified" }): void;
  openShared(token: string): Promise<"opened" | "closed" | "unknown">;
  list(ref: string, options?: { where?: unknown; limit?: number }): Promise<{ data: Row[] }>;
  create(ref: string, values: Row): Promise<Row>;
  desk: {
    uploadFile(file: Blob, options?: { name?: string }): Promise<{ id: string; name: string; size: number; kind: string }>;
    send(form: Record<string, unknown>): Promise<{ ok: true; code: string | null; waitsForConfirm: boolean } | { ok: false; reason: string }>;
    confirmAndOpen(token: string): Promise<{ request: { code: string; key: string; session: string; expiresAt: number } | null } | null>;
    request(code: string): Promise<{ request: { code: string | null; productId?: string | null }; messages: { side: string; files: { id: string; name: string | null }[] }[] } | null>;
    reply(code: string, input: { body: string; retryKey: string; files?: string[] }): Promise<{ code: string | null }>;
    file(code: string, id: string): Promise<File_>;
    helpFile(id: string): Promise<File_>;
  };
}
const publicClient = async (options: { baseUrl: string; publishableKey: string }): Promise<DeskClient> => {
  const built = (await import(pathToFileURL(join(ADMINIUM_REPO, "packages", "public-client", "dist", "index.js")).href)) as { createPublicClient(o: unknown): DeskClient | null };
  // As the help centre's page asks: from the server's own origin, which the browser key is bound to.
  const fromPage: typeof fetch = (input, init) => fetch(input, { ...init, headers: { ...(init?.headers as Record<string, string> | undefined), origin: options.baseUrl } });
  return built.createPublicClient({ ...options, fetch: fromPage })!;
};
/** A picture's bytes: a 1×1 PNG, what the desk's byte check takes as `png`. */
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

describe.skipIf(why !== null)(`Hearth's desk${why === null ? "" : ` — skipped: ${why}`}`, () => {
  ENGINES.forEach(([engine, available], index) => {
    describe.skipIf(!available)(`on ${engine}`, () => {
      let stand: Stand;
      /** The rows the customer's own requests added, which the sample's removal keeps. */
      const theirs: Record<string, number> = {};
      /** The guest's opened request and the form's client, for the desk's verbs once the sample is gone. */
      let live: { guest: DeskClient; code: string; topic: string; port: ReturnType<typeof staffDeskPort>; records: ReturnType<typeof staffRecordsPort> } | null = null;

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
        const first = tickets.find((t) => t["code"] === "HD-3118")!;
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
          expect(waiting.lines.map((line) => line.row["code"])).toEqual(["HD-3535"]);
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
        const made = await stand.staff.post(stand.data("tickets"), { values: { code: "HD-9999", subject: "By the back door", state: "new", priority: "normal", source: "web" } });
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

      it("lets a lead write the shared saved replies and an agent only their own, through the records port", async () => {
        const roles = ok(await stand.staff.get<{ roles: { id: string; name: string; key?: string }[] }>("/api/v1/roles")).roles;
        const NAMES = { agent: /^agent$/i, lead: /^team lead$/i };
        const roleOf = (slug: "agent" | "lead") => {
          const found = roles.find((r) => r.key === `helpdesk:${slug}` || NAMES[slug].test(r.name));
          if (found === undefined) throw new Error(`no ${slug} role in ${JSON.stringify(roles.map((r) => [r.key, r.name]))}`);
          return found;
        };
        const care = (await stand.rows("teams")).find((t) => t["name"] === "Customer care")!;
        const made: { member: Row; agent: Row }[] = [];
        /** A desk person with a role, signed in to the screens, and the records port they read with. */
        const person = async (slug: "agent" | "lead", at: number) => {
          await stand.server.setClock(CLOCK + at);
          const email = `${slug}.records.${engine}@hearth-staff.dev`;
          const invited = ok(await stand.staff.post<{ user?: { id: string }; id?: string; invite: { token: string } }>("/api/v1/users", { email, name: `Records ${slug}`, roleIds: [roleOf(slug).id] }), 201);
          const userId = invited.user?.id ?? invited.id!;
          const secret = password();
          ok(await new Caller(stand.server.base, { origin: stand.server.base }).post("/api/v1/auth/password/reset", { token: invited.invite.token, newPassword: secret }));
          const agent = ok(await stand.staff.post<{ data: Row }>(stand.data("agents"), { values: { user_id: userId, name: `Records ${slug}`, active: true } }), 201).data;
          const member = ok(await stand.staff.post<{ data: Row }>(stand.data("team_members"), { values: { team_id: care["id"], agent_id: agent["id"], lead: slug === "lead" } }), 201).data;
          made.push({ member, agent });
          await stand.server.setClock(CLOCK + at + 61_000);
          const caller = new Caller(stand.server.base, { origin: stand.server.base });
          await caller.signInToScreens(email, secret, "helpdesk");
          const fetchAs = caller.fetchAs();
          const surface = () => fetchAs("/apps/helpdesk/staff/surface-config.json").then((r) => r.json() as Promise<unknown>);
          const config = await loadStaffDeskConfig((input, init) => fetchAs(String(input).endsWith("surface-config.json") ? "/apps/helpdesk/staff/surface-config.json" : input, init), "/");
          return { userId, agentId: String(agent["id"]), port: staffRecordsPort(config!, fetchAs, surface) };
        };
        const reply = (scope: "shared" | "personal", name: string): ReplyInput => ({ name, body: "Thanks {{customer.first_name}}.", scope, active: true, actions: { state: "waiting", priority: null, assignee: null, team: null, tag: null } });
        const refusal = (p: Promise<unknown>) => p.then(() => 0, (e: unknown) => (e as { status?: number }).status ?? -1);

        const agent = await person("agent", 200_000);
        const lead = await person("lead", 400_000);
        // Neither holds the privacy right or writes the help centre.
        expect(await agent.port.may()).toEqual({ privacy: false, kb: false });
        expect(await lead.port.may()).toEqual({ privacy: false, kb: false });

        // An agent: their own personal reply, owned by them; a shared one refused.
        const own = await agent.port.saveReply(null, reply("personal", "Agent's own"));
        expect(own).toMatchObject({ scope: "personal", ownerAgentId: agent.agentId, actions: { state: "waiting" } });
        expect([403, 422]).toContain(await refusal(agent.port.saveReply(null, reply("shared", "Agent's shared"))));
        const shared = (await agent.port.replies()).find((r) => r.scope === "shared")!;
        expect(shared).toBeDefined();
        expect([403, 404]).toContain(await refusal(agent.port.saveReply(shared.id, { ...reply("shared", shared.name), body: "Changed" })));

        // A lead: a shared one written, changed, made their own and removed; never the agent's own.
        const theirs = await lead.port.saveReply(null, reply("shared", "Lead's shared"));
        expect(theirs).toMatchObject({ scope: "shared" });
        expect((await agent.port.replies()).map((r) => r.id)).toContain(theirs.id);
        const changed = await lead.port.saveReply(theirs.id, { ...reply("shared", "Lead's shared"), body: "Changed" });
        expect(changed.body).toBe("Changed");
        const kept = await lead.port.saveReply(theirs.id, reply("personal", "Lead's shared"));
        expect(kept).toMatchObject({ scope: "personal", ownerAgentId: lead.agentId });
        expect((await agent.port.replies()).map((r) => r.id)).not.toContain(theirs.id);
        expect((await lead.port.replies()).map((r) => r.id)).not.toContain(own.id);
        await lead.port.removeReply(theirs.id);
        await agent.port.removeReply(own.id);

        // The desk's own rows, taken away again.
        for (const { member, agent: row } of made) {
          ok(await stand.staff.send("DELETE", `${stand.data("team_members")}/${String(member["id"])}?confirm=true`));
          ok(await stand.staff.send("DELETE", `${stand.data("agents")}/${String(row["id"])}?confirm=true`));
        }
      }, 180_000);

      it("runs a desk admin's setup through the setup port, as the sample works it out", async () => {
        const roles = ok(await stand.staff.get<{ roles: { id: string; name: string; key?: string }[] }>("/api/v1/roles")).roles;
        const admin = roles.find((r) => r.key === "helpdesk:admin" || /^desk admin$/i.test(r.name));
        if (admin === undefined) throw new Error(`no desk admin role in ${JSON.stringify(roles.map((r) => [r.key, r.name]))}`);
        await stand.server.setClock(CLOCK + 600_000);
        const email = `admin.setup.${engine}@hearth-staff.dev`;
        const invited = ok(await stand.staff.post<{ user?: { id: string }; id?: string; invite: { token: string } }>("/api/v1/users", { email, name: "Setup admin", roleIds: [admin.id] }), 201);
        const userId = invited.user?.id ?? invited.id!;
        const secret = password();
        ok(await new Caller(stand.server.base, { origin: stand.server.base }).post("/api/v1/auth/password/reset", { token: invited.invite.token, newPassword: secret }));
        const agent = ok(await stand.staff.post<{ data: Row }>(stand.data("agents"), { values: { user_id: userId, name: "Setup admin", active: true } }), 201).data;
        await stand.server.setClock(CLOCK + 661_000);
        const caller = new Caller(stand.server.base, { origin: stand.server.base });
        await caller.signInToScreens(email, secret, "helpdesk");
        const fetchAs = caller.fetchAs();
        const surface = () => fetchAs("/apps/helpdesk/staff/surface-config.json").then((r) => r.json() as Promise<unknown>);
        const config = await loadStaffDeskConfig((input, init) => fetchAs(String(input).endsWith("surface-config.json") ? "/apps/helpdesk/staff/surface-config.json" : input, init), "/");
        // The story's moment, so the clocks and the report read as the sample's do.
        await stand.server.setClock(CLOCK, true);
        try {
          const port = staffSetupPort(config!, fetchAs, surface, () => CLOCK);
          const sample = sampleSetupPort({ viewer: "niamh" });

          // Inboxes: the install's Support beside the sample's Returns; the held mail and its count.
          expect((await port.inboxes()).map((i) => i.name).sort()).toEqual((await sample.inboxes()).map((i) => i.name).sort());
          const held = await port.held();
          expect(held.count).toBe((await sample.held()).count);

          // A rule test reads as the sample's: the same team and the same rules, by name.
          const [rules, sampleRules, teams, sampleTeams] = await Promise.all([port.rules(), sample.rules(), port.people(), sample.people()]);
          const ruleNames = (ids: string[], list: { id: string; name: string }[]) => ids.map((id) => list.find((r) => r.id === id)?.name);
          const teamName = (id: string | null, list: { id: string; name: string }[]) => list.find((t) => t.id === id)?.name ?? null;
          const tested = await port.testRules("HD-3537");
          const expected = await sample.testRules("HD-3537");
          expect(teamName(tested?.team ?? null, teams.teams)).toBe(teamName(expected?.team ?? null, sampleTeams.teams));
          expect(ruleNames(tested?.matched ?? [], rules)).toEqual(ruleNames(expected?.matched ?? [], sampleRules));
          expect(await port.testRules("HD-9999")).toBeNull();

          // A clock's working-out: the same days and minutes as the sample's.
          const clock = await port.explainClock("HD-3459", "first");
          const sampleClock = await sample.explainClock("HD-3459", "first");
          expect(clock?.days.map((d) => [d.day, d.minutes])).toEqual(sampleClock?.days.map((d) => [d.day, d.minutes]));
          expect([clock?.used, clock?.outcome]).toEqual([440, "met"]);

          // The report, over the same 30 days.
          const { from, to } = windowOf(CLOCK, 30);
          const report = await port.report(from, to);
          const sampleReport = await sample.report(from, to);
          expect([report.figures.created, report.figures.solved, report.figures.firstReply.met, report.figures.firstReply.count, report.figures.rating.answers]).toEqual([
            sampleReport.figures.created,
            sampleReport.figures.solved,
            sampleReport.figures.firstReply.met,
            sampleReport.figures.firstReply.count,
            sampleReport.figures.rating.answers,
          ]);
          expect(report.workload).toBeNull();

          // Workload is the admin's switch; on, the report carries it.
          expect((await port.saveSettings({ perPerson: true })).perPerson).toBe(true);
          expect((await port.report(from, to)).workload).not.toBeNull();
          expect((await port.saveSettings({ perPerson: false })).perPerson).toBe(false);

          // Hours: a closed day typed and taken back.
          const [set] = (await port.hoursSets()).filter((h) => h.teams.length > 0);
          expect(set).toBeDefined();
          const day = await port.addClosedDay(set!.id, "2027-02-17", "Stocktake");
          expect((await port.closedDays(set!.id)).lines.map((c) => c.id)).toContain(day.id);
          await port.removeClosedDay(day.id);
          expect((await port.closedDays(set!.id)).lines.map((c) => c.id)).not.toContain(day.id);

          // The rest reads: the status page, the look, and no legal card for a role without Adminium's legal right.
          expect((await port.status()).components.length).toBe((await sample.status()).components.length);
          expect((await port.settings()).look.look).toBe("hearth");
          expect(await port.legalNeeds()).toBeNull();

          // The records reads that sort newest first: the help centre's articles and misses, and a customer's requests.
          const records = staffRecordsPort(config!, fetchAs, surface);
          const sampleRecords = sampleRecordsPort({ viewer: "niamh" });
          expect((await records.articles()).map((a) => a.title).sort()).toEqual((await sampleRecords.articles()).map((a) => a.title).sort());
          expect((await records.misses()).length).toBe((await sampleRecords.misses()).length);
          const customer = (await stand.rows("customers")).find((c) => c["name"] === "Ibrahim Yılmaz")!;
          const sampleCustomer = (await sampleRecords.customers("Ibrahim", 0)).lines[0]!;
          expect((await records.customer(String(customer["id"]))).requests.map((r) => r.code)).toEqual((await sampleRecords.customer(sampleCustomer.id)).requests.map((r) => r.code));
        } finally {
          await stand.server.setClock(CLOCK);
          ok(await stand.staff.send("DELETE", `${stand.data("agents")}/${String(agent["id"])}?confirm=true`));
        }
      }, 300_000);

      it("takes a guest's request with a file, opens it at the confirm press, and serves its files and the help manual", async () => {
        const before = Object.fromEntries(await Promise.all(TABLES.map(async (t) => [t.ref, (await stand.rows(t.ref)).length] as const)));
        ok(await stand.staff.put("/api/v1/public-api", { enabled: true }));
        ok(await stand.staff.put("/api/v1/settings/email", { publicOrigin: stand.server.base }));
        const [settings] = await stand.rows("desk_settings");
        ok(await stand.staff.patch(`${stand.data("desk_settings")}/${String(settings!["id"])}`, { values: { web_form_on: true, kb_on: true } }));
        const surface = ok(await new Caller(stand.server.base).get<{ publishableKey: string; publicKeys: Record<string, string>; tables: Record<string, string> }>("/apps/helpdesk/customer/surface-config.json"));
        expect(Object.keys(surface.publicKeys)).toContain("ticket");
        const guest = await publicClient({ baseUrl: stand.server.base, publishableKey: surface.publishableKey });

        // The manual a public article links: its own bytes, from the desk's help route.
        const [manualRow] = await stand.rows("kb_article_files");
        const manual = await guest.desk.helpFile(String(manualRow!["id"]));
        expect(Buffer.from(await manual.blob.arrayBuffer()).equals(manualPdf())).toBe(true);

        // A file first, then the form that names it, about a product.
        // The business's own topic and product, so the request names nothing the sample's removal must keep.
        const topic = ok(await stand.staff.post<{ data: Row }>(stand.data("topics"), { values: { name: "Our thermostats", asks_product: true, public: true, active: true } }), 201).data;
        const product = ok(await stand.staff.post<{ data: Row }>(stand.data("products"), { values: { name: "Hearth Thermostat T3" } }), 201).data;
        const sent = await guest.desk.uploadFile(new Blob([PNG], { type: "image/png" }), { name: "thermostat-screen.png" });
        expect(sent).toMatchObject({ name: "thermostat-screen.png", kind: "png" });
        const outcome = await guest.desk.send({ subject: "Forgets the evening point", body: "Every night it stays at the daytime temperature.", name: "Ruth Keller", email: "ruth.keller@example.net", topicId: String(topic["id"]), columns: { product_id: String(product!["id"]) }, files: [sent.id], retryKey: "contract-guest-form-0001" });
        expect(outcome).toMatchObject({ ok: true, waitsForConfirm: true });

        // The confirm mail's link, pressed: the request opens on the ticket key, never by the link's own code.
        let token: string | undefined;
        for (let tries = 0; tries < 60 && token === undefined; tries += 1) {
          const mails = (await (await fetch(`${stand.server.sink}/messages`)).json()) as { to?: unknown; text?: string; html?: string }[];
          const mine = mails.filter((m) => JSON.stringify(m.to ?? "").includes("ruth.keller@example.net")).map((m) => `${m.text ?? ""} ${m.html ?? ""}`).join(" ");
          token = /\/confirm#([A-Za-z0-9_-]{16,})/.exec(mine)?.[1];
          if (token === undefined) await new Promise((r) => setTimeout(r, 500));
        }
        expect(token, "the confirm mail").toBeDefined();
        const pressed = await guest.desk.confirmAndOpen(token!);
        const opened = pressed?.request;
        expect(opened).toMatchObject({ key: "ticket", code: expect.stringMatching(/^[A-Z]+-\d+$/) as unknown as string });
        expect(opened!.session).not.toContain(token!);

        const reader = await publicClient({ baseUrl: stand.server.base, publishableKey: surface.publicKeys["ticket"]! });
        reader.adoptSession({ token: opened!.session, expiresAt: opened!.expiresAt, level: "verified" });
        const thread = await reader.desk.request(opened!.code);
        expect(thread?.request.productId).toBe(String(product!["id"]));
        const first = thread!.messages.find((m) => m.side === "customer")!;
        expect(first.files.map((f) => f.name)).toEqual(["thermostat-screen.png"]);
        const back = await reader.desk.file(opened!.code, first.files[0]!.id);
        expect(Buffer.from(await back.blob.arrayBuffer()).length).toBeGreaterThan(0);
        expect(back.filename).toBe("thermostat-screen.png");

        // A reply with a file of its own, under the same short session.
        const more = await reader.desk.uploadFile(new Blob([PNG], { type: "image/png" }), { name: "schedule.png" });
        await reader.desk.reply(opened!.code, { body: "Here is the schedule screen.", retryKey: "contract-guest-reply-01", files: [more.id] });
        const after = await reader.desk.request(opened!.code);
        expect(after!.messages.filter((m) => m.side === "customer").flatMap((m) => m.files.map((f) => f.name))).toEqual(["thermostat-screen.png", "schedule.png"]);

        // The desk reads the same files through its own port, asking the server how each is served: a guest's
        // upload is no mail's file, so it says nothing, and the screen goes by its type and scan.
        const admin = new Caller(stand.server.base, { origin: stand.server.base });
        await admin.signInToScreens(ADMIN.email, ADMIN.password);
        const fetchAdmin = admin.fetchAs();
        const config = await loadStaffDeskConfig((input, init) => fetchAdmin(String(input).endsWith("surface-config.json") ? "/apps/helpdesk/staff/surface-config.json" : input, init), "/");
        const staffPort = staffDeskPort(config!, fetchAdmin, () => Promise.resolve(config));
        const seen = await staffPort.ticket(opened!.code);
        const seenFiles = seen.messages.flatMap((m) => m.files);
        expect(seenFiles.map((f) => f.name).sort()).toEqual(["schedule.png", "thermostat-screen.png"]);
        expect(seenFiles.filter((f) => f.served !== undefined)).toEqual([]);

        // An id shaped like one the desk gives, but never given: refused for its files, and nothing is written.
        const never = randomBytes(24).toString("base64url");
        await expect(reader.desk.reply(opened!.code, { body: "And this", retryKey: "contract-guest-reply-02", files: [never] })).rejects.toMatchObject({ code: "PUBLIC_WRITE_REFUSED", params: { reason: "files" } });


        const now = Object.fromEntries(await Promise.all(TABLES.map(async (t) => [t.ref, (await stand.rows(t.ref)).length] as const)));
        for (const t of TABLES) if (now[t.ref]! !== before[t.ref]!) theirs[t.ref] = now[t.ref]! - before[t.ref]!;
        expect(theirs["tickets"]).toBe(1);
        live = { guest, code: opened!.code, topic: String(topic["id"]), port: staffPort, records: staffRecordsPort(config!, fetchAdmin, () => Promise.resolve(null)) };
      }, 300_000);

      it("removes the sample and leaves only the starting rows", async () => {
        const plan = ok(await stand.staff.post<{ kept: unknown[]; changed: unknown[] }>("/api/v1/apps/helpdesk/sample-data/remove-plan"));
        const removed = ok(await stand.staff.post<{ removed: number; kept: number }>("/api/v1/apps/helpdesk/sample-data/remove", { keepChanged: false }));
        // What was kept, and why, when a row of theirs still names the sample.
        expect(removed.kept, JSON.stringify({ kept: plan.kept, changed: plan.changed }).slice(0, 4000)).toBe(0);
        const counts = Object.fromEntries(await Promise.all(TABLES.map(async (t) => [t.ref, (await stand.rows(t.ref)).length] as const)));
        expect(counts).toEqual(Object.fromEntries(TABLES.map((t) => [t.ref, seeded(t.ref) + (theirs[t.ref] ?? 0)])));
      }, 300_000);

      it("works the guest's request live through the desk's port: Cc, spam and not spam, the ask to confirm, merge, split and follow-up", async () => {
        expect(live, "the guest's request").not.toBeNull();
        // The admin's port the guest's request was read with: one more sign-in would meet the login limit.
        const { guest, code, port } = live!;
        // The rate windows the earlier steps spent, passed: the clock stays stopped, so the ask's ten minutes are exact.
        await stand.server.setClock(CLOCK + 30 * 60_000, true);
        const ticket = (await port.ticket(code)).ticket;
        const id = ticket.id;
        expect(ticket.spamAt).toBeNull();

        // A Cc, at once; never a malformed address or the ticket's own.
        await expect(port.cc(id, { add: [{ address: "not an address", name: null }], keep: [], remove: [] })).rejects.toMatchObject({ code: "DESK_CC_ADDRESS" });
        await expect(port.cc(id, { add: [{ address: "Ruth.Keller@example.net", name: null }], keep: [], remove: [] })).rejects.toMatchObject({ code: "DESK_CC_TICKET_ADDRESS" });
        const people = await port.cc(id, { add: [{ address: "office@keller.example", name: "Keller office" }], keep: [], remove: [] });
        expect(people.map((p) => [p.address, p.name, p.state])).toEqual([["office@keller.example", "Keller office", "kept"]]);
        expect((await port.ticket(code)).people.map((p) => p.address)).toEqual(["office@keller.example"]);
        expect(await port.cc(id, { add: [], keep: [], remove: [people[0]!.id] })).toEqual([]);

        // Marked as spam: out of the queue, every other verb refused, then let back in with its sender always allowed.
        await port.spam(id);
        const marked = await port.ticket(code);
        expect(marked.ticket.spamAt).not.toBeNull();
        expect((await port.queue("all", {}, null)).lines.some((l) => l.id === id)).toBe(false);
        await expect(port.spam(id)).rejects.toMatchObject({ code: "DESK_TICKET_SPAM" });
        await expect(port.cc(id, { add: [{ address: "office@keller.example", name: null }], keep: [], remove: [] })).rejects.toMatchObject({ code: "DESK_TICKET_SPAM" });
        await expect(port.split(id, [marked.messages.filter((m) => m.side === "customer").at(-1)!.id], null)).rejects.toMatchObject({ code: "DESK_TICKET_SPAM" });
        await expect(port.followUp(id)).rejects.toMatchObject({ code: "DESK_TICKET_SPAM" });
        await port.notSpam(id, true);
        const back = await port.ticket(code);
        expect(back.ticket.spamAt).toBeNull();
        expect(back.events.filter((e) => e.kind === "released").at(-1)?.data).toMatchObject({ reason: "spam", allowed: true });
        expect((await stand.rows(DESK_TABLES.held)).filter((h) => String(h["ticket_id"]) === id).map((h) => h["state"])).toEqual(["allowed"]);
        await expect(port.notSpam(id, false)).rejects.toMatchObject({ code: "DESK_TICKET_NOT_SPAM" });

        // The ask to confirm: never a confirmed address; a request still waiting gets the mail, once in ten minutes.
        await expect(port.confirmAsk(id)).rejects.toMatchObject({ code: "DESK_ADDRESS_CONFIRMED" });
        const again = await guest.desk.send({ subject: "And the hallway one", body: "The hallway thermostat does the same.", name: "Ruth Keller", email: "ruth.keller@example.net", topicId: live!.topic, retryKey: "contract-guest-form-0002" });
        expect(again).toMatchObject({ ok: true });
        // By its subject: the sample has a request of Ruth's too.
        const second = (await stand.rows("tickets")).find((t) => t["email"] === "ruth.keller@example.net" && t["subject"] === "And the hallway one")!;
        expect(second, "the second request").toBeDefined();
        const secondId = String(second["id"]);
        const mailsTo = async () => ((await (await fetch(`${stand.server.sink}/messages`)).json()) as { to?: unknown; text?: string; html?: string }[]).filter((m) => JSON.stringify(m.to ?? "").includes("ruth.keller@example.net"));
        const sentBefore = (await mailsTo()).length;
        if (second["address_state"] !== "confirmed") {
          const asked = await port.confirmAsk(secondId);
          expect(asked.againAt).toBe(CLOCK + 30 * 60_000 + 10 * 60_000);
          await expect(port.confirmAsk(secondId)).rejects.toMatchObject({ code: "DESK_ASKED_JUST_NOW" });
          expect((await port.ticket(String(second["code"]))).events.some((e) => e.kind === "link" && e.data["by"] === "confirm-ask")).toBe(true);
          let token: string | undefined;
          for (let tries = 0; tries < 60 && token === undefined; tries += 1) {
            const mine = await mailsTo();
            if (mine.length > sentBefore) token = [...mine.slice(sentBefore).map((m) => `${m.text ?? ""} ${m.html ?? ""}`).join(" ").matchAll(/\/confirm#([A-Za-z0-9_-]{16,})/g)].at(-1)?.[1];
            if (token === undefined) await new Promise((r) => setTimeout(r, 500));
          }
          expect(token, "the asked-for confirm mail").toBeDefined();
          expect((await guest.desk.confirmAndOpen(token!))?.request).toMatchObject({ code: second["code"] });
        }

        // The customer's other request, beside each; then merge the second into the first, and undo it.
        expect((await port.ticket(String(second["code"]))).past.map((p) => p.code)).toContain(code);
        const candidates = await port.mergeCandidates(secondId);
        expect(candidates.map((c) => c.code)).toContain(code);
        await port.merge(secondId, id);
        expect((await port.ticket(String(second["code"]))).ticket.mergedInto).toEqual({ id, code });
        expect((await port.ticket(code)).messages.length).toBeGreaterThan(back.messages.length);
        await expect(port.followUp(secondId)).rejects.toMatchObject({ code: "DESK_TICKET_MERGED" });
        await port.unmerge(secondId);
        expect((await port.ticket(String(second["code"]))).ticket.mergedInto).toBeNull();
        expect((await port.ticket(code)).messages.length).toBe(back.messages.length);

        // Split the guest's later message off into a ticket of its own; a follow-up waits for the ticket to close.
        const customer = back.messages.filter((m) => m.side === "customer");
        expect(customer.length).toBe(2);
        // Every message of the thread (the guest's two and the desk's reply) is more than a split may take.
        await expect(port.split(id, back.messages.map((m) => m.id), null)).rejects.toMatchObject({ code: "DESK_SPLIT_ALL" });
        const made = await port.split(id, [customer[1]!.id], "The schedule screen");
        const fresh = await port.ticket(made.code);
        expect(fresh.ticket.subject).toBe("The schedule screen");
        expect(fresh.messages.filter((m) => m.side === "customer").map((m) => m.body)).toEqual([customer[1]!.body]);
        await expect(port.followUp(id)).rejects.toMatchObject({ code: "DESK_NOT_CLOSED" });

        {
          // "Did we help?", as the survey mail's answer opens it: the request's own link, then one answer, stamped by the database.
          // Here, with the sample gone: while ratings are on, the desk's survey asks every request solved a day or more
          // ago, the sample's too, and a row of that would hold the sample's requests at its removal.
          const surface = ok(await new Caller(stand.server.base).get<{ publicKeys: Record<string, string>; tables: Record<string, string> }>("/apps/helpdesk/customer/surface-config.json"));
          const settings = (await stand.rows("desk_settings"))[0];
          ok(await stand.staff.patch(`${stand.data("desk_settings")}/${String(settings!["id"])}`, { values: { ratings_on: true } }));
          const ticketRow = (await stand.rows("tickets")).find((t) => t["code"] === code)!;
          expect(ticketRow["address_state"]).toBe("confirmed");
          // The link's code is hidden from staff: it comes, as the customer gets it, in the desk's mail. A reply carries it.
          const linkMailsBefore = ((await (await fetch(`${stand.server.sink}/messages`)).json()) as unknown[]).length;
          await port.reply(id, { body: "Thanks, Ruth. We have reset the schedule on our side.", version: (await port.ticket(code)).ticket.threadVersion, then: null, files: [], retryKey: "contract-agent-reply-rate-01" });
          let linkCode: string | undefined;
          for (let tries = 0; tries < 60 && linkCode === undefined; tries += 1) {
            const mails = ((await (await fetch(`${stand.server.sink}/messages`)).json()) as { to?: unknown; text?: string; html?: string }[]).slice(linkMailsBefore);
            const theirs_ = mails.filter((m) => JSON.stringify(m.to ?? "").includes("ruth.keller@example.net")).map((m) => `${m.text ?? ""} ${m.html ?? ""}`).join(" ");
            linkCode = /\/request#([A-Za-z0-9_-]{16,})/.exec(theirs_)?.[1];
            if (linkCode === undefined) await new Promise((r) => setTimeout(r, 500));
          }
          expect(linkCode, "the reply mail's personal link").toBeDefined();
          const linked = await publicClient({ baseUrl: stand.server.base, publishableKey: surface.publicKeys["ticket"]! });
          expect(await linked.openShared(linkCode!)).toBe("opened");
          // A link reaches its one request, and the entry takes no filter from a caller.
          const [mine, ...others] = (await linked.list(publicRefOf(surface.tables, "ticket", "tickets")!, { limit: 50 })).data;
          expect(mine!["code"]).toBe(code);
          expect(others).toEqual([]);
          expect(String(mine!["id"])).toBe(String(ticketRow["id"]));
          // Another request's id is no row of this link's, so nothing is written for it.
          const stranger = second;
          const strange = await linked.create(publicRefOf(surface.tables, "ticket", "ticket_ratings")!, { ticket_id: stranger["id"], score: "good" }).then(() => null, (e: unknown) => e as { status: number; code: string; params: Record<string, unknown> });
          expect([strange?.status, strange?.code]).toEqual([400, "PUBLIC_WRITE_REFUSED"]);
          // A request is rated once it is solved: while it is open, the desk says so.
          const early = await linked.create(publicRefOf(surface.tables, "ticket", "ticket_ratings")!, { ticket_id: mine!["id"], score: "good" }).then(() => null, (e: unknown) => e as { status: number; code: string; params: Record<string, unknown> });
          expect([early?.status, early?.code, early?.params["reason"]]).toEqual([400, "PUBLIC_WRITE_REFUSED", "DESK_RATING_NOT_SOLVED"]);
          await port.change(id, { kind: "state", state: "solved" });
          // With the survey off, no answer is taken; on, it is.
          ok(await stand.staff.patch(`${stand.data("desk_settings")}/${String(settings!["id"])}`, { values: { ratings_on: false } }));
          await expect(linked.create(publicRefOf(surface.tables, "ticket", "ticket_ratings")!, { ticket_id: mine!["id"], score: "bad" })).rejects.toBeDefined();
          ok(await stand.staff.patch(`${stand.data("desk_settings")}/${String(settings!["id"])}`, { values: { ratings_on: true } }));
          await linked.create(publicRefOf(surface.tables, "ticket", "ticket_ratings")!, { ticket_id: mine!["id"], score: "bad", comment: "It still forgets the evening point." });
          const twice = await linked.create(publicRefOf(surface.tables, "ticket", "ticket_ratings")!, { ticket_id: mine!["id"], score: "good" }).then(() => null, (e: unknown) => e as { status: number; code: string; params: Record<string, unknown> });
          // One answer a request: the desk says a second is answered already.
          expect([twice?.status, twice?.code, twice?.params["reason"]]).toEqual([400, "PUBLIC_WRITE_REFUSED", "DESK_RATING_ANSWERED"]);
          const rated = (await stand.rows("ticket_ratings")).filter((r) => String(r["ticket_id"]) === String(ticketRow["id"]));
          expect(rated.map((r) => [r["score"], r["comment"]])).toEqual([["bad", "It still forgets the evening point."]]);
          // Stamped by the database, on the server's clock (the sample's story time): after the request was made, and soon after.
          const answeredAt = new Date(String(rated[0]!["answered_at"])).getTime() - new Date(String(ticketRow["created_at"])).getTime();
          expect(answeredAt).toBeGreaterThanOrEqual(0);
          expect(answeredAt).toBeLessThan(2 * 60 * 60_000);
          expect((await linked.list(publicRefOf(surface.tables, "ticket", "ticket_ratings")!, { limit: 50 })).data.map((r) => [String(r["ticket_id"]), r["score"]])).toEqual([[String(mine!["id"]), "bad"]]);
          ok(await stand.staff.patch(`${stand.data("desk_settings")}/${String(settings!["id"])}`, { values: { ratings_on: settings!["ratings_on"] === true || settings!["ratings_on"] === 1 } }));
        }
      }, 300_000);

      it("says whom an export and an erase are about where two people write from one address", async () => {
        expect(live, "the guest's request").not.toBeNull();
        const { guest, topic, records } = live!;
        const address = "ruth.keller@example.net";
        // Written from Ruth's address under another name, and never confirmed: nothing says it is Ruth's.
        expect(await guest.desk.send({ subject: "Tom's boiler", body: "It hums at night.", name: "Tom Keller", email: address, topicId: topic, retryKey: "contract-guest-form-0003" })).toMatchObject({ ok: true });
        const toms = async () => (await stand.rows("tickets")).find((t) => t["subject"] === "Tom's boiler" || t["name"] === "Tom Keller");
        const ruth = async () => (await stand.rows("customers")).find((c) => String(c["id"]) === id)!;
        const id = String((await stand.rows("customers")).find((c) => c["email"] === address)!["id"]);
        const refusal = (p: Promise<unknown>) => p.then(() => null, (e: unknown) => [(e as { status?: number }).status, (e as { code?: string }).code]);

        const found = await records.addressPeople(id);
        // From before the list, Adminium is asked by the address alone, as it always was.
        if (found !== null) {
          expect(found.people.map((p) => [p.name, p.customer]).sort()).toEqual([["Ruth Keller", true], ["Tom Keller", false]]);
          expect([mustChoose(found), tickedAtFirst(found)]).toEqual([true, []]);
          for (const ask of [() => records.erasePreview(id), () => records.prepareExport(id, []), () => records.erase(id)]) expect(await refusal(ask())).toEqual([409, "choose-people"]);
          const [tom] = found.people.filter((p) => p.name === "Tom Keller").map((p) => p.id);
          const [her] = found.people.filter((p) => p.customer).map((p) => p.id);
          expect((await records.prepareExport(id, [], her)).status).toBe("queued");
          expect((await records.erasePreview(id, [her!])).tickets).toBeGreaterThan((await records.erasePreview(id, [tom!])).tickets);
          // Confirmed by the name of the one ticked, and never by the address they share.
          expect(await refusal(records.erase(id, { people: [tom!], confirm: address }))).toEqual([409, "confirm-mismatch"]);
          await records.erase(id, { people: [tom!], confirm: confirmWord(found, [tom!], address) });
          expect(await toms()).toBeUndefined();
          expect(await ruth()).toMatchObject({ name: "Ruth Keller", email: address });
          expect(mustChoose(await records.addressPeople(id))).toBe(false);
        }
        expect((await records.prepareExport(id, [])).status).toBe("queued");
        expect((await records.erasePreview(id)).goes).toContainEqual({ key: "name", count: 1 });
        // An Adminium from before the list stops at a ticket's words, and answers that nothing is sure.
        if (found === null) return;
        await records.erase(id);
        expect((await ruth())["name"]).not.toBe("Ruth Keller");
        expect((await ruth())["erased_at"]).not.toBeNull();
      }, 300_000);
    });
  });
});
