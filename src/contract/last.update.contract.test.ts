/**
 * THE LAST RELEASE, WITH HEARTH'S ROWS ON IT, TAKES THIS ONE.
 *
 * On SQLite, Postgres and MySQL, 0.2.2 as it shipped (`CONTRACT_FROM_022`: the bytes from downloads.adminium.dev,
 * checked against `RELEASES.json`), its sample on it and its settings changed by the owner, is updated in place to
 * this checkout: every row of every table reads as it did, the owner's settings too, and the points to check are
 * listed for the owner, each in words, none of them marked.
 */
import { afterAll, describe, expect, it } from "vitest";

import { POINTS_TO_CHECK } from "../legal/points-to-check.ts";
import { TABLES } from "../manifest/tables.ts";
import { appBundle, earlierBundle, earlierMissing, ENGINES, missing, ok, PORTS_PER_ENGINE, type Engine } from "./harness.ts";
import { MANIFEST_TEXT } from "./release.ts";
import { ADMIN, PORT_BASE, standUp, type Row, type Stand } from "./stand.ts";

const base = missing();
if (base !== null && process.env["ADMINIUM_REQUIRE_CONTRACT"] === "1") throw new Error(`the update contract must run here, and cannot: ${base}`);
const why = base ?? earlierMissing("CONTRACT_FROM_022");

/** This manifest as the release it becomes: a release moves the number last, so until then it still says 0.2.2. */
const NEXT = (() => {
  const manifest = JSON.parse(MANIFEST_TEXT) as { version: string };
  return manifest.version === "0.2.2" ? JSON.stringify({ ...manifest, version: "0.2.3" }) : MANIFEST_TEXT;
})();

const byId = (rows: Row[]): Row[] => [...rows].sort((a, b) => Number(a["id"]) - Number(b["id"]));

describe.skipIf(why !== null)(`0.2.2 updated to this checkout${why === null ? "" : ` — skipped: ${why}`}`, () => {
  ENGINES.forEach(([engine, available], index) => {
    describe.skipIf(!available)(`on ${engine}`, () => {
      let stand: Stand;

      afterAll(async () => {
        await stand?.server.stop();
      });

      it("keeps every row and setting, and lists the points to check", async () => {
        stand = await standUp(engine as Engine, PORT_BASE + 80 + index * PORTS_PER_ENGINE, "last", { app: earlierBundle(process.env["CONTRACT_FROM_022"]!) });
        const { staff } = stand;
        const [settings] = await stand.rows("desk_settings");
        ok(await staff.patch(`${stand.data("desk_settings")}/${String(settings!["id"])}`, { values: { close_after_days: 11, unconfirmed_days: 21, ratings_on: true, per_person: true, accessibility: "Call us on 0117 496 0123." } }));
        // The desk's own sweeps run on their minute: the clock stands still, so nothing but the update can move a row.
        await stand.server.setClock(Date.parse("2026-11-17T10:41:00Z"), true);
        const before = new Map<string, Row[]>();
        for (const { ref } of TABLES) before.set(ref, byId(await stand.rows(ref)));
        expect(before.get("tickets")!.length).toBeGreaterThan(20);

        const app = appBundle({ manifest: NEXT });
        const staged = await staff.post(`/api/v1/apps/upload?expectedSha512=${encodeURIComponent(app.integrity)}`, app.buffer);
        expect([200, 201], JSON.stringify(staged.body).slice(0, 600)).toContain(staged.status);
        const plan = ok(await staff.post<{ plan: { checksum: string; installable: boolean } }>("/api/v1/apps/plan", { key: app.key, version: app.version, connectionId: stand.connectionId })).plan;
        expect(plan.installable, JSON.stringify(plan).slice(0, 2000)).toBe(true);
        // Nothing is wider than it was: the owner is asked for nothing.
        const updated = ok(await staff.post<{ to: string; app: { rules?: { skipped: unknown[] } } }>("/api/v1/apps/helpdesk/update", { planChecksum: plan.checksum }));
        expect(updated.to).toBe(app.version);
        expect(updated.app.rules?.skipped ?? []).toEqual([]);
        await staff.signIn(ADMIN.email, ADMIN.password);

        for (const { ref } of TABLES) expect(byId(await stand.rows(ref)), ref).toEqual(before.get(ref));

        const listed = ok(await staff.get<{ data: { installs: { key: string; points: { key: string; title: string; checked: unknown }[] }[] } }>("/api/v1/points")).data;
        const points = listed.installs.find((one) => one.key === "helpdesk")!.points;
        expect(points.map((p) => [p.key, p.title, p.checked])).toEqual(POINTS_TO_CHECK.list.map((p) => [p.key, p.title["en-US"], null]));
      }, 600_000);
    });
  });
});
