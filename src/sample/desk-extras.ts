/**
 * The rows Hearth's desk designs show that the sample generator does not
 * make: a note, three replies' delivery, and a saved reply that adds a tag.
 * They are added to the generator's world before the sample is written, so
 * `hearth-world.json` stays as the generator delivered it.
 *
 * Left out, because the desk keeps no such row: who is looking at a ticket
 * right now (the server sends it live and never stores it), the files on a
 * reply not yet sent (a draft is not stored either), and when each person
 * last opened the queue.
 */
type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/** Maya's note on HD-3525, written after the customer's answer. */
export const EXTRA_NOTES = [
  { ticket: "HD-3525", author: "maya", at: "2026-11-16T18:45", text: "Eco is off, so this looks like the schedule itself. Checking his firmware version before I reply." },
] as const;

/**
 * What became of three tickets' latest mailed reply. Every other reply was
 * handed to the mail service and stays "sent": the desk never knows a mail
 * was opened or read.
 */
export const DELIVERY = [
  { ticket: "HD-3525", delivery: "accepted" },
  { ticket: "HD-3471", delivery: "sent" },
  { ticket: "HD-3502", delivery: "bounced", reason: "550 5.1.1 Mailbox unavailable" },
] as const;

/** The saved reply for a warranty question adds the tag `warranty`. */
export const WARRANTY = { macro: "mc-warranty", tag: "warranty" } as const;

const latestMailedReply = (world: Doc, code: string): Doc | undefined =>
  (world["MESSAGES"] as Doc[]).filter((m) => m["ticket"] === code && m["side"] === "agent" && m["source"] === "email").pop();

/** The generator's world, with the designs' own rows added. */
export function withDeskExtras(world: Doc): Doc {
  const delivery = new Map<number, string>();
  const bounces: Doc[] = [];
  for (const one of DELIVERY) {
    const reply = latestMailedReply(world, one.ticket);
    if (reply === undefined) throw new Error(`${one.ticket} has no mailed reply`);
    delivery.set(reply["id"] as number, one.delivery);
    if ("reason" in one) {
      // The mail service's report came back as the ticket went back to Open.
      const reopened = (world["EVENTS"] as Doc[]).find((e) => e["ticket"] === one.ticket && e["kind"] === "state" && e["from"] === "waiting" && e["to"] === "open" && e["at"] > reply["at"]);
      if (reopened === undefined) throw new Error(`${one.ticket} was never reopened after its reply`);
      bounces.push({ ticket: one.ticket, kind: "bounced", by: null, at: reopened["at"], data: { message: reply["id"], delivery: one.delivery, reason: one.reason } });
    }
  }
  const tags = world["TAGS"] as string[];
  return {
    ...world,
    NOTES: [...(world["NOTES"] as Doc[]), ...EXTRA_NOTES],
    MESSAGES: (world["MESSAGES"] as Doc[]).map((m) => (delivery.has(m["id"] as number) ? { ...m, delivery: delivery.get(m["id"] as number) } : m)),
    EVENTS: [...(world["EVENTS"] as Doc[]), ...bounces],
    TAGS: tags.includes(WARRANTY.tag) ? tags : [...tags, WARRANTY.tag],
    MACROS: (world["MACROS"] as Doc[]).map((m) => (m["id"] === WARRANTY.macro ? { ...m, addTag: WARRANTY.tag } : m)),
  };
}
