/**
 * A NEW DESK, WITH NOTHING BUT THE APP.
 *
 * On each engine: installed with Holiday Calendars beside it (packed from the
 * add-ons checkout, `ADD_ONS_REPO`) and no sample, no rule skipped. Every
 * table is there under the app's prefix, holding only the install's starting
 * rows; the add-on is attached to the desk.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { SEEDS } from "../manifest/seeds.ts";
import { TABLES } from "../manifest/tables.ts";
import { ENGINES, missing, ok, packedAddOnVersion, PORTS_PER_ENGINE, type Engine } from "./harness.ts";
import { PORT_BASE, PREFIX, standUp, type Stand } from "./stand.ts";

const why = missing();
if (why !== null && process.env["ADMINIUM_REQUIRE_CONTRACT"] === "1") throw new Error(`the install contract must run here, and cannot: ${why}`);

const packed = why === null ? packedAddOnVersion("holiday-calendars") : null;
const REHEARSED = packed?.rehearsed === true ? `(the checkout packed as ${packed.version}, a rehearsal of its release) ` : "";
const seeded = (ref: string) => SEEDS.find((s) => s.table === ref)?.rows.length ?? 0;

describe.skipIf(why !== null)(`a new desk${why === null ? "" : ` — skipped: ${why}`}`, () => {
  ENGINES.forEach(([engine, available], index) => {
    describe.skipIf(!available)(`on ${engine}`, () => {
      let stand: Stand;

      beforeAll(async () => {
        stand = await standUp(engine as Engine, PORT_BASE + index * PORTS_PER_ENGINE, "install", { sample: false });
      }, 600_000);

      afterAll(async () => {
        await stand?.server.stop();
      });

      it(`makes all ${String(TABLES.length)} tables under the prefix`, async () => {
        const schema = ok(await stand.staff.get<{ model: { tables: { id: string; name: string }[] } }>(`/api/v1/connections/${stand.connectionId}/schema`));
        const names = new Set(schema.model.tables.map((t) => t.name));
        expect(TABLES.map((t) => `${PREFIX}${t.ref}`).filter((name) => !names.has(name))).toEqual([]);
      });

      it("holds only the starting rows: one week of hours, one team and inbox, four topics and targets, the settings row", async () => {
        const counts = Object.fromEntries(await Promise.all(TABLES.map(async (t) => [t.ref, (await stand.rows(t.ref)).length] as const)));
        expect(counts).toEqual(Object.fromEntries(TABLES.map((t) => [t.ref, seeded(t.ref)])));
        expect(counts["hour_spans"]).toBe(5);
        expect(counts["sla_targets"]).toBe(4);
        expect(counts["desk_settings"]).toBe(1);
      }, 120_000);

      it("starts the targets at the clock the designs pin", async () => {
        const targets = await stand.rows("sla_targets");
        expect(Object.fromEntries(targets.map((t) => [t["priority"], [t["first_min"], t["next_min"], t["resolution_min"]].map(Number)]))).toEqual({
          urgent: [30, 60, 240],
          high: [60, 120, 540],
          normal: [240, 480, 1620],
          low: [480, 1080, 2700],
        });
      }, 60_000);

      it(`installs Holiday Calendars ${REHEARSED}beside the desk, attached to it`, async () => {
        const { addOns } = ok(await stand.staff.get<{ addOns: { key: string; version: string; connectionId: string | null; attachments: { attachedTo: string; enabled: boolean }[] }[] }>("/api/v1/add-ons"));
        const found = addOns.filter((a) => a.key === "holiday-calendars");
        expect(found.map((a) => [a.version, a.connectionId])).toEqual([[packed!.version, stand.connectionId]]);
        expect(found[0]!.attachments.filter((a) => a.enabled).map((a) => a.attachedTo)).toContain("helpdesk");
      }, 60_000);
    });
  });
});
