/**
 * THE SLOTS THIS HELP DESK MOUNTS, and what it draws where nothing fills one.
 *
 * ── ONE OF THIRTEEN ────────────────────────────────────────────────────────
 *
 * `vendor/host/slots.ts` carries the CLOSED REGISTRY — every place in any
 * Adminium app an add-on may reach. The desk mounts one of them:
 *
 *   `record.actions`         act on the record in front of you. Here that is
 *                            the RETURN a ticket is about, on the ticket's
 *                            rail, and the act (a prepaid label, a pickup)
 *                            is the agent's to take for the customer.
 *
 * And not, for now:
 *
 *   `order.dispatch.panel`   its payload's origin is the business's own postal
 *                            address, which the desk does not keep. See
 *                            `records.ts`.
 *   `settings.add-on.panel`  an add-on's own form belongs on the desk's Setup
 *                            pages, which are not built yet. It comes with them.
 *   `order.dispatch.actions` a warehouse surface; the desk has none.
 */

import {
  HOSTED_SLOTS as SLOT_REGISTRY,
  type SlotEmptyBehaviour,
  type SlotId,
} from "./vendor/host/index.ts";

/**
 * THIS host's list. The import above renames the closed registry on the way in
 * — `vendor/host/slots.ts` exports the whole registry under the name `HOSTED_SLOTS`,
 * the same identifier this file uses for the three ids the app actually
 * mounts, and importing the wrong one silently widens every check in the kit.
 * `guards/mounts.ts` asserts this list is a strict subset of the registry so a
 * mis-import is a named failure.
 */
export const HOSTED_SLOTS = [
  "record.actions",
] as const satisfies readonly SlotId[];

export type HostedSlotId = (typeof HOSTED_SLOTS)[number];

/** Proof the hosted slots are members of the closed registry, at compile time. */
export type EveryHostedSlotIsInTheRegistry = Extract<
  HostedSlotId,
  (typeof SLOT_REGISTRY)[number]
>;

/**
 * WHAT THIS APP DRAWS WHERE NOTHING FILLS EACH SLOT.
 *
 * `speaks` — a real empty state in words, where a reader has something to be
 * told. `silent` — nothing at all, where a placeholder would make an
 * unconnected help desk look broken. There is deliberately no shared table of
 * these; `vendor/host/slots.ts` records why empty behaviour is a property of
 * the SCREEN a host built and not of the slot id.
 */
export const SLOT_EMPTY_BEHAVIOUR: Readonly<Record<HostedSlotId, SlotEmptyBehaviour>> = {
  /*
   * SILENT. The rail's return facts are a finished card; with nothing
   * connected the rail is exactly the screen the desk draws without the seam,
   * and a "no label service connected" line under every return would be an
   * apology for a desk that is not broken.
   */
  "record.actions": "silent",
};
