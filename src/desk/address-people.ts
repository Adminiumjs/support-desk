/**
 * WHO A CUSTOMER'S ADDRESS MAY MEAN.
 *
 * One address can be several people's: a couple's, or a parent's who gets a
 * child's mail. Adminium says who (`POST /privacy/find`, `people`), and an
 * export or an erase then names whom it is about; without a name nothing is
 * done. An Adminium from before that list answers without it, and is asked by
 * the address alone, as it always was.
 */
import type { AddressPeople, AddressPerson } from "./records-port.ts";

/** This app, as Adminium names it beside a person. */
const APP_KEY = "helpdesk";

type Row = Record<string, unknown>;
const record = (v: unknown): Row => (v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Row) : {});
const text = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v : null);

/** Two spellings of one name, as Adminium compares them. */
const plain = (name: string | null): string => (name ?? "").normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();

/** Adminium's answer as the screens read it; null when it keeps no such list. `customer`: this desk's own, by name. */
export function addressPeople(found: unknown, customer: string): AddressPeople | null {
  const doc = record(found);
  if (!Array.isArray(doc["people"])) return null;
  const people = doc["people"].map(record).map((p): AddressPerson => {
    const places = (Array.isArray(p["places"]) ? p["places"] : []).map(record).map((one) => ({ app: text(one["app"]) ?? "", label: text(one["label"]) ?? "" }));
    const name = text(p["name"]);
    return {
      id: String(p["id"]),
      name,
      by: p["by"] === "letters" || p["by"] === "child" || p["by"] === "address" ? p["by"] : "own",
      maybe: p["maybe"] === true,
      places,
      customer: p["by"] !== "child" && plain(name) !== "" && plain(name) === plain(customer) && places.some((one) => one.app === APP_KEY),
    };
  });
  return { people, more: typeof doc["more"] === "number" ? doc["more"] : 0 };
}

/** Whether somebody has to say who is meant: more than one person, or one who only may be. */
export const mustChoose = (found: AddressPeople | null): found is AddressPeople => found !== null && (found.people.length > 1 || found.people.some((p) => p.maybe));

/** Ticked to begin with: the only one whose address it may be. Among several, nobody; and never what carries no name, beside somebody named. */
export function tickedAtFirst(found: AddressPeople | null): string[] {
  const people = found?.people ?? [];
  const named = people.filter((p) => p.by !== "child" && p.by !== "address");
  const own = named.length > 0 || people.length > 1 ? named : people;
  return own.length === 1 && !own[0]!.maybe ? [own[0]!.id] : [];
}

/** What is typed again to confirm an erase of the ticked ones: the name of a single one, else the address they share. */
export function confirmWord(found: AddressPeople, ticked: readonly string[], address: string): string {
  const [one, ...more] = found.people.filter((p) => ticked.includes(p.id));
  return more.length === 0 && one !== undefined && one.name !== null ? one.name : address;
}
