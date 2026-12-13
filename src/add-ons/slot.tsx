/**
 * THE DESK'S `<AddOnSlot>`, bound to what is registered and switched on.
 *
 * No add-on registers with the desk today (`registry.ts`), so nothing can be
 * switched on and every slot draws its empty state. The registry is still the
 * real one, read through the kit, so the day one registers it lands here with
 * no screen changing.
 */
import { createAddOnSlot, type UseSlotFills } from "./kit/index.ts";
import { hostKit } from "./host-kit.config.ts";
import { DEFAULT_ADD_ON_SETTINGS, demoAddOns } from "./registry.ts";
import type { HostedSlotId } from "./slots.ts";
import { createRegistry } from "./vendor/host/index.ts";

const registry = createRegistry(demoAddOns());
/** Which registered add-ons the business switched on: with none registered, none. */
const enabled: ReadonlySet<string> = new Set<string>();

const useSlotFills: UseSlotFills<HostedSlotId> = (slot, forAddOn) => ({
  fills: registry.fillsFor(slot, enabled, forAddOn),
  settings: DEFAULT_ADD_ON_SETTINGS,
});

export const { AddOnSlot, SlotFill } = createAddOnSlot(hostKit, useSlotFills);
