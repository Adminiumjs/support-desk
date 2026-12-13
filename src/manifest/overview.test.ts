/**
 * The Support Overview's cards are ones Adminium's widgets draw as written.
 *
 * A widget reads a card's config with its own schema and, on a field it does
 * not know, drops the field quietly and draws its default: a misspelt icon
 * or a format the card has not got would ship unseen. A binding the server
 * cannot read fails only when the page is opened. So each card is read here
 * by the product's own built widgets: its config with no warning, and its
 * binding as the server's query descriptor.
 *
 * The widgets are loaded by path from a sibling checkout, as the validator
 * is (`manifest.test.ts`). With no product beside this repo the block is
 * skipped; CI sets `ADMINIUM_REQUIRE_VALIDATOR`, which makes it a failure.
 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { beforeAll, describe, expect, it } from "vitest";

import { OVERVIEW_LAYOUT } from "./overview.ts";

const PRODUCT = process.env.ADMINIUM_REPO || fileURLToPath(new URL("../../../adminium", import.meta.url));
const WIDGETS = join(PRODUCT, "packages", "widgets", "dist");
const built = existsSync(join(WIDGETS, "index.js")) && existsSync(join(WIDGETS, "page-config", "index.js"));
const required = process.env.ADMINIUM_REQUIRE_VALIDATOR === "true";

type Card = { i: string; widget: string; config: Record<string, unknown> & { binding?: Record<string, unknown> } };
const cards = OVERVIEW_LAYOUT.items as unknown as Card[];

it.skipIf(!required)("has the product's built widgets that CI promised", () => {
  expect(built, `ADMINIUM_REQUIRE_VALIDATOR is set, so ${WIDGETS} must be built`).toBe(true);
});

describe.skipIf(!built)("every card of the Support Overview is one the widgets read as written", () => {
  let widgets: { validateInstanceConfig: (id: string, config: unknown) => { warnings: { path: string; message: string }[] } };
  let pages: { queryDescriptorSchema: { safeParse: (value: unknown) => { success: boolean; error?: { issues: unknown[] } } } };
  // The widgets' whole build is read once: it takes some seconds.
  beforeAll(async () => {
    widgets = (await import(pathToFileURL(join(WIDGETS, "index.js")).href)) as typeof widgets;
    pages = (await import(pathToFileURL(join(WIDGETS, "page-config", "index.js")).href)) as typeof pages;
  }, 60_000);

  it("gives each widget a config it keeps whole", () => {
    // As installed: the install writes the connection into each binding.
    const installed = (card: Card) => (card.config.binding === undefined ? card.config : { ...card.config, binding: { connectionId: "installed", ...card.config.binding } });
    const warned = cards.flatMap((card) => widgets.validateInstanceConfig(card.widget, installed(card)).warnings.map((w) => `${card.i}: ${w.path} ${w.message.slice(0, 120)}`));
    expect(warned).toEqual([]);
  });

  it("binds each card to a query the server reads", () => {
    const unread = cards
      .filter((card) => card.config.binding !== undefined)
      .flatMap((card) => {
        // The install writes the connection in.
        const read = pages.queryDescriptorSchema.safeParse({ connectionId: "installed", ...card.config.binding });
        return read.success ? [] : [`${card.i}: ${JSON.stringify(read.error?.issues).slice(0, 300)}`];
      });
    expect(unread).toEqual([]);
    expect(cards.filter((card) => card.config.binding === undefined).map((card) => card.i)).toEqual([]);
  });

  it("asks the desk for each of its four figures", () => {
    const asked = cards.flatMap((card) => (card.config.binding?.["kind"] === "desk-figures" ? [(card.config.binding["desk"] as { figure: string }).figure] : []));
    expect([...new Set(asked)].sort()).toEqual(["needs-you", "tiles", "topics", "weeks"]);
  });
});
