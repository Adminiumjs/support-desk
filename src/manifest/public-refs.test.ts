/*
 * The addresses the help centre reads its claimed entries at, held to
 * Adminium's own naming (its built server's `publicEntryRefs`, when a built
 * product is beside this repo or at ADMINIUM_REPO).
 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { describe, expect, it } from "vitest";

import { PUBLIC_ACCESS } from "./public.ts";
import { publicEntryRefs, publicRefOf } from "./public-refs.ts";
import { TABLES } from "./tables.ts";

const NAMES = Object.fromEntries(TABLES.map((t) => [t.ref, `helpdesk_${t.ref}`]));

describe("the public entries' addresses", () => {
  it("names the request link's tickets and ratings, and the signed-in customer's", () => {
    expect(publicRefOf(NAMES, "ticket", "tickets")).toBe("helpdesk_tickets_claimed");
    expect(publicRefOf(NAMES, "ticket", "ticket_ratings")).toBe("helpdesk_ticket_ratings_verified_2");
    expect(publicRefOf(NAMES, "customer", "tickets")).toBe("helpdesk_tickets_verified");
    expect(publicRefOf(NAMES, "customer", "ticket_ratings")).toBe("helpdesk_ticket_ratings_verified");
    expect(publicRefOf(NAMES, "ticket", "kb_articles")).toBeNull();
  });

  const server = join(process.env.ADMINIUM_REPO || fileURLToPath(new URL("../../../adminium", import.meta.url)), "apps", "server", "dist", "apps", "manifest-public.js");
  it.skipIf(!existsSync(server))("works them out as Adminium does", async () => {
    const real = (await import(/* @vite-ignore */ pathToFileURL(server).href)) as { publicEntryRefs(entries: unknown[], names: Record<string, string>): string[] };
    expect(publicEntryRefs(PUBLIC_ACCESS as never, NAMES)).toEqual(real.publicEntryRefs(PUBLIC_ACCESS as unknown as unknown[], NAMES));
    // Loading the built server's module graph is slow on a busy machine.
  }, 60_000);
});
