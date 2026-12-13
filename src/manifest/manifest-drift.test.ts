/**
 * `manifest.json` is written from `src/manifest/` (`npm run manifest`), and
 * this is what keeps the two from drifting: an edit to a module that was not
 * written out, or a hand edit to the file, fails here with the fix named.
 *
 * It also holds the manifest's own promises that the validator cannot see:
 * every label in all eight languages, and the lists the desk's people and team
 * rules are drawn from naming columns and tables that are there.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { buildManifest, manifestText } from "./build.ts";
import { LOCALES, unusedWords } from "./labels.ts";
import { ROLES } from "./roles.ts";
import { DESK_TICKET_WORKLOAD, DESK_WORKLOAD as FIXED_WORKLOAD } from "../testing/manifest/desk-shape.ts";
import { DESK, DESK_TABLES, DESK_WORKLOAD, TABLES, TEAM_REACH_TABLES } from "./tables.ts";

const FILE = join(__dirname, "..", "..", "manifest.json");

type Json = Record<string, unknown>;
const manifest = buildManifest() as Json & { requiredSchema: { tables: (Json & { ref: string; columns: (Json & { ref: string })[] })[] } };
const table = (ref: string) => manifest.requiredSchema.tables.find((t) => t.ref === ref);

describe("manifest.json is what src/manifest/ writes", () => {
  it("is byte for byte the modules' output: run `npm run manifest` after changing them", () => {
    expect(readFileSync(FILE, "utf8") === manifestText()).toBe(true);
  });
});

describe("every word a person reads is in all eight languages", () => {
  it("labels every table, column and choice in each language", () => {
    const labels: unknown[] = [];
    const walk = (value: unknown, key: string): void => {
      if (Array.isArray(value)) value.forEach((v) => walk(v, key));
      else if (value !== null && typeof value === "object") {
        const record = value as Json;
        if (["label", "labelPlural"].includes(key) || (key === "labels" && "en-US" in record)) labels.push(record);
        for (const [k, v] of Object.entries(record)) walk(v, k);
      }
    };
    walk(manifest.requiredSchema, "");
    walk(manifest["navGroups"], "");
    expect(labels.length).toBeGreaterThan(150);
    for (const label of labels) expect(Object.keys(label as Json).sort()).toEqual([...LOCALES].sort());
  });

  it("keeps no word in translations/manifest/ that no label asks for", () => {
    expect(unusedWords()).toEqual([]);
  });

  it("titles every page in each language", () => {
    for (const page of manifest["pages"] as { ref: string; titles: Json }[]) {
      expect(Object.keys(page.titles).sort(), page.ref).toEqual(LOCALES.filter((tag) => tag !== "en-US").sort());
    }
  });
});

describe("the desk's lists name what is there", () => {
  it("maps every one of the desk's 27 keys to a table of this app", () => {
    expect(Object.keys(DESK_TABLES)).toHaveLength(27);
    for (const [key, ref] of Object.entries(DESK_TABLES)) expect(table(ref), key).toBeDefined();
    expect(table("tickets")!["desk"]).toEqual(DESK);
  });

  it("names every column that holds a member of staff as a person column, the desk's own or the app's", () => {
    // Who a staff member is, and which teams they are on: neither says whose work a row is.
    const notWork = new Set(["agents.user_id", "team_members.agent_id"]);
    const fixed = [
      ...DESK_TICKET_WORKLOAD.map((column) => `tickets.${column}`),
      ...Object.entries(FIXED_WORKLOAD).flatMap(([key, columns]) => (columns ?? []).map((column) => `${DESK_TABLES[key as keyof typeof DESK_TABLES]}.${column}`)),
    ];
    const named = DESK_WORKLOAD.map((one) => `${one.table}.${one.column}`);
    const holdsStaff = manifest.requiredSchema.tables.flatMap((t) =>
      t.columns.filter((c) => (c["rules"] as Json | undefined)?.["staff"] === true || c["references"] === "agents").map((c) => `${t.ref}.${c.ref}`),
    );
    expect([...fixed, ...named, ...notWork].sort()).toEqual([...holdsStaff].sort());
    expect(named.filter((one) => fixed.includes(one))).toEqual([]);
  });

  it("keeps an agent to their team's rows on every table read through a ticket", () => {
    const agent = ROLES.find((r) => r.key === "agent")!;
    for (const ref of TEAM_REACH_TABLES) {
      expect(TABLES.find((t) => t.ref === ref), ref).toBeDefined();
      expect(((agent as { limits?: Record<string, { rows?: { read?: unknown } }> }).limits ?? {})[ref]?.rows?.read, ref).toEqual({ reach: "own" });
    }
  });
});
