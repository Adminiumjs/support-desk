#!/usr/bin/env node
/**
 * Re-vendor `src/desk-core/` from the Adminium product checkout.
 *
 * The desk's pure core (`packages/manifest/src/desk/`: the working calendar,
 * the target clocks and the report figures) is the code the engine counts a
 * ticket's clocks and works out its Reports with. The sample's clock rounds
 * and ticket stamps are made with it, and the figures test reads the sample
 * through it, so the numbers this app ships are the engine's own.
 *
 * It is a copy for the reason the validator is one (`sync-manifest-validator.mjs`):
 * `@adminium/manifest` is on no registry, and this app builds from a clean
 * clone. The core imports nothing outside its own folder, not even zod, so
 * it may sit beside the shipped code and the app's own screens may read a
 * clock with it. The only edits are the provenance header and `.js`
 * specifiers becoming `.ts`. Any other import is refused, never guessed.
 *
 *   node scripts/sync-desk-core.mjs [--check]
 *
 * `--check` writes nothing and exits non-zero when a copy is out of date.
 */
import { existsSync, readFileSync, readdirSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const repo = join(dirname(fileURLToPath(import.meta.url)), "..");
const product = process.env.ADMINIUM_REPO ?? join(repo, "..", "adminium");
const SOURCE = "packages/manifest/src/desk";
const dest = join(repo, "src", "desk-core");
const check = process.argv.includes("--check");

if (!existsSync(join(product, SOURCE))) {
  console.info(`[sync-desk-core] no ${SOURCE} in ${product}. Clone Adminium beside this repo or set ADMINIUM_REPO. Nothing to do.`);
  process.exit(0);
}

const files = readdirSync(join(product, SOURCE))
  .filter((base) => base.endsWith(".ts") && !base.endsWith(".test.ts"))
  .sort();
const names = new Set(files);

function vendor(base) {
  const srcRel = `${SOURCE}/${base}`;
  const text = readFileSync(join(product, srcRel), "utf8");
  const header =
    `/*\n * VENDORED VERBATIM from ${srcRel}.\n` +
    ` * Never hand-edit this copy: change the monorepo package and re-run\n` +
    ` * \`node scripts/sync-desk-core.mjs\`. The only edit is \`.js\` specifiers\n` +
    ` * becoming \`.ts\`.\n */`;
  let out = text.replace(/^\/\/ SPDX-License-Identifier:[^\n]*\n/, `${header}\n`);
  if (out === text) out = `${header}\n${text}`;
  out = out.replace(/(['"])(\.\/[^'"]*?)\.js\1/g, "$1$2.ts$1");
  for (const [, spec] of out.matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)) {
    if (!spec.startsWith("./") || !names.has(spec.slice(2))) throw new Error(`${srcRel} imports "${spec}", which is not one of the desk core's own files.`);
  }
  return out;
}

let stale = 0;
if (!check) mkdirSync(dest, { recursive: true });
for (const base of files) {
  let next;
  try {
    next = vendor(base);
  } catch (error) {
    console.error(`\n✖ ${error instanceof Error ? error.message : String(error)}\n`);
    process.exit(1);
  }
  const path = join(dest, base);
  const current = existsSync(path) ? readFileSync(path, "utf8") : null;
  if (current === next) continue;
  stale += 1;
  if (check) console.error(`✖ ${base} is out of date with ${SOURCE}/${base}`);
  else {
    writeFileSync(path, next);
    console.log(`↻ ${base}  ← ${SOURCE}/${base}`);
  }
}
const extra = existsSync(dest) ? readdirSync(dest).filter((base) => base.endsWith(".ts") && !names.has(base)) : [];
for (const base of extra) {
  stale += 1;
  console.error(`✖ ${base} is in the copy and no longer in ${SOURCE}: remove it`);
}

if (stale === 0) console.log("✓ the vendored desk core matches the product.");
else if (check || extra.length > 0) {
  if (check) console.error("\nRun `node scripts/sync-desk-core.mjs` to re-vendor.");
  process.exit(1);
}
