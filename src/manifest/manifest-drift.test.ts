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
import { DESK_TABLES, PERSON_COLUMNS, TABLES, TEAM_REACH_TABLES } from "./tables.ts";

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
  it("maps every one of the desk's 26 keys to a table of this app", () => {
    expect(Object.keys(DESK_TABLES)).toHaveLength(26);
    for (const [key, ref] of Object.entries(DESK_TABLES)) expect(table(ref), key).toBeDefined();
    expect(table("tickets")!["desk"]).toEqual({ version: 1, tables: DESK_TABLES });
  });

  it("marks only columns that hold a member of staff: their account, or their agent row", () => {
    for (const [ref, column] of PERSON_COLUMNS) {
      const mark = `${ref}.${column}`;
      const found = table(ref)?.columns.find((c) => c.ref === column);
      expect(found, mark).toBeDefined();
      const account = (found!["rules"] as Json | undefined)?.["staff"] === true;
      const agent = found!["references"] === "agents";
      expect(account || agent, mark).toBe(true);
    }
  });

  it("keeps an agent to their team's rows on every table read through a ticket", () => {
    const agent = ROLES.find((r) => r.key === "agent")!;
    for (const ref of TEAM_REACH_TABLES) {
      expect(TABLES.find((t) => t.ref === ref), ref).toBeDefined();
      expect(((agent as { limits?: Record<string, { rows?: { read?: unknown } }> }).limits ?? {})[ref]?.rows?.read, ref).toEqual({ reach: "own" });
    }
  });
});
