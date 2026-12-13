/**
 * `npm run sample`: write the sample file from its one source (`src/sample/hearth.ts`),
 * and the thermostat's manual it ships from its own (`src/sample/manual.ts`).
 * `src/sample/sample.test.ts` fails when a file and its source disagree.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { sampleBundle } from "../src/sample/hearth.ts";
import { MANUAL_FILE, manualPdf } from "../src/sample/manual.ts";

export const SAMPLE_FILE = join(import.meta.dirname, "..", "seeds", "helpdesk.sample.json");
export const sampleText = (): string => `${JSON.stringify(sampleBundle())}\n`;

if (process.env["VITEST"] === undefined) {
  mkdirSync(join(import.meta.dirname, "..", "seeds"), { recursive: true });
  writeFileSync(SAMPLE_FILE, sampleText());
  mkdirSync(join(import.meta.dirname, "..", "seeds", "files"), { recursive: true });
  writeFileSync(join(import.meta.dirname, "..", MANUAL_FILE), manualPdf());
  console.info(`[sample] ${sampleBundle().tables.map((t) => `${t.ref} ${String(t.rows.length)}`).join(", ")}`);
}
