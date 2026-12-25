/**
 * The records screens' logic without a browser: the sample port keeps the
 * server's reach and refusals (a customer's hidden requests, privacy only
 * with its right, shared replies only with the macros right), the staff port
 * asks the server's own doors, a place's sub-path survives a reload, and the
 * records file is the one the world makes.
 */
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { DESK_RECORDS_FILE, deskRecordsText } from "../../scripts/write-sample.ts";
import { routeOf } from "./boot.tsx";
import { DeskError, LostReply } from "./port.ts";
import { ERASED_WORDS, type ReplyInput } from "./records-port.ts";
import { monthAfter, sampleRecordsPort } from "./records-sample.ts";
import { staffRecordsPort } from "./records-staff.ts";
import type { StaffDeskConfig } from "./staff-port.ts";
import { readOf } from "./use-read.ts";

const refusal = async (p: Promise<unknown>): Promise<string> => {
  try {
    await p;
  } catch (e) {
    if (e instanceof DeskError) return `${String(e.status)} ${e.code}`;
    if (e instanceof LostReply) return "lost";
    throw e;
  }
  return "ok";
};

describe("the sample customers", () => {
  it("lists every customer not erased, the newest contact first, fifty a page", async () => {
    const port = sampleRecordsPort();
    const page = await port.customers("", 0);
    expect(page.lines).toHaveLength(50);
    const at = page.lines.map((l) => l.lastContactAt ?? "");
    expect(at).toEqual([...at].sort().reverse());
    expect((await port.customers("", 50)).lines[0]!.id).not.toBe(page.lines[0]!.id);
  });

  it("finds a customer by name, address or phone", async () => {
    const port = sampleRecordsPort();
    const sam = (await port.customers("ashworth", 0)).lines;
    expect(sam.map((l) => l.name)).toContain("Sam Ashworth");
    expect((await port.customers("sam@example.com", 0)).lines.map((l) => l.name)).toContain("Sam Ashworth");
  });

  it("shows an agent their teams' requests and counts the rest as hidden", async () => {
    const lead = sampleRecordsPort({ viewer: "tunde" });
    const agent = sampleRecordsPort({ viewer: "maya" });
    const all = await lead.customers("", 0);
    for (const line of all.lines.slice(0, 20)) {
      const a = await lead.customer(line.id);
      const b = await agent.customer(line.id);
      expect(b.requests.length + b.hidden).toBe(a.requests.length + a.hidden);
    }
  });

  it("names nobody once a customer is erased, and keeps their ticket codes", async () => {
    const port = sampleRecordsPort({ viewer: "niamh" });
    const page = await port.customers("Bram", 0);
    const id = page.lines[0]!.id;
    const before = await port.customer(id);
    await port.erase(id);
    const after = await port.customer(id);
    expect(after.erasedAt).not.toBeNull();
    expect(after.addresses).toEqual([]);
    expect(after.requests.map((r) => r.code)).toEqual(before.requests.map((r) => r.code));
    expect(after.requests.every((r) => r.subject === ERASED_WORDS)).toBe(true);
    expect((await port.customers("Bram", 0)).lines.map((l) => l.id)).not.toContain(id);
    expect(await refusal(port.erase(id))).toBe("409 ALREADY_ERASED");
  });

  it("refuses an export or an erase without the privacy right", async () => {
    const admin = sampleRecordsPort({ viewer: "niamh" });
    const lead = sampleRecordsPort({ viewer: "tunde" });
    const id = (await admin.customers("", 0)).lines[0]!.id;
    expect(await admin.may()).toEqual({ privacy: true, kb: true });
    expect(await lead.may()).toEqual({ privacy: false, kb: false });
    expect(await refusal(lead.exportFacts(id))).toBe("403 FORBIDDEN");
    expect(await refusal(lead.erasePreview(id))).toBe("403 FORBIDDEN");
    expect(await refusal(lead.erase(id))).toBe("403 FORBIDDEN");
    expect(await refusal(admin.exportFacts(id))).toBe("ok");
  });

  it("says who asked for an export and when the answer is due", async () => {
    const port = sampleRecordsPort({ viewer: "niamh" });
    const id = (await port.customers("Bram", 0)).lines[0]!.id;
    const facts = await port.exportFacts(id);
    expect(facts.asked?.code).toBe("HD-3401");
    expect(facts.asked?.dueAt).toBe(monthAfter(facts.asked?.receivedAt ?? null));
    const ready = await port.prepareExport(id, []);
    expect(ready.status).toBe("ready");
    expect((await port.exportState(ready.id)).id).toBe(ready.id);
  });

  it("loses every read when the server is gone", async () => {
    const port = sampleRecordsPort({ offline: true });
    expect(await refusal(port.customers("", 0))).toBe("lost");
    expect(await refusal(port.may())).toBe("lost");
  });

  it("is the records file the world makes", () => {
    expect(readFileSync(DESK_RECORDS_FILE, "utf8")).toBe(deskRecordsText());
  });
});

describe("a month after", () => {
  it("keeps the day, clamped to the month's end", () => {
    expect(monthAfter("2026-10-23T09:30:00.000Z")).toBe("2026-11-23T09:30:00.000Z");
    expect(monthAfter("2026-01-31T12:00:00.000Z")).toBe("2026-02-28T12:00:00.000Z");
    expect(monthAfter("2028-01-31T12:00:00.000Z")).toBe("2028-02-29T12:00:00.000Z");
    expect(monthAfter("2026-12-15T00:00:00.000Z")).toBe("2027-01-15T00:00:00.000Z");
    expect(monthAfter(null)).toBeNull();
    expect(monthAfter("not a day")).toBeNull();
  });
});

describe("the sample knowledge base", () => {
  it("lets only an editor or an admin write an article or reorder categories", async () => {
    const editor = sampleRecordsPort({ viewer: "farah" });
    const agent = sampleRecordsPort({ viewer: "maya" });
    const input = { title: "Pair over Matter", body: "Hold the button.", categoryId: "setup", visibility: "draft" as const, language: "en-US" };
    expect(await refusal(agent.saveArticle(null, input))).toBe("403 FORBIDDEN");
    const made = await editor.saveArticle(null, input);
    expect((await editor.articles()).map((a) => a.id)).toContain(made.id);
    expect(await refusal(editor.saveArticle(null, { ...input, title: "  " }))).toBe("422 VALIDATION_FAILED");
    const ids = (await editor.categories()).map((c) => c.id);
    expect(await refusal(agent.reorderCategories([...ids].reverse()))).toBe("403 FORBIDDEN");
    await editor.reorderCategories([...ids].reverse());
    expect((await editor.categories()).map((c) => c.id)).toEqual([...ids].reverse());
  });
});

describe("the sample saved replies", () => {
  const input = (scope: "shared" | "personal"): ReplyInput => ({ name: "Thanks", body: "Thanks {{customer.first_name}}.", scope, active: true, actions: { state: null, priority: null, assignee: null, team: null, tag: null } });

  it("lists the shared replies and the viewer's own, never another person's", async () => {
    const maya = sampleRecordsPort({ viewer: "maya" });
    const tunde = sampleRecordsPort({ viewer: "tunde" });
    const mine = await maya.saveReply(null, input("personal"));
    expect((await maya.replies()).map((r) => r.id)).toContain(mine.id);
    expect((await tunde.replies()).every((r) => r.scope === "shared" || r.ownerAgentId === "tunde")).toBe(true);
  });

  it("writes a shared reply only with the macros right", async () => {
    const maya = sampleRecordsPort({ viewer: "maya" });
    const tunde = sampleRecordsPort({ viewer: "tunde" });
    expect(await refusal(maya.saveReply(null, input("shared")))).toBe("403 FORBIDDEN");
    const shared = (await maya.replies()).find((r) => r.scope === "shared")!;
    expect(await refusal(maya.saveReply(shared.id, { ...input("shared"), name: "Changed" }))).toBe("403 FORBIDDEN");
    expect(await refusal(maya.removeReply(shared.id))).toBe("403 FORBIDDEN");
    const made = await tunde.saveReply(null, input("shared"));
    expect(made.ownerAgentId).toBeNull();
    expect(await refusal(tunde.removeReply(made.id))).toBe("ok");
  });

  it("refuses a reply without a name or a body", async () => {
    const maya = sampleRecordsPort({ viewer: "maya" });
    expect(await refusal(maya.saveReply(null, { ...input("personal"), name: " " }))).toBe("422 VALIDATION_FAILED");
  });
});

describe("the staff records port", () => {
  const config: StaffDeskConfig = {
    connectionId: "main",
    tables: { tickets: "hd_tickets", customers: "hd_customers", macros: "hd_macros" },
    user: { id: "u1", name: "Niamh" },
    csrfToken: "tok",
    roles: [],
    timezone: null,
    appName: null,
    locale: null,
  } as StaffDeskConfig;
  const fake = (answer: (url: string, init: RequestInit) => { status: number; body?: unknown }) => {
    const calls: { url: string; init: RequestInit }[] = [];
    const impl = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      const a = answer(url, init);
      return new Response(a.body === undefined ? null : JSON.stringify(a.body), { status: a.status, headers: { "content-type": "application/json" } });
    }) as unknown as typeof fetch;
    return { calls, impl };
  };

  it("erases a customer by their sign-in address, typed back as the confirmation", async () => {
    const { calls, impl } = fake((url) => (url.includes("/data/") ? { status: 200, body: { data: [{ id: "7", email: "bram@example.org" }] } } : { status: 200, body: { data: {} } }));
    await staffRecordsPort(config, impl).erase("7");
    const post = calls.find((c) => c.url.endsWith("/privacy/erase"))!;
    expect(JSON.parse(String(post.init.body))).toEqual({ address: "bram@example.org", confirm: "bram@example.org" });
    expect((post.init.headers as Record<string, string>)["x-adminium-csrf"]).toBe("tok");
    expect(calls[0]!.url).toContain("/data/main/hd_customers?");
  });

  it("lists what an erase takes, the files on a note of theirs among it", async () => {
    const items = { addresses: 2, files: 1, subjects: 3, customerMessages: 4, chatLines: 0, cc: 0, held: 1, ratingComments: 0, noteFiles: 2 };
    const { impl } = fake((url) => (url.includes("/data/") ? { status: 200, body: { data: [{ id: "7", email: "bram@example.org" }] } } : { status: 200, body: { data: { goes: [{ kind: "people" }], desk: { tickets: 3, agentReplies: 2, notesToCheck: 0, openTickets: [], items, mailboxCopies: [] } } } }));
    const preview = await staffRecordsPort(config, impl).erasePreview("7");
    expect(preview.goes).toEqual([
      { key: "name", count: 1 },
      { key: "addresses", count: 2 },
      { key: "files", count: 1 },
      { key: "held", count: 1 },
      { key: "noteFiles", count: 2 },
    ]);
  });

  it("names whom an export and an erase are about where several people share the address", async () => {
    const { calls, impl } = fake((url) => (url.includes("/data/") ? { status: 200, body: { data: [{ id: "7", email: "bram@example.org" }] } } : { status: 200, body: { data: { id: "e1", status: "queued" } } }));
    const port = staffRecordsPort(config, impl);
    await port.erasePreview("7", ["a", "b"]);
    await port.prepareExport("7", ["31"], "a");
    await port.erase("7", { people: ["a"], confirm: "Bram Visser" });
    const sent = (path: string) => JSON.parse(String(calls.find((c) => c.url.endsWith(path))!.init.body)) as unknown;
    expect(sent("/privacy/erase/preview")).toEqual({ address: "bram@example.org", people: ["a", "b"] });
    expect(sent("/privacy/exports")).toEqual({ address: "bram@example.org", people: ["a"], withhold: [{ connectionId: "main", table: "ticket_notes", key: "31" }] });
    expect(sent("/privacy/erase")).toEqual({ address: "bram@example.org", people: ["a"], confirm: "Bram Visser" });
  });

  it("asks an Adminium with no list of people by the address alone, and nobody of a customer with none", async () => {
    const old = fake((url) => (url.includes("/data/") ? { status: 200, body: { data: [{ id: "7", name: "Bram Visser", email: "bram@example.org" }] } } : { status: 200, body: { data: { address: "bram@example.org", found: true, sources: [] } } }));
    expect(await staffRecordsPort(config, old.impl).addressPeople("7")).toBeNull();
    const none = fake(() => ({ status: 200, body: { data: [{ id: "7", name: "Bram Visser", email: null }] } }));
    expect(await staffRecordsPort(config, none.impl).addressPeople("7")).toBeNull();
    expect(none.calls).toHaveLength(1);
  });

  it("tells a conflict from a lost answer", async () => {
    const { impl } = fake((url) => (url.includes("/data/") ? { status: 200, body: { data: [{ id: "7", email: "bram@example.org" }] } } : { status: 409, body: { error: { code: "CONFLICT", details: { reason: "choose-people" } } } }));
    expect(await staffRecordsPort(config, impl).erasePreview("7").catch(readOf)).toEqual({ state: "conflict", code: "choose-people" });
  });

  it("refuses to erase a customer with no address", async () => {
    const { impl } = fake(() => ({ status: 200, body: { data: [{ id: "7", email: null }] } }));
    expect(await refusal(staffRecordsPort(config, impl).erase("7"))).toBe("422 NO_ADDRESS");
  });

  it("reads the server's refusal reason, and a dead server as lost", async () => {
    const refused = fake(() => ({ status: 403, body: { error: { code: "FORBIDDEN", details: { reason: "NO_DESK_MACROS_ACCESS" } } } }));
    expect(await refusal(staffRecordsPort(config, refused.impl).removeReply("3"))).toBe("403 NO_DESK_MACROS_ACCESS");
    const dead = fake(() => ({ status: 502 }));
    expect(await refusal(staffRecordsPort(config, dead.impl).customers("", 0))).toBe("lost");
  });

  it("names the writer as a new personal reply's owner", async () => {
    const { calls, impl } = fake((_url, init) => (init.method === "POST" ? { status: 201, body: { data: { id: "9", name: "Thanks", body: "x", scope: "personal", owner_user_id: "u1", is_active: true } } } : { status: 200, body: { data: [] } }));
    await staffRecordsPort(config, impl).saveReply(null, { name: "Thanks", body: "x", scope: "personal", active: true, actions: { state: null, priority: null, assignee: null, team: null, tag: null } });
    const post = calls.find((c) => c.init.method === "POST")!;
    expect(post.url).toContain("/data/main/hd_macros");
    expect(JSON.parse(String(post.init.body)).values).toMatchObject({ scope: "personal", owner_user_id: "u1" });
  });
});

describe("a records place", () => {
  it("keeps its sub-path through a reload, decoded", () => {
    expect(routeOf("/customers", "/")).toEqual({ screen: "section", section: "customers" });
    expect(routeOf("/customers/12/erase", "/")).toEqual({ screen: "section", section: "customers", path: ["12", "erase"] });
    expect(routeOf("/kb/new/matter%20pairing", "/")).toEqual({ screen: "section", section: "kb", path: ["new", "matter pairing"] });
    expect(routeOf("/demo/support-desk/replies/5", "/demo/support-desk/")).toEqual({ screen: "section", section: "replies", path: ["5"] });
  });
});
