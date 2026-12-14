/*
 * The address each public entry is served at, worked out as Adminium names
 * them: the table's real name, then `_claimed` for an entry a claim opens
 * (or one read through a parent or a session below "verified"), `_verified`
 * for one read at "verified", and `_2`, `_3`… for a second of the same, in
 * the order the manifest lists them. The surface config gives only the real
 * names, so a page that reads through a claimed entry works its address out
 * here; `public-refs.test.ts` holds this to Adminium's own rule.
 */
import { PUBLIC_ACCESS } from "./public.ts";

interface EntryShape {
  table: string;
  key?: string;
  kind?: string;
  path?: string;
  unlockBy?: unknown;
  claim?: unknown;
  claimedBy?: unknown;
  visibleWith?: unknown;
  level?: string;
}

const REF = /^[a-z][A-Za-z0-9_]*$/;

/** A real table name as the start of an address. */
function baseOf(real: string): string {
  if (REF.test(real)) return real;
  const plain = real.replace(/[^A-Za-z0-9_]+/g, "_").replace(/^_+|_+$/g, "").toLowerCase();
  return /^[a-z]/.test(plain) ? plain : `t_${plain}`;
}

/** The address of each entry, in order, from the tables' real names (by the app's short names). */
export function publicEntryRefs(entries: readonly EntryShape[], names: Readonly<Record<string, string>>): string[] {
  const taken = new Set<string>();
  return entries.map((entry) => {
    const real = baseOf(names[entry.table] ?? entry.table);
    const sessionOnly = entry.level !== undefined && entry.claim === undefined && entry.claimedBy === undefined && entry.visibleWith === undefined;
    const throughSomeone = entry.claimedBy !== undefined || entry.visibleWith !== undefined || sessionOnly;
    const base =
      entry.path !== undefined
        ? entry.path.slice(1)
        : entry.kind === "availability"
          ? `${real}_availability`
          : entry.unlockBy !== undefined
            ? `${real}_unlocked`
            : entry.claim !== undefined || (throughSomeone && entry.level !== "verified")
              ? `${real}_claimed`
              : throughSomeone
                ? `${real}_verified`
                : real;
    let ref = base;
    for (let n = 2; taken.has(ref); n += 1) ref = `${base}_${String(n)}`;
    taken.add(ref);
    return ref;
  });
}

/**
 * Where a table is read and written through one key: `customer` (a signed-in
 * customer) or `ticket` (a request's own link). Null when that key has no
 * entry on the table.
 */
export function publicRefOf(names: Readonly<Record<string, string>>, key: "customer" | "ticket", table: string): string | null {
  const entries = PUBLIC_ACCESS as readonly EntryShape[];
  const refs = publicEntryRefs(entries, names);
  const at = entries.findIndex((e) => e.table === table && (e.key ?? "customer") === key);
  return at === -1 ? null : refs[at]!;
}
