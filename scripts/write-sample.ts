/**
 * `npm run sample`: write the sample file from its one source (`src/sample/hearth.ts`),
 * and the thermostat's manual it ships from its own (`src/sample/manual.ts`).
 * the help centre's customer-side cut of it (`src/help/help-sample.json`, from `src/help/sample-data.ts`),
 * the desk's queue cut (`src/desk/desk-sample.json`) and its tickets' threads (`src/desk/desk-threads.json`), both from `src/desk/sample-data.ts`,
 * the desk's records (`src/desk/desk-records.json`, from `src/desk/records-data.ts`),
 * and the desk's setup and what its reports count (`src/desk/desk-setup.json`, from `src/desk/setup-data.ts`).
 * `src/sample/sample.test.ts` and `src/help/sample-data.test.ts` fail when a file and its source disagree.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { deskRecordsOf } from "../src/desk/records-data.ts";
import { deskSampleOf, deskThreadsOf } from "../src/desk/sample-data.ts";
import { deskSetupOf } from "../src/desk/setup-data.ts";
import { helpSampleOf } from "../src/help/sample-data.ts";
import world from "../src/sample/hearth-world.json" with { type: "json" };
import { sampleBundle } from "../src/sample/hearth.ts";
import { MANUAL_FILE, manualPdf } from "../src/sample/manual.ts";

export const SAMPLE_FILE = join(import.meta.dirname, "..", "seeds", "helpdesk.sample.json");
export const sampleText = (): string => `${JSON.stringify(sampleBundle())}\n`;
export const HELP_SAMPLE_FILE = join(import.meta.dirname, "..", "src", "help", "help-sample.json");
export const DESK_SAMPLE_FILE = join(import.meta.dirname, "..", "src", "desk", "desk-sample.json");
export const deskSampleText = (): string => `${JSON.stringify(deskSampleOf(sampleBundle() as never, world as never))}\n`;
export const DESK_THREADS_FILE = join(import.meta.dirname, "..", "src", "desk", "desk-threads.json");
export const deskThreadsText = (): string => `${JSON.stringify(deskThreadsOf(sampleBundle() as never))}\n`;
export const DESK_RECORDS_FILE = join(import.meta.dirname, "..", "src", "desk", "desk-records.json");
export const deskRecordsText = (): string => `${JSON.stringify(deskRecordsOf(sampleBundle() as never, world as never))}\n`;
export const DESK_SETUP_FILE = join(import.meta.dirname, "..", "src", "desk", "desk-setup.json");
export const deskSetupText = (): string => `${JSON.stringify(deskSetupOf(sampleBundle() as never))}\n`;
export const helpSampleText = (): string => `${JSON.stringify(helpSampleOf(sampleBundle() as never), null, 1)}\n`;

if (process.env["VITEST"] === undefined) {
  mkdirSync(join(import.meta.dirname, "..", "seeds"), { recursive: true });
  writeFileSync(SAMPLE_FILE, sampleText());
  mkdirSync(join(import.meta.dirname, "..", "seeds", "files"), { recursive: true });
  writeFileSync(join(import.meta.dirname, "..", MANUAL_FILE), manualPdf());
  writeFileSync(HELP_SAMPLE_FILE, helpSampleText());
  writeFileSync(DESK_SAMPLE_FILE, deskSampleText());
  writeFileSync(DESK_THREADS_FILE, deskThreadsText());
  writeFileSync(DESK_RECORDS_FILE, deskRecordsText());
  writeFileSync(DESK_SETUP_FILE, deskSetupText());
  console.info(`[sample] ${sampleBundle().tables.map((t) => `${t.ref} ${String(t.rows.length)}`).join(", ")}`);
}
