/**
 * A DESK SET UP ON 0.2.0 TAKES THIS RELEASE.
 *
 * 0.2.0 began every ticket's code with `HH-`, its sample company's letters.
 * On each engine: a desk with one of those tickets is updated in place; the
 * ticket keeps the code its customer was given and still takes their reply,
 * and the next ticket has the neutral prefix and the next number. A customer
 * can be erased there, too, by an Adminium that can.
 */
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { afterAll, describe, expect, it } from "vitest";

import { loadStaffDeskConfig, staffDeskPort } from "../desk/staff-port.ts";
import { TICKET_PREFIX } from "../ticket-code.ts";
import { ADMINIUM_REPO, appBundle, Caller, ENGINES, missing, ok, PORTS_PER_ENGINE, until, type Engine } from "./harness.ts";
import { MANIFEST_TEXT } from "./release.ts";
import { ADMIN, PORT_BASE, standUp, type Row, type Stand } from "./stand.ts";

const why = missing();
if (why !== null && process.env["ADMINIUM_REQUIRE_CONTRACT"] === "1") throw new Error(`the update contract must run here, and cannot: ${why}`);

/** This manifest, as the release it becomes when it still says 0.2.0 (a release moves the number last). */
const NOW = (() => {
  const manifest = JSON.parse(MANIFEST_TEXT) as { version: string };
  return manifest.version === "0.2.0" ? JSON.stringify({ ...manifest, version: "0.2.1" }) : MANIFEST_TEXT;
})();

/** This manifest as 0.2.0 wrote its codes (no sample: its codes are this release's). */
function before(): string {
  const manifest = JSON.parse(MANIFEST_TEXT) as { version: string; sampleData?: unknown; requiredSchema: { tables: { ref: string; columns: { ref: string; rules?: { format?: { prefix?: string }; personal?: boolean } }[] }[] } };
  const code = manifest.requiredSchema.tables.find((t) => t.ref === "tickets")!.columns.find((c) => c.ref === "code")!;
  code.rules!.format!.prefix = "HH-";
  // It did not say either that whether an address is confirmed is no personal data.
  delete manifest.requiredSchema.tables.find((t) => t.ref === "tickets")!.columns.find((c) => c.ref === "address_state")!.rules!.personal;
  manifest.version = "0.2.0";
  delete manifest.sampleData;
  return JSON.stringify(manifest);
}

interface GuestClient {
  adoptSession(session: { token: string; expiresAt: number; level?: "verified" }): void;
  desk: {
    send(form: Record<string, unknown>): Promise<{ ok: boolean }>;
    confirmAndOpen(token: string): Promise<{ request: { code: string; key: string; session: string; expiresAt: number } | null } | null>;
    request(code: string): Promise<{ messages: { side: string }[] } | null>;
    reply(code: string, input: { body: string; retryKey: string }): Promise<{ code: string | null }>;
  };
}

describe.skipIf(why !== null)(`a desk from 0.2.0${why === null ? "" : ` — skipped: ${why}`}`, () => {
  ENGINES.forEach(([engine, available], index) => {
    describe.skipIf(!available)(`on ${engine}`, () => {
      let stand: Stand;

      afterAll(async () => {
        await stand?.server.stop();
      });

      /** A guest's request from the web form, its confirm link pressed: its code, and the client that has it open. */
      const ask = async (email: string, retryKey: string): Promise<{ code: string; reader: GuestClient }> => {
        const { createPublicClient } = (await import(pathToFileURL(join(ADMINIUM_REPO, "packages", "public-client", "dist", "index.js")).href)) as { createPublicClient(o: unknown): GuestClient };
        const base = stand.server.base;
        const fromPage: typeof fetch = (input, init) => fetch(input, { ...init, headers: { ...(init?.headers as Record<string, string> | undefined), origin: base } });
        const surface = ok(await new Caller(base).get<{ publishableKey: string; publicKeys: Record<string, string> }>("/apps/helpdesk/customer/surface-config.json"));
        const guest = createPublicClient({ baseUrl: base, publishableKey: surface.publishableKey, fetch: fromPage });
        const topic = (await stand.rows("topics")).find((t) => t["public"] === true || t["public"] === 1)!;
        expect(await guest.desk.send({ subject: "Forgets the evening point", body: "It stays warm all night.", name: "Ruth Keller", email, topicId: String(topic["id"]), retryKey })).toMatchObject({ ok: true });
        const token = await until(async () => {
          const mails = (await (await fetch(`${stand.server.sink}/messages`)).json()) as { to?: unknown; text?: string; html?: string }[];
          const words = mails.filter((m) => JSON.stringify(m.to ?? "").includes(email)).map((m) => `${m.text ?? ""} ${m.html ?? ""}`).join(" ");
          return /\/confirm#([A-Za-z0-9_-]{16,})/.exec(words)?.[1];
        }, `the confirm mail to ${email}`, 60_000);
        const opened = (await guest.desk.confirmAndOpen(token))!.request!;
        const reader = createPublicClient({ baseUrl: base, publishableKey: surface.publicKeys[opened.key]!, fetch: fromPage });
        reader.adoptSession({ token: opened.session, expiresAt: opened.expiresAt, level: "verified" });
        return { code: opened.code, reader };
      };

      it("keeps the codes it gave out, takes replies on them, and numbers on under the new prefix", async () => {
        stand = await standUp(engine as Engine, PORT_BASE + 60 + index * PORTS_PER_ENGINE, "update", { sample: false, app: appBundle({ manifest: before() }) });
        ok(await stand.staff.put("/api/v1/public-api", { enabled: true }));
        ok(await stand.staff.put("/api/v1/settings/email", { publicOrigin: stand.server.base }));
        const [settings] = await stand.rows("desk_settings");
        ok(await stand.staff.patch(`${stand.data("desk_settings")}/${String(settings!["id"])}`, { values: { web_form_on: true } }));
        const old = await ask("ruth.keller@example.net", "contract-update-form-0001");
        expect(old.code).toBe("HH-1001");

        const app = appBundle({ manifest: NOW });
        const staged = await stand.staff.post(`/api/v1/apps/upload?expectedSha512=${encodeURIComponent(app.integrity)}`, app.buffer);
        expect([200, 201], JSON.stringify(staged.body).slice(0, 600)).toContain(staged.status);
        const plan = ok(await stand.staff.post<{ plan: { checksum: string; installable: boolean } }>("/api/v1/apps/plan", { key: app.key, version: app.version, connectionId: stand.connectionId })).plan;
        expect(plan.installable, JSON.stringify(plan).slice(0, 2000)).toBe(true);
        const updated = ok(await stand.staff.post<{ to: string; app: { rules?: { skipped: unknown[] } } }>("/api/v1/apps/helpdesk/update", { planChecksum: plan.checksum, publicAccess: true, publicWider: true, roleGrants: true, roleTables: true }));
        expect(updated.to).toBe(app.version);
        expect(updated.app.rules?.skipped ?? []).toEqual([]);
        await stand.staff.signIn(ADMIN.email, ADMIN.password);

        // The customer's open request, under the code they were given: their reply joins it.
        expect((await old.reader.desk.reply(old.code, { body: "It did it again.", retryKey: "contract-update-reply-01" })).code).toBe(old.code);
        expect((await old.reader.desk.request(old.code))!.messages.filter((m) => m.side === "customer")).toHaveLength(2);

        const next = await ask("jo.park@example.net", "contract-update-form-0002");
        expect(next.code).toBe(`${TICKET_PREFIX}1002`);
        expect((await stand.rows("tickets")).map((t: Row) => t["code"]).sort()).toEqual([next.code, old.code]);

        // The desk opens both by their codes.
        const admin = new Caller(stand.server.base, { origin: stand.server.base });
        await admin.signInToScreens(ADMIN.email, ADMIN.password);
        const fetchAdmin = admin.fetchAs();
        const config = await loadStaffDeskConfig((input, init) => fetchAdmin(String(input).endsWith("surface-config.json") ? "/apps/helpdesk/staff/surface-config.json" : input, init), "/");
        const port = staffDeskPort(config!, fetchAdmin, () => Promise.resolve(config));
        for (const code of [old.code, next.code]) expect((await port.ticket(code)).ticket.code).toBe(code);

        // An Adminium from before the list of people stops an erase at a ticket's words.
        const address = "jo.park@example.net";
        if (ok(await stand.staff.post<{ data: { people?: unknown[] } }>("/api/v1/privacy/find", { address })).data.people === undefined) return;
        ok(await stand.staff.post("/api/v1/privacy/erase", { address, confirm: address }));
        const kept = (await stand.rows("tickets")).find((t: Row) => t["code"] === next.code)!;
        expect([kept["email"], kept["name"], kept["address_state"]]).toEqual([null, null, "confirmed"]);
      }, 600_000);
    });
  });
});
