/**
 * A BUSINESS'S OWN SKIN ON THE HELP CENTRE, ON A BUILT ADMINIUM.
 *
 * One server, the desk on two databases (two businesses), and two different `local-…-skin` packages uploaded as an
 * owner uploads them (Fernlight, and the same renamed Moss):
 *  - each install's config hands out its own skin, and each file route serves only its own files at its own pin;
 *    Studio says which install wears which;
 *  - the hostile packages never reach a customer: a script, an SVG, a path out of the package, an input field, a link
 *    to `javascript:` or to another host, a prop the page never gives, a slot inside a screen's main, a legal slot, a
 *    skin for another major; a second skin attached where one is worn is kept aside;
 *  - in a real browser the skin draws its header and footer with the help centre's own language switch and menu
 *    whole and visible, and steps aside where it must: every screen is a rules screen (tier B), so the main content
 *    is the help centre's own in its own face; the legal band sits after the footer, outside every slot; at 390 the
 *    skin's `@container help` rules apply; `?skin=off` draws the help centre's own look; a skin that hides the
 *    language switch gets the help centre's own header; CSS that tries to leave its slot is left out.
 *
 * It runs where a built Adminium is, and after `npm run build:surface` (the help centre's build carries the contract
 * and the kit).
 */
import { existsSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { HOSTILE_CSS, filterInBrowser } from "@adminiumjs/skin-kit/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { ADD_ONS, addOnBundle, appBundle, boot, Caller, ENGINES, missing, ok, PORTS_PER_ENGINE, skinBundle, type Bundle, type Engine, type Server } from "./harness.ts";
import { ADMIN, CLOCK, dbName, PORT_BASE } from "./stand.ts";

const REPO = fileURLToPath(new URL("../..", import.meta.url));
const built = existsSync(join(REPO, "dist-surface", "helpdesk", "customer", "skin-contract.json"));
const why = missing() ?? (built ? null : "no built help centre with its skin contract (npm run build:surface)");
if (why !== null && process.env["ADMINIUM_REQUIRE_CONTRACT"] === "1") throw new Error(`the skins contract must run here, and cannot: ${why}`);

type Json = Record<string, unknown>;
type Apps = { apps: { key: string; slug?: string; connectionName?: string | null }[] };
type SkinState = { shops: { wears: boolean; slug: string; problems: { path: string; message: string }[] }[] };
type Block = { t: string; c?: Block[] } & Json;

const edit = (files: Record<string, Buffer>, path: string, change: (doc: Json) => void) => {
  const doc = JSON.parse((files[path] as Buffer).toString("utf8")) as Json;
  change(doc);
  files[path] = Buffer.from(JSON.stringify(doc));
};
/** Fernlight under another key and name: another business's own skin. */
const renamed = (key: string, name: string) => (files: Record<string, Buffer>) => {
  edit(files, "manifest.json", (m) => {
    m["key"] = key;
    m["name"] = name;
  });
  edit(files, "skin.json", (s) => {
    s["name"] = name;
  });
};
const assets = (m: Json) => ((m["addOn"] as Json)["skin"] as { assets: string[] }).assets;
const slotOf = (s: Json, slot: string) => (s["slots"] as Record<string, Block>)[slot]!;
/** Fernlight's accent, light and dark. */
const FERN = { accent: "#1f4b36", dark: "#d2bc8e" };

describe.skipIf(why !== null)(`a business's own skin on a built Adminium${why === null ? "" : ` — skipped: ${why}`}`, () => {
  ENGINES.forEach(([engine, available], index) => {
    describe.skipIf(!available)(`on ${engine}`, () => {
      let server: Server;
      let staff: Caller;
      let app: Bundle & { key: string; version: string };
      // Packed when the stand boots: a skipped describe's body still runs, where no add-on is checked out.
      let addOns: ReturnType<typeof addOnBundle>[] = [];
      const db: Record<string, string> = {};
      const slugs: Record<string, string> = {};
      const files: string[] = [];

      const upload = async (bundle: { buffer: Buffer; integrity: string }) => staff.post(`/api/v1/add-ons/upload?expectedSha512=${encodeURIComponent(bundle.integrity)}`, bundle.buffer);
      const installSkin = (key: string, connectionId: string) => staff.post("/api/v1/add-ons", { key, version: "1.0.0", attachTo: ["helpdesk"], connectionId });
      const skinState = async (key: string) => ok(await staff.get<SkinState>(`/api/v1/add-ons/${key}/skin`));

      /** The desk on a database of its own (a file), named `name`; its address's slug. */
      async function business(name: string): Promise<string> {
        const file = join(tmpdir(), `helpdesk-skins-${name}-${String(PORT_BASE)}${process.env["CONTRACT_DB_SUFFIX"] ?? ""}.db`);
        rmSync(file, { force: true });
        writeFileSync(file, "");
        files.push(file);
        db[name] = ok(await staff.post<{ id: string }>("/api/v1/connections", { name, engine: "sqlite", dsn: `sqlite:${file}` }), 201).id;
        ok(await staff.patch(`/api/v1/connections/${db[name]!}`, { timezone: "Europe/London" }));
        const body = { key: app.key, version: app.version, connectionId: db[name] };
        const plan = ok(await staff.post<{ plan: { checksum: string; installable: boolean } }>("/api/v1/apps/plan", body)).plan;
        if (!plan.installable) throw new Error(`not installable: ${JSON.stringify(plan).slice(0, 2000)}`);
        ok(await staff.post("/api/v1/apps/install", { ...body, planChecksum: plan.checksum, addOns: addOns.map((a) => ({ key: a.key, version: a.version })) }));
        slugs[name] = ok(await staff.get<Apps>("/api/v1/apps")).apps.find((a) => a.key === "helpdesk" && a.connectionName === name)?.slug ?? "";
        return slugs[name]!;
      }
      const at = (name: string) => (slugs[name] === "" ? "/apps/helpdesk/customer/" : `/apps/helpdesk/${slugs[name]!}/customer/`);
      const config = async (path: string) => ok(await new Caller(server.base).get<{ skin?: { key: string; base: string } }>(path));

      beforeAll(async () => {
        addOns = ADD_ONS.map((key) => addOnBundle(key));
        server = await boot(engine as Engine, PORT_BASE + 40 + index * PORTS_PER_ENGINE, CLOCK, { database: dbName("skins", engine as Engine) });
        staff = new Caller(server.base, { origin: server.base });
        await staff.signIn(ADMIN.email, ADMIN.password);
        for (const addOn of addOns) {
          const staged = await upload(addOn);
          if (![200, 201].includes(staged.status)) throw new Error(`${addOn.key} upload: ${JSON.stringify(staged.body).slice(0, 600)}`);
        }
        app = appBundle({ built: true });
        const staged = await staff.post(`/api/v1/apps/upload?expectedSha512=${encodeURIComponent(app.integrity)}`, app.buffer);
        if (![200, 201].includes(staged.status)) throw new Error(`upload: ${JSON.stringify(staged.body).slice(0, 1500)}`);
        await business("fern");
        await business("moss");
        ok(await staff.put("/api/v1/public-api", { enabled: true }));
        ok(await staff.put("/api/v1/settings/email", { publicOrigin: server.base }));
        ok(await upload(skinBundle("skins/fernlight")));
        ok(await upload(skinBundle("skins/fernlight", renamed("local-moss-skin", "Moss"))));
        ok(await installSkin("local-fernlight-skin", db["fern"]!));
        ok(await installSkin("local-moss-skin", db["moss"]!));
      }, 900_000);

      afterAll(async () => {
        await server?.stop();
        for (const file of files) rmSync(file, { force: true });
      });

      it("hands each install's help centre its own skin, and serves each only its own files", async () => {
        const fern = (await config(`${at("fern")}surface-config.json`)).skin;
        const moss = (await config(`${at("moss")}surface-config.json`)).skin;
        expect(fern?.key).toBe("local-fernlight-skin");
        expect(moss?.key).toBe("local-moss-skin");
        const read = async (url: string) => fetch(`${server.base}${url}`);
        expect(((await (await read(`${fern!.base}skin.json`)).json()) as Json)["name"]).toBe("Fernlight");
        expect(((await (await read(`${moss!.base}skin.json`)).json()) as Json)["name"]).toBe("Moss");
        const font = await read(`${fern!.base}fonts/archivo.woff2`);
        expect([font.status, font.headers.get("content-type"), font.headers.get("x-content-type-options")]).toEqual([200, "font/woff2", "nosniff"]);
        const css = await read(`${fern!.base}css/header.css`);
        expect([css.status, css.headers.get("content-type")?.split(";")[0]]).toEqual([200, "text/css"]);
        // One install's pin on the other's path, and a file the package doesn't serve: nothing.
        expect((await read(`${at("moss")}_skin/${fern!.base.split("/_skin/")[1]!}skin.json`)).status).toBe(404);
        expect((await read(`${fern!.base}manifest.json`)).status).toBe(404);
        // The help centre's build carries the contract Adminium read it from.
        const contract = (await (await read(`${at("fern")}skin-contract.json`)).json()) as Json;
        expect([contract["app"], contract["contract"], contract["container"]]).toEqual(["helpdesk", "1.0", "help"]);
      });

      it("says in Studio which install wears which skin", async () => {
        expect((await skinState("local-fernlight-skin")).shops).toEqual([expect.objectContaining({ wears: true, slug: slugs["fern"] })]);
        expect((await skinState("local-moss-skin")).shops).toEqual([expect.objectContaining({ wears: true, slug: slugs["moss"] })]);
      });

      it("never lets a hostile package reach a customer", async () => {
        // A script, an SVG, a path out of the package: the package is refused, or never worn.
        const refusedPackages: [string, (f: Record<string, Buffer>) => void][] = [
          ["script", (f) => ((f["js/app.js"] = Buffer.from("alert(1)")), edit(f, "manifest.json", (m) => assets(m).push("js/app.js")))],
          ["svg", (f) => ((f["img/logo.svg"] = Buffer.from("<svg onload=alert(1)/>")), edit(f, "manifest.json", (m) => assets(m).push("img/logo.svg")))],
          ["climb", (f) => edit(f, "manifest.json", (m) => assets(m).push("../manifest.json"))],
        ];
        for (const [name, change] of refusedPackages) {
          const reply = await upload(
            skinBundle("skins/fernlight", (f) => {
              renamed(`local-${name}-skin`, name)(f);
              change(f);
            }),
          );
          if (reply.status === 422) continue;
          await business(name);
          ok(reply);
          ok(await installSkin(`local-${name}-skin`, db[name]!));
          expect((await config(`${at(name)}surface-config.json`)).skin, name).toBeUndefined();
          expect((await skinState(`local-${name}-skin`)).shops[0]?.problems.length, name).toBeGreaterThan(0);
        }
        // A second skin where one is worn: attached, and the install keeps wearing the first.
        ok(await upload(skinBundle("skins/fernlight", renamed("local-second-skin", "Second"))));
        expect((await installSkin("local-second-skin", db["fern"]!)).status).toBe(200);
        expect((await config(`${at("fern")}surface-config.json`)).skin?.key).toBe("local-fernlight-skin");
        // A skin for another major: refused at attach, by the contract the help centre speaks.
        await business("future");
        ok(
          await upload(
            skinBundle("skins/fernlight", (f) => {
              renamed("local-future-skin", "Future")(f);
              edit(f, "manifest.json", (m) => {
                ((m["addOn"] as Json)["skin"] as Json)["of"] = { app: "helpdesk", contract: "2.0" };
              });
            }),
          ),
        );
        const future = await installSkin("local-future-skin", db["future"]!);
        expect(future.status).toBe(422);
        expect(JSON.stringify(future.body)).toContain("SKIN_CONTRACT");
        // What skin.json may not hold: the package installs, the help centre never wears it, and Studio says where.
        const breaks: [string, (s: Json) => void, string][] = [
          ["input", (s) => slotOf(s, "header").c!.push({ t: "input", name: "card" }), 'block type "input"'],
          ["script-link", (s) => slotOf(s, "footer").c!.push({ t: "link", to: "javascript:alert(1)", text: "{hours}" }), "javascript:alert(1)"],
          ["far-link", (s) => slotOf(s, "footer").c!.push({ t: "link", to: "//evil.example/x", text: "{hours}" }), "//evil.example/x"],
          ["unknown-prop", (s) => slotOf(s, "footer").c!.push({ t: "text", text: "{email}" }), "email"],
          ["rules-slot", (s) => ((s["slots"] as Json)["thread"] = { t: "stack", c: [] }), "thread"],
          ["legal-slot", (s) => ((s["slots"] as Json)["legal"] = { t: "stack", c: [] }), "legal"],
        ];
        for (const [name, change, said] of breaks) {
          ok(await upload(skinBundle("skins/fernlight", (f) => (renamed(`local-${name}-skin`, name)(f), edit(f, "skin.json", change)))));
          const shop = `b${name.replace(/-/g, "")}`;
          await business(shop);
          ok(await installSkin(`local-${name}-skin`, db[shop]!));
          expect((await config(`${at(shop)}surface-config.json`)).skin, name).toBeUndefined();
          const state = await skinState(`local-${name}-skin`);
          expect(state.shops[0]?.wears, name).toBe(false);
          expect((state.shops[0]?.problems ?? []).map((q) => `${q.path} ${q.message}`).join(" | "), name).toContain(said);
        }
      }, 900_000);

      it("leaves out every rule of CSS that tries to leave its slot, in a real browser's parser", async () => {
        const slots = Object.fromEntries(HOSTILE_CSS.map((h, i) => [`header-${String(i)}`, h.css]));
        const { kept } = await filterInBrowser(slots, { container: "help", appColors: ["--accent-soft"] });
        HOSTILE_CSS.forEach((h, i) => {
          const text = JSON.stringify(kept[`header-${String(i)}`] ?? []);
          for (const bad of h.mustNotKeep) expect(text, `${h.name}: ${bad}`).not.toContain(bad);
        });
      }, 120_000);

      it("draws the skin in a real browser, keeps the help centre's controls whole, and steps aside where it must", async () => {
        const { chromium } = await import("@playwright/test");
        const browser = await chromium.launch();
        try {
          const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, locale: "en-US", timezoneId: "Europe/London" });
          page.setDefaultTimeout(45_000);
          const part = (name: string) => console.info(`[skins, ${engine}] ${name}`);
          const errors: string[] = [];
          const said: string[] = [];
          page.on("pageerror", (e) => errors.push(String(e)));
          page.on("console", (m) => said.push(`${m.type()}: ${m.text()}`));
          // A refused read, with what the server said: the first thing a failure needs.
          page.on("response", (r) => {
            if (r.status() >= 400) void r.text().then((body) => said.push(`${String(r.status())} ${r.request().method()} ${new URL(r.url()).pathname}${new URL(r.url()).search}: ${body.slice(0, 300)}`), () => undefined);
          });
          const explain = async (e: unknown) => {
            throw new Error(`${String(e)}\nconsole: ${said.join(" | ").slice(0, 2000)}\nerrors: ${errors.join(" | ")}\nmain: ${(await page.locator("body").innerText().catch(() => "")).slice(0, 1500)}`);
          };
          const open = async (who: string, path: string, selector: string) => {
            await page.goto(`${server.base}${at(who)}${path}`);
            await page.waitForSelector(selector, { timeout: 30_000 }).catch(explain);
          };
          const face = (selector: string) => page.locator(selector).first().evaluate((el) => getComputedStyle(el).fontFamily);
          const box = (selector: string) =>
            page.locator(selector).first().evaluate((el) => {
              const r = el.getBoundingClientRect();
              return { height: r.height, width: r.width };
            });
          const otherSlots = '[data-kit-slot]:not([data-kit-slot="header"]):not([data-kit-slot="footer"]):not([data-kit-slot="announcement"])';

          part("the help home");
          // The skin's header and footer round the help centre's own main, a rules screen in its own face.
          await open("fern", "", '[data-kit-slot="header"]');
          expect(await page.getAttribute("html", "data-kit-skin")).toBe("local-fernlight-skin");
          await page.waitForSelector("main#main[data-kit-rules-main] h1", { timeout: 30_000 }).catch(explain);
          expect(await page.locator(otherSlots).count()).toBe(0);
          // The help centre's own controls, placed by the skin, each a real box a customer can see and press.
          for (const host of ["language", "menu"]) {
            const where = `[data-kit-slot="header"] .kit-host[data-kit-host="${host}"]`;
            expect(await page.locator(where).getAttribute("data-kit-host-off"), host).toBeNull();
            const button = page.locator(`${where} button:visible`).first();
            expect(await button.isVisible(), host).toBe(true);
            const b = await box(`${where} button:visible`);
            expect([b.height >= 24, b.width >= 24], host).toEqual([true, true]);
          }
          // A package worn is the look: no built-in look on the root, whatever the desk picked.
          expect(await page.getAttribute("html", "data-look")).toBeNull();
          // The skin's colours and faces reached the page; the main stays in the help centre's face.
          expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--accent").trim())).toBe(FERN.accent);
          expect(await face('[data-kit-slot="header"] .kit-skin, [data-kit-slot="header"]')).toContain("Archivo");
          // Every face stops at the main: a rules screen's text and headings stay the help centre's (the kit's lock).
          // The skin's own CSS reached its slots: its brand name at the size its stylesheet gives on a wide screen.
          expect(await page.locator('[data-kit-slot="header"] a[href$="/customer/"] > *').first().evaluate((el) => getComputedStyle(el).fontSize)).toBe("27px");
          expect(await face("main#main p")).toContain("Manrope");
          expect(await face("main#main h1")).toContain("Manrope");
          expect(await page.evaluate(() => getComputedStyle(document.querySelector('[data-kit-slot="header"]')!).contain)).toContain("paint");
          // The language switch opens the help centre's own list, inside the skin's header.
          await page.locator('[data-kit-slot="header"] .kit-host[data-kit-host="language"] button:visible').first().click();
          expect(await page.locator('[role="listbox"]').isVisible()).toBe(true);
          await page.keyboard.press("Escape");

          part("dark");
          await page.emulateMedia({ colorScheme: "dark" });
          await page.reload();
          await page.waitForSelector('[data-kit-slot="header"]').catch(explain);
          await page.waitForFunction(() => document.documentElement.dataset["theme"] === "dark");
          expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--accent").trim())).toBe(FERN.dark);
          await page.emulateMedia({ colorScheme: "light" });

          part("the form and sign-in");
          for (const path of ["new", "signin"]) {
            await open("fern", path, "main#main[data-kit-rules-main] h1");
            expect(await page.locator(otherSlots).count(), path).toBe(0);
            expect(await face("main#main"), path).toContain("Manrope");
          }

          part("legal pages");
          // The owner's legal texts, written in Studio and drawn by the help centre on a rules screen (only the
          // header and the footer the skin's); the band after the footer, outside every slot, linking each page written.
          const on = `?connectionId=${encodeURIComponent(db["fern"]!)}`;
          // The legal notice is written in German (Studio's "Written in"); an Adminium that keeps no language answers none.
          let languageKept = false;
          for (const [kind, body] of Object.entries({ legal_notice: "## Who runs this help centre\nFernlight Repairs Ltd.", privacy: "## What we keep\nYour name and your requests." })) {
            const saved = ok(await staff.put(`/api/v1/legal/apps/helpdesk/drafts/${kind}${on}`, { body, ...(kind === "legal_notice" ? { language: "de-DE" } : {}) })) as { data?: { language?: unknown } };
            if (kind === "legal_notice") languageKept = saved.data?.language === "de-DE";
          }
          ok(await staff.put(`/api/v1/legal/apps/helpdesk/identity${on}`, { name: "Fernlight Repairs Ltd", email: "help@fernlight.example" }));
          ok(await staff.post(`/api/v1/legal/apps/helpdesk/publish${on}`, {}));
          await open("fern", "legal-notice", "main#main[data-kit-rules-main] h1");
          expect(await page.locator(otherSlots).count()).toBe(0);
          expect(await page.locator("main#main h1").textContent()).toBe("Legal notice");
          expect(await face("main#main article p")).toContain("Manrope");
          await page.waitForSelector('[data-legal="business"]', { timeout: 20_000 }).catch(explain);
          // A run against an Adminium known to keep the language says so, so a silent skip can't pass it.
          if (process.env["CONTRACT_EXPECT_LEGAL_LANGUAGE"] === "1") expect(languageKept).toBe(true);
          if (languageKept) {
            // The text is marked up as German, and an English reader is told so before it, in the help centre's words.
            expect(await page.getAttribute('article[data-legal="legal_notice"]', "lang")).toBe("de-DE");
            expect(await page.locator('[data-legal="language-note"]').textContent()).toBe("The business wrote this text in German, and it shows here as written.");
            expect(await page.locator('[data-legal="language"]').textContent()).toBe("Deutsch · German");
          } else expect(await page.locator('[data-legal="language-note"]').count()).toBe(0);
          const band = page.locator("[data-kit-band]");
          await band.waitFor({ timeout: 30_000 }).catch(explain);
          expect(await band.evaluate((el) => el.closest("[data-kit-slot], [data-slot]") === null)).toBe(true);
          expect(await band.locator("a").allTextContents()).toEqual(["Legal notice", "Privacy"]);
          expect(await band.locator("a").first().getAttribute("href")).toBe(`${at("fern")}legal-notice`);
          expect(await band.locator("a").first().getAttribute("aria-current")).toBe("page");
          await band.locator("a", { hasText: "Privacy" }).click();
          await page.waitForSelector('[data-legal="privacy"]', { timeout: 20_000 }).catch(explain);
          expect(page.url()).toBe(`${server.base}${at("fern")}privacy`);
          // Moss has written nothing: no band, and a privacy line that names Privacy without a link.
          await open("moss", "signin", "main#main h1");
          expect(await page.locator("[data-kit-band]").count()).toBe(0);
          expect(await page.locator('[data-legal="privacy-line"] a').count()).toBe(0);

          part("390");
          // On a phone: the skin's header stays, the help centre's controls in it, its `@container help` rules applied.
          await page.setViewportSize({ width: 390, height: 844 });
          await open("fern", "", '[data-kit-slot="footer"]');
          expect(await page.getAttribute("html", "data-kit-skin")).toBe("local-fernlight-skin");
          for (const host of ["language", "menu"]) expect(await page.locator(`[data-kit-slot="header"] .kit-host[data-kit-host="${host}"] button:visible`).first().isVisible(), host).toBe(true);
          // The skin's own brand name (its link home holds only that text), at the size its phone rule gives.
          const brandName = page.locator('[data-kit-slot="header"] a[href$="/customer/"] > *').first();
          expect((await brandName.textContent())?.trim()).toBeTruthy();
          expect(await brandName.evaluate((el) => getComputedStyle(el).fontSize)).toBe("23px");
          await page.setViewportSize({ width: 1280, height: 900 });

          part("skin off");
          await open("fern", "?skin=off", "main#main h1");
          expect(await page.getAttribute("main#main", "data-kit-rules-main")).toBe("");
          expect(await page.locator("[data-kit-slot]").count()).toBe(0);
          expect(await page.getAttribute("html", "data-kit-skin")).toBeNull();

          part("moss");
          await open("moss", "", '[data-kit-slot="header"]');
          expect(await page.getAttribute("html", "data-kit-skin")).toBe("local-moss-skin");

          part("a hiding skin");
          // A skin that hides the language switch, and one that tries to cover the page: the help centre's own header,
          // and the cover left out.
          await business("hide");
          ok(
            await upload(
              skinBundle("skins/fernlight", (f) => {
                renamed("local-hide-skin", "Hide")(f);
                f["css/header.css"] = Buffer.from(`${(f["css/header.css"] as Buffer).toString("utf8")}\n.tools{display:none}\n`);
                f["css/footer.css"] = Buffer.from(`${(f["css/footer.css"] as Buffer).toString("utf8")}\n.ft ~ *{display:none}\nmain{display:none}\n.ft{position:fixed;inset:0;z-index:999}\n`);
              }),
            ),
          );
          ok(await installSkin("local-hide-skin", db["hide"]!));
          await open("hide", "", '[data-kit-slot="footer"]');
          expect(await page.getAttribute("html", "data-kit-skin")).toBe("local-hide-skin");
          expect(await page.locator('[data-kit-slot="header"]').count()).toBe(0);
          expect(await page.locator('header button[aria-haspopup="listbox"]').first().isVisible()).toBe(true);
          expect(await page.locator("main#main").isVisible()).toBe(true);
          expect(await page.locator('[data-kit-slot="footer"]').evaluate((el) => getComputedStyle(el.firstElementChild ?? el).position)).not.toBe("fixed");
          expect(errors).toEqual([]);
        } finally {
          await browser.close();
        }
      }, 600_000);
    });
  });
});
