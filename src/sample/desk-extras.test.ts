/** The designs' own rows reach the sample as the desk would keep them. */
import { describe, expect, it } from "vitest";

import { sampleBundle } from "./hearth.ts";

type Row = Record<string, unknown>;
const bundle = sampleBundle();
const rows = (ref: string): Row[] => bundle.tables.find((t) => t.ref === ref)?.rows ?? [];
const ticketOf = (row: Row) => (row["ticket_id"] as { "@ref": string } | null)?.["@ref"];

describe("the rows the desk's designs add", () => {
  it("keeps Maya's note on HD-3525", () => {
    const notes = rows("ticket_notes").filter((n) => ticketOf(n) === "ticket:HD-3525");
    expect(notes.map((n) => [n["author_id"], n["created_at"]])).toContainEqual([{ "@ref": "agent:maya" }, "2026-11-16T18:45:00.000Z"]);
  });

  it("marks three replies' delivery, and the bounce in HD-3502's history", () => {
    const states = rows("ticket_messages").filter((m) => m["delivery"] !== null && m["delivery"] !== "sent").map((m) => [m["@label"], m["delivery"]]);
    expect(states).toEqual([
      ["message:2633", "bounced"],
      ["message:2758", "accepted"],
    ]);
    const bounce = rows("ticket_events").filter((e) => e["kind"] === "bounced");
    expect(bounce).toEqual([expect.objectContaining({ ticket_id: { "@ref": "ticket:HD-3502" }, data: { message: 2633, delivery: "bounced", reason: "550 5.1.1 Mailbox unavailable" }, at: "2026-11-13T13:12:00.000Z" })]);
  });

  it("has the warranty reply add the warranty tag", () => {
    expect(rows("tags").map((t) => t["name"])).toContain("warranty");
    const macro = rows("macros").find((m) => String(m["name"]).startsWith("Warranty"));
    expect(macro?.["add_tag_id"]).toEqual({ "@ref": "tag:warranty" });
  });
});
