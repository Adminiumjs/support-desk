import { describe, expect, it } from "vitest";

import { addressPeople, confirmWord, mustChoose, tickedAtFirst } from "./address-people.ts";

const person = (id: string, name: string | null, more: Record<string, unknown> = {}) => ({ id, by: "own", maybe: false, name, places: [{ app: "helpdesk", label: "Customers" }], holds: [], ...more });
const of = (...people: unknown[]) => addressPeople({ people, more: 0 }, "Bram Visser")!;

describe("who a customer's address may mean", () => {
  it("is not said by an Adminium that keeps no list", () => {
    expect(addressPeople({ address: "bram@example.org", found: true, sources: [] }, "Bram Visser")).toBeNull();
    expect([mustChoose(null), tickedAtFirst(null)]).toEqual([false, []]);
  });

  it("is one person: nothing to choose", () => {
    const found = of(person("a", "Bram Visser"));
    expect([mustChoose(found), tickedAtFirst(found)]).toEqual([false, ["a"]]);
  });

  it("is several: nobody is ticked, and the desk's own customer is marked by name, however it is spelled", () => {
    const found = of(person("a", "bram  visser"), person("b", "Lena Visser"), person("c", "Bram Visser", { places: [{ app: "shop", label: "Customers" }] }), person("d", null, { by: "address", places: [] }));
    expect(found.people.map((p) => p.customer)).toEqual([true, false, false, false]);
    expect([mustChoose(found), tickedAtFirst(found)]).toEqual([true, []]);
  });

  it("is a parent and their child: the parent is ticked, the child can be", () => {
    const found = of(person("a", "Bram Visser"), person("k", "Mia Visser", { by: "child" }));
    expect([mustChoose(found), tickedAtFirst(found), found.people[1]!.customer]).toEqual([true, ["a"], false]);
  });

  it("is one person beside rows with nobody's name: the person is ticked, the rows are not", () => {
    const found = of(person("a", "Bram Visser"), person("d", null, { by: "address" }));
    expect([mustChoose(found), tickedAtFirst(found), found.people[1]!.customer]).toEqual([true, ["a"], false]);
    expect(tickedAtFirst(of(person("d", null, { by: "address" }), person("k", "Mia Visser", { by: "child" })))).toEqual([]);
    expect(tickedAtFirst(of(person("d", null, { by: "address" })))).toEqual(["d"]);
  });

  it("is confirmed by the name of a single one ticked, else by the address", () => {
    const found = of(person("a", "Bram Visser"), person("b", "Lena Visser"), person("d", null, { by: "address" }));
    expect(confirmWord(found, ["b"], "bram@example.org")).toBe("Lena Visser");
    expect(confirmWord(found, ["a", "b"], "bram@example.org")).toBe("bram@example.org");
    expect(confirmWord(found, ["d"], "bram@example.org")).toBe("bram@example.org");
  });
});
