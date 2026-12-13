/**
 * `npm run manifest:check`: the manifest the modules write, put through the
 * vendored validator, every issue listed. Unlike the drift test it runs while
 * words are still missing, so a change is checked before its words are in.
 */
import { buildManifest } from "../src/manifest/build.ts";
import { untranslated } from "../src/manifest/labels.ts";
import { validateManifest } from "../src/testing/manifest/index.ts";

const result = validateManifest(buildManifest());
const words = untranslated();
if (result.ok) console.info("[manifest] valid");
else for (const issue of result.issues ?? []) console.error(`  ${issue.path}: ${issue.message}`);
for (const warning of result.warnings ?? []) console.warn(`  warning ${warning.path}: ${warning.message}`);
if (words.length > 0) console.info(`[manifest] ${String(words.length)} labels have no translation yet`);
process.exitCode = result.ok ? 0 : 1;
