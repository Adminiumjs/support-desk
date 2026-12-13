/**
 * `seeds/helpdesk.sample.json` is written from `src/sample/hearth.ts`
 * (`npm run sample`), and this keeps the two in step. It also holds the
 * sample to what the server takes from it: tables and columns of this app,
 * every `@ref` a label the sample or the install's starting rows give, every
 * `@person` one of the sample's people, and nothing secret written in.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { SEEDS } from "../manifest/seeds.ts";
import { TABLES } from "../manifest/tables.ts";
import { londonToUtc, SAMPLE_PEOPLE, sampleBundle, WORLD } from "./hearth.ts";
import { MANUAL_FILE, manualPdf } from "./manual.ts";

const FILE = join(__dirname, "..", "..", "seeds", "helpdesk.sample.json");
const bundle = sampleBundle();
type Row = Record<string, unknown>;

/**
 * The columns no sample may write: secrets keyed with the install's own key.
 * The target clocks are written, counted by the engine's own clock
 * (`figures.test.ts` holds them to it).
 */
const NEVER_WRITTEN = ["link_code", "link_expires_at", "address_key", "message_key"];

describe("the sample file is what src/sample/ writes", () => {
  it("is byte for byte the module's output: run `npm run sample` after changing it", () => {
    expect(readFileSync(FILE, "utf8") === `${JSON.stringify(bundle)}\n`).toBe(true);
  });

  it("ships the thermostat's manual as `manual.ts` draws it, under the sha256 the bundle names", () => {
    const shipped = readFileSync(join(__dirname, "..", "..", MANUAL_FILE));
    expect(shipped.equals(manualPdf())).toBe(true);
    expect(bundle.assets).toEqual({ "manual:thermostat": { file: MANUAL_FILE, sha256: createHash("sha256").update(shipped).digest("hex") } });
    // A PDF by its first bytes, as the add checks it, and every page's text in the fonts every reader has.
    expect(shipped.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(shipped.toString("latin1")).toMatch(/\/BaseFont \/Helvetica /);
  });
});

describe("the sample is one the server takes", () => {
  it("writes only tables and columns of this app", () => {
    for (const table of bundle.tables) {
      const known = TABLES.find((t) => t.ref === table.ref);
      expect(known, table.ref).toBeDefined();
      const columns = new Set(known!.columns.map((c) => c.ref));
      const unknown = new Set(table.rows.flatMap((row) => Object.keys(row).filter((key) => !key.startsWith("@") && !columns.has(key))));
      expect([...unknown], table.ref).toEqual([]);
    }
  });

  it("points every @ref at a label written before it, and every @person at one of its people", () => {
    const labels = new Set<string>();
    for (const seed of SEEDS) for (const row of seed.rows as Row[]) if (typeof row["@label"] === "string") labels.add(row["@label"]);
    const people = new Set(SAMPLE_PEOPLE.map((p) => p.key));
    const missing: string[] = [];
    // Rows go in one by one, so a row may name an earlier row of its own table (a follow-up, the earlier ticket).
    for (const table of bundle.tables) {
      for (const row of table.rows) {
        for (const value of Object.values(row)) {
          const target = value as { "@ref"?: string; "@person"?: string } | null;
          if (target?.["@ref"] !== undefined && !labels.has(target["@ref"])) missing.push(`${table.ref} → ${target["@ref"]}`);
          if (target?.["@person"] !== undefined && !people.has(target["@person"])) missing.push(`${table.ref} → @person ${target["@person"]}`);
        }
        if (typeof row["@label"] === "string") labels.add(row["@label"]);
      }
    }
    expect([...new Set(missing)]).toEqual([]);
  });

  it("writes nothing secret", () => {
    const written = bundle.tables.flatMap((t) => t.rows.flatMap((row) => Object.keys(row).filter((key) => NEVER_WRITTEN.includes(key)).map((key) => `${t.ref}.${key}`)));
    expect([...new Set(written)]).toEqual([]);
  });

  it("gives every person of the desk one of the app's roles", () => {
    expect(SAMPLE_PEOPLE.map((p) => [p.key, p.role])).toEqual([
      ["maya", "agent"],
      ["ingrid", "agent"],
      ["tunde", "lead"],
      ["rafael", "agent"],
      ["mei", "agent"],
      ["farah", "knowledge"],
      ["niamh", "admin"],
    ]);
  });

  it("carries Hearth's 420 tickets with every message, note and event of them", () => {
    const count = (ref: string) => bundle.tables.find((t) => t.ref === ref)?.rows.length ?? 0;
    expect(count("tickets")).toBe(420);
    expect(count("ticket_messages") + count("ticket_chat_lines")).toBe((WORLD["MESSAGES"] as unknown[]).length);
    expect(count("ticket_notes")).toBe((WORLD["NOTES"] as unknown[]).length);
    expect(count("ticket_events")).toBe((WORLD["EVENTS"] as unknown[]).length);
  });
});

describe("Bristol's wall clock, as the instant it was", () => {
  it("is an hour ahead of UTC in summer and on UTC in winter, changing at 01:00 UTC on the last Sundays", () => {
    expect(londonToUtc("2026-08-19T17:27")).toBe("2026-08-19T16:27:00.000Z");
    expect(londonToUtc("2026-11-17T10:40")).toBe("2026-11-17T10:40:00.000Z");
    expect(londonToUtc("2026-03-29T00:30")).toBe("2026-03-29T00:30:00.000Z");
    expect(londonToUtc("2026-03-29T02:30")).toBe("2026-03-29T01:30:00.000Z");
    expect(londonToUtc("2026-10-25T00:30")).toBe("2026-10-24T23:30:00.000Z");
    expect(londonToUtc("2026-10-25T02:30")).toBe("2026-10-25T02:30:00.000Z");
  });
});
