/** The points to check: whole in every language, about places there are, in the shape Adminium takes. */
import { describe, expect, it } from "vitest";

import { buildManifest } from "../manifest/build.ts";
import { LOCALES } from "../manifest/labels.ts";
import { POINTS_TO_CHECK } from "./points-to-check.ts";

const { list, repository } = POINTS_TO_CHECK;
const TEXTS = ["title", "does", "why", "choice"] as const;
const words = import.meta.glob<Record<string, string>>("../../translations/{customer,staff}/en-US.json", { eager: true, import: "default" });
const all = import.meta.glob<Record<string, string>>("../../translations/{customer,staff}/*.json", { eager: true, import: "default" });
const served = (file: string) => all[`../../translations/${file}.json`]!;
const wordsOf = (part: string) => Object.entries(words).find(([path]) => path.includes(`/${part}/`))?.[1] ?? {};
const manifest = buildManifest() as unknown as {
  points: unknown;
  legal: { kinds: string[] };
  seeds: { table: string; rows: Record<string, unknown>[] }[];
  roles: { permissions: string[] }[];
  requiredSchema: { tables: { ref: string; columns: { ref: string; default?: unknown; rules?: { validation?: { max?: number } } }[] }[] };
};
const column = (name: string) => {
  const [table, ref] = name.split(".");
  return manifest.requiredSchema.tables.find((t) => t.ref === table)?.columns.find((c) => c.ref === ref);
};

/** No fright, and no promise: not what it costs to be wrong, nor that somebody checked it or nobody need to. */
const NEVER = /\bpenalt|\bfines?\b|strafe|\bbu(ß|ss)geld|pénalit|\bamende|\bbøde|\bpokut|غرامة|罚款|罰款|(no|without an?) (lawyer|tax advis|accountant)|(keinen|ohne) (Anwalt|Steuerberat)|guarantee that|legally (safe|compliant)|rechtssicher|—/i;

describe("the points to check", () => {
  it("are each named once, with who to ask, and nothing Adminium does not take", () => {
    expect(list.length).toBeGreaterThan(0);
    expect(list.length).toBeLessThanOrEqual(100);
    expect(new Set(list.map((p) => p.key)).size).toBe(list.length);
    for (const p of list) {
      expect(p.key).toMatch(/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/);
      expect(Number.isInteger(p.rev) && p.rev >= 1, p.key).toBe(true);
      expect(["lawyer", "tax"], p.key).toContain(p.ask);
      for (const code of p.countries ?? []) expect(code, p.key).toMatch(/^[A-Z]{2}$/);
      expect(Object.keys(p).filter((k) => !["key", "rev", "ask", "countries", "where", ...TEXTS].includes(k)), p.key).toEqual([]);
    }
  });

  it("are written in the eight languages, within the length Adminium takes, with no fright and no promise", () => {
    for (const p of list) {
      for (const field of TEXTS) {
        expect(Object.keys(p[field]).sort(), `${p.key} ${field}`).toEqual([...LOCALES].sort());
        for (const tag of LOCALES) {
          const text = p[field][tag];
          const at = `${p.key} ${field} ${tag}`;
          expect(text.trim(), at).toBe(text);
          expect(text.length, at).toBeGreaterThan(0);
          expect(text.length, at).toBeLessThanOrEqual(field === "title" ? 120 : 1000);
          expect(text, at).not.toMatch(NEVER);
          if (tag !== "en-US") expect(text, at).not.toBe(p[field]["en-US"]);
        }
      }
    }
  });

  it("are about a text, words or a setting there is", () => {
    for (const p of list) {
      expect((p.where ?? []).length, p.key).toBeLessThanOrEqual(6);
      for (const where of p.where ?? []) {
        const [kind, name = "", key = ""] = where.split(":");
        if (kind === "legal") expect(manifest.legal.kinds, where).toContain(name);
        else if (kind === "setting") expect(column(name), where).toBeDefined();
        else {
          expect(kind, where).toBe("words");
          expect(Object.keys(wordsOf(name)), where).toContain(key);
        }
      }
    }
  });

  it("are in the manifest, suggested to this app's repository", () => {
    expect(manifest.points).toEqual(POINTS_TO_CHECK);
    expect(repository).toBe("https://github.com/Adminiumjs/support-desk");
  });

  it("say what the app does", () => {
    const point = (key: string) => list.find((p) => p.key === key)!;
    const settings = (ref: string) => column(`desk_settings.${ref}`)!;
    expect(["close_after_days", "unconfirmed_days", "per_person", "ratings_on"].map((ref) => settings(ref).default)).toEqual([7, 14, false, false]);
    expect(point("messages-waiting").does["en-US"]).toContain("14 at the start");
    // The accessibility page is hidden until its text is written: there is no text at the start.
    expect(settings("accessibility").default).toBeUndefined();
    // Only the privacy topic runs on the calendar, and the desk has one at the start.
    expect(manifest.seeds.find((s) => s.table === "topics")!.rows.filter((row) => row["kind"] === "privacy")).toHaveLength(1);
    // Nobody who works on the desk may take a message, a file or a ticket out of it.
    const held = manifest.roles.flatMap((r) => r.permissions);
    for (const table of ["tickets", "ticket_messages", "ticket_files", "ticket_notes"]) expect(held, table).not.toContain(`table:@${table}:delete`);
  });

  it("the words beside the form and the clock promise no more than the app does", () => {
    for (const tag of LOCALES) {
      const customer = served(`customer/${tag}`);
      // An address is used for more than the one answer: the next request, and "Did we help?" where a desk asks it.
      for (const key of ["privacySend", "privacyConfirm"]) expect(customer[key], `${tag} ${key}`).not.toMatch(/\bonly\b|\bnur\b|uniquement|\bkun\b|\bjen\b|فقط|仅|僅/);
      const staff = served(`staff/${tag}`);
      // A month that starts with the confirmed address isn't "from receipt".
      for (const key of ["why_privacy", "dpDue"]) expect(staff[key], `${tag} ${key}`).not.toMatch(/receipt|came in\.|nach Eingang|réception|modtagelsen|kom ind\.|přijetí|الاستلام|收到后|收到後/);
    }
  });
});
