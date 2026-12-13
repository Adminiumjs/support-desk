import { describe, expect, it } from "vitest";

import { clipSpans } from "./clock-explain.ts";
import { makeI18n } from "./i18n.tsx";
import { conditionOf, conditionWords, fromSomebodyElse, heldText, mayBeForged, thenWords } from "./Inboxes.tsx";
import { linkOk, shownAccent } from "./Look.tsx";
import type { HeldLine } from "./setup-port.ts";
import { hmOf, minutesOf, nextSpan, spansOverlap } from "./Targets.tsx";

const held = (over: Partial<HeldLine>): HeldLine => ({
  id: "h",
  reason: "spam",
  ticketId: null,
  ticketCode: null,
  subject: "Hi",
  address: "a@example.com",
  body: "",
  senderTrust: null,
  receivedAt: "2026-11-17T09:00:00.000Z",
  marked: false,
  ...over,
});

describe("a target typed as hours and minutes", () => {
  it("reads 4:30, 4 and 4h 30m", () => {
    expect(minutesOf("4:30")).toBe(270);
    expect(minutesOf(" 4 ")).toBe(240);
    expect(minutesOf("4h 30m")).toBe(270);
    expect(minutesOf("45m")).toBe(45);
    expect(minutesOf("1h")).toBe(60);
  });

  it("refuses nothing, zero, minutes past 59 and words", () => {
    for (const bad of ["", "0", "0:00", "4:60", "4:5", "2h 75m", "soon", "-1", "1.5"]) expect(minutesOf(bad), bad).toBeNull();
  });

  it("writes minutes back as h:mm", () => {
    expect(hmOf(270)).toBe("4:30");
    expect(hmOf(5)).toBe("0:05");
    expect(hmOf(1440)).toBe("24:00");
    expect(minutesOf(hmOf(526))).toBe(526);
  });
});

describe("held mail", () => {
  it("asks twice where the sender may be forged", () => {
    expect(mayBeForged(held({ senderTrust: "fail" }))).toBe(true);
    expect(mayBeForged(held({ reason: "sender-check", ticketId: "7" }))).toBe(true);
    expect(mayBeForged(held({ reason: "not-verified", ticketId: "7" }))).toBe(true);
    // With no ticket to join, an unverified sender makes its own ticket and asks once.
    expect(mayBeForged(held({ reason: "not-verified" }))).toBe(false);
    expect(mayBeForged(held({ reason: "spam", senderTrust: "pass" }))).toBe(false);
  });

  it("is a note when somebody other than the customer sent it", () => {
    expect(fromSomebodyElse(held({ reason: "different-sender" }))).toBe(true);
    expect(fromSomebodyElse(held({ reason: "from-cc" }))).toBe(true);
    expect(fromSomebodyElse(held({ reason: "unconfirmed" }))).toBe(false);
  });

  it("shows its head as plain text, naming the ticket's reply address only for a ticket", () => {
    const i18n = makeI18n("en-US", "Europe/London", () => undefined);
    const loose = heldText(held({ senderTrust: "fail", body: "Pay now" }), i18n);
    expect(loose).toContain("From: a@example.com");
    expect(loose).not.toContain("To: ");
    expect(loose).toContain("Sender check: failed");
    expect(loose.endsWith("\n\nPay now")).toBe(true);
    expect(heldText(held({ ticketId: "7" }), i18n)).toContain("To: this ticket’s reply address");
  });
});

describe("a routing rule", () => {
  const i18n = makeI18n("en-US", "Europe/London", () => undefined);

  it("keeps a typed list as a list and drops the value of an empty test", () => {
    expect(conditionOf({ field: "domain", op: "in", value: " a.com, ,b.com " })).toEqual({ field: "domain", op: "in", value: ["a.com", "b.com"] });
    expect(conditionOf({ field: "subject", op: "contains", value: "  refund " })).toEqual({ field: "subject", op: "contains", value: "refund" });
    expect(conditionOf({ field: "serial", op: "empty", value: "x" })).toEqual({ field: "serial", op: "empty", value: null });
  });

  it("reads back in words", () => {
    expect(conditionWords({ field: "subject", op: "contains", value: "refund" }, null, i18n.t)).toBe("Subject contains “refund”");
    expect(conditionWords({ field: "serial", op: "present", value: null }, null, i18n.t)).toBe("Serial number is filled in");
    expect(thenWords({ team: null, assignee: "x", spread: true, priority: "urgent", tag: null }, null, i18n.t)).toEqual(["Give to: The next person in the team", "Priority: Urgent"]);
  });
});

describe("the look", () => {
  it("takes a link that starts with https:// or one slash", () => {
    for (const ok of ["", "https://hearth.example/status", "http://x.example", "/help/status"]) expect(linkOk(ok), ok).toBe(true);
    for (const bad of ["//evil.example", "javascript:alert(1)", "status", "https://a b"]) expect(linkOk(bad), bad).toBe(false);
  });

  it("holds a pale accent dark enough to read and leaves the look's own when nothing is typed", () => {
    const pale = shownAccent("hearth", "#ffee00", "");
    expect(pale.light).not.toBeNull();
    expect(pale.light?.toLowerCase()).not.toBe("#ffee00");
    const none = shownAccent("hearth", "", "");
    expect(none.light).toBeNull();
  });
});

describe("a day's opening hours", () => {
  it("may touch but never overlap", () => {
    expect(spansOverlap([{ starts: "08:30", ends: "12:00" }, { starts: "12:00", ends: "17:30" }])).toBe(false);
    expect(spansOverlap([{ starts: "13:00", ends: "17:00" }, { starts: "08:30", ends: "17:30" }])).toBe(true);
  });

  it("adds a span an hour after the last closes", () => {
    expect(nextSpan([])).toEqual({ starts: "09:00", ends: "17:00" });
    expect(nextSpan([{ starts: "08:30", ends: "12:00" }])).toEqual({ starts: "13:00", ends: "15:00" });
    expect(nextSpan([{ starts: "08:30", ends: "23:30" }])).toEqual({ starts: "22:00", ends: "23:55" });
  });
});

describe("a round's pauses", () => {
  it("keeps only what fell inside the round", () => {
    // Waits before it started and after it stopped are dropped; one across its stop ends there.
    expect(clipSpans([[0, 5], [8, 12], [15, 30], [40, null]], 10, 20)).toEqual([[10, 12], [15, 20]]);
    // While it runs, a wait still going stays open.
    expect(clipSpans([[5, null]], 10, null)).toEqual([[10, null]]);
  });
});
