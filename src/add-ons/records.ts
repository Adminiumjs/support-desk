/**
 * WHERE A TICKET BECOMES THE SEAM'S SHAPES.
 *
 * The desk hosts one slot, `record.actions`, on the rail of a ticket that is
 * about a return: the record in front of the agent is the customer's return,
 * and an add-on's act on it (a prepaid label, a pickup) is the agent's to
 * take. A ticket with no order reference is not a return, and gets no slot.
 *
 * WHAT IS NOT HERE, ON PURPOSE:
 *
 *   · No dispatch panel. Its payload needs the business's own postal address
 *     as the parcel's origin, and the desk keeps none (its settings hold a name
 *     and an e-mail). A made-up address would send a label to nowhere.
 *   · No write handle. The ticket changes through the desk's own verbs, each
 *     with its own right and history; an add-on writing the row directly would
 *     go round both. `patchRecord` is optional for exactly this host.
 */
import type { RecordActionsPayload, ShopClock } from "./vendor/host/index.ts";
import type { TicketView } from "../desk/port.ts";

/** The business's clock at `at`, in its own zone: what a label is dated by. */
export function deskClock(at: number, zone: string): ShopClock {
  const parts = (timeZone: string | undefined) =>
    Object.fromEntries(
      new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
        .formatToParts(new Date(at))
        .map((p) => [p.type, p.value]),
    );
  let p: Record<string, string>;
  try {
    p = parts(zone);
  } catch {
    // A zone the browser does not know: the reader's own, rather than none.
    p = parts(undefined);
  }
  return { iso: `${p["year"]}-${p["month"]}-${p["day"]}`, hour: Number(p["hour"]), minute: Number(p["minute"]) };
}

/**
 * The return a ticket is about, as `record.actions` takes it, or null for a
 * ticket that is not about one (no order reference), is merged away, or is
 * closed: a closed request has nothing left to act on.
 */
export function returnRecordFor(view: TicketView, product: string | null, at: number, zone: string): RecordActionsPayload | null {
  const tk = view.ticket;
  if (tk.orderRef === null || tk.mergedInto !== null || tk.state === "closed") return null;
  return {
    entity: "return",
    // The ticket's code is the reference the customer quotes and the desk finds it by.
    recordId: tk.code,
    record: {
      order: tk.orderRef,
      product,
      serial: tk.serial,
      subject: tk.subject,
      customer: view.customer?.name ?? tk.name,
    },
    now: deskClock(at, zone),
  };
}
