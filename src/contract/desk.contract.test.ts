/**
 * HEARTH'S DESK: THE SAMPLE, THE DOOR AND WHO SEES WHICH TICKETS.
 *
 * On each engine: the sample goes in whole (its kept tables by import, the
 * one writer besides the desk door), the generic data door refuses every
 * write to a ticket and the tables kept with it, an agent reads only their
 * team's tickets and those given to them, and removing the sample leaves only
 * the install's starting rows.
 */
import { randomBytes } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { sampleBundle } from "../sample/hearth.ts";
import { SEEDS } from "../manifest/seeds.ts";
import { DESK_TABLES, TABLES, TEAM_REACH_TABLES } from "../manifest/tables.ts";
import { Caller, ENGINES, missing, ok, PORTS_PER_ENGINE, type Engine } from "./harness.ts";
import { CLOCK, PORT_BASE, standUp, type Row, type Stand } from "./stand.ts";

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

      it("keeps the moments the sample's tickets were stamped with", async () => {
        const tickets = await stand.rows("tickets");
        const first = tickets.find((t) => t["code"] === "HH-3118")!;
        expect(new Date(String(first["created_at"])).toISOString()).toBe("2026-08-19T16:27:00.000Z");
        expect(tickets.filter((t) => t["state"] === "new").length).toBe(SAMPLE.tables.find((t) => t.ref === "tickets")!.rows.filter((r) => r["state"] === "new").length);
      }, 120_000);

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
