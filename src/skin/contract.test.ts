/**
 * THE HELP CENTRE'S SKIN CONTRACT, HELD AS DATA.
 *
 *  - `public/skin-contract.json` is a contract the kit reads, with no problem.
 *  - Its three built-in looks, its derived accent at 12 in both themes, and its
 *    rules screens are the ones the designs settle.
 *  - The header's props are the business's name and logo, the search, the
 *    language, the account link and New request; the footer holds the support
 *    hours only (status, preferences and the legal band are the help centre's).
 *  - A minor only adds: every released contract in `skin-contracts/` stays
 *    additive to the current one, and the current one is released as it is.
 *
 * The help centre's own code speaks it once its screens are built; the kit's
 * conformance check then holds the two together.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { contractProblems, parseContract, type SkinContract } from "@adminiumjs/skin-kit";
import { assertAdditive } from "@adminiumjs/skin-kit/testing";
import { describe, expect, it } from "vitest";

import { buildManifest } from "../manifest/build.ts";

const root = join(__dirname, "..", "..");
const read = (path: string): unknown => JSON.parse(readFileSync(join(root, path), "utf8"));
const contract = read("public/skin-contract.json") as SkinContract;

describe("the help centre's skin contract", () => {
  it("is one the kit reads, on kit 1.3", () => {
    expect(contractProblems(contract)).toEqual([]);
    expect(parseContract(contract).kit).toBe("1.3");
  });

  it("offers the three built-in looks, none of them called after the sample business", () => {
    expect(contract.looks).toEqual([
      { id: "hearth", name: "Front Desk", author: "the Support Desk authors" },
      { id: "editorial", name: "Editorial", author: "the Support Desk authors" },
      { id: "lantern", name: "Lantern", author: "the Support Desk authors" },
    ]);
  });

  it("derives the soft accent at 12 in both themes", () => {
    expect(contract.derived).toEqual({ "--accent-soft": ["--accent", "--surface", { light: 12, dark: 12 }] });
  });

  it("gives the header and the footer exactly the props the designs settle", () => {
    expect(Object.keys(contract.slots["header"]!.props)).toEqual(["name", "logo", "search", "language", "account", "newRequest"]);
    expect(Object.keys(contract.slots["footer"]!.props)).toEqual(["hours"]);
    expect(contract.rulesSlots).toEqual(["announcement", "header", "footer"]);
  });

  it("makes every screen a rules screen (tier B: a look draws only the frame)", () => {
    expect(contract.screens).toEqual({
      rules: ["home", "help", "new", "requests", "status", "confirm", "signin", "code", "confirmed", "legal-notice", "privacy", "accessibility", "not-found"],
      bare: [],
    });
  });

  it("is the contract the help centre's frontend declares, on every install", () => {
    const customer = (buildManifest()["frontends"] as { side: string; skin?: { contract: string }; instances?: boolean }[]).find((f) => f.side === "customer")!;
    expect(customer.skin).toEqual({ contract: contract.contract });
    expect(customer.instances).toBe(true);
  });

  it("names only routes the help centre's frontend has", () => {
    const customer = (buildManifest()["frontends"] as { side: string; routes: Record<string, string> }[]).find((f) => f.side === "customer")!;
    expect(contract.routes).toEqual(Object.keys(customer.routes));
  });

  it("keeps every released contract, each additive to the current one", () => {
    const released = readdirSync(join(root, "skin-contracts")).filter((name) => name.endsWith(".json")).sort();
    expect(released).toContain(`${contract.contract}.json`);
    expect(read(`skin-contracts/${contract.contract}.json`)).toEqual(contract);
    for (const name of released) assertAdditive(read(`skin-contracts/${name}`) as SkinContract, contract);
  });
});
