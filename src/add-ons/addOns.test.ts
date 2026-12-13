/**
 * The add-on seam's gates, wired into this repo's own suite.
 *
 * ── THE GUARDS ARE NOT AUTO-DISCOVERED, AND THAT IS DELIBERATE ─────────────
 *
 * Every one of them is a factory that declares its own `describe`, and this
 * file is the only thing that calls them. A guard that ran because a file
 * existed would stop running the day a glob changed — silently, which is the
 * exact failure the kit was written after. `tierGuard` closes the loop by
 * reading this file's source and failing if any of the seven that need no DOM
 * is not named in it.
 *
 * ── AND THIS FILE NAMES THE ADD-ON ON PURPOSE ──────────────────────────────
 *
 * Acceptance criterion 5 is about SHIPPED source: nothing outside the vendored
 * tree and the one import line in `registry.ts` may name a company. A suite is
 * not shipped, and a suite that asserted the seam without naming what is on
 * the far side of it could not tell "the carrier's fill resolves" from "no
 * fill resolves".
 */

import { describe, expect, it } from "vitest";

import { hostKit } from "./host-kit.config.ts";
import { HOSTED_SLOTS, SLOT_EMPTY_BEHAVIOUR } from "./slots.ts";
import { DEFAULT_ADD_ON_SETTINGS, demoAddOns } from "./registry.ts";
import { inboundOrderFor, returnRecordFor, sampleCatalogue, SHOP_CLOCK } from "./records.ts";
import { dataSource } from "../data/source.ts";
import { createRegistry, SLOT_FILL } from "./vendor/host/index.ts";
import { MESSAGES, registeredAddOnMessageKeys } from "../i18n/messages/index.ts";
import {
  brandGuard,
  factsGuard,
  labelPairingSourceGuard,
  lexiconGuard,
  payloadCastsGuard,
  deliveryClaimsGuard,
  recordPayloadGuard,
  stylesGuard,
  tierGuard,
  vendoredGuard,
} from "../testing/kit/index.ts";

/**
 * Claims about a delivery this app makes, each answered.
 *
 * ── WHAT THIS LIST IS ───────────────────────────────────────────────────────
 *
 * A seeded demo delivers nothing: no email leaves, no file is written, no
 * carrier is called. Every string below says otherwise, and every one of them
 * was already shipping when the guard arrived. The list is therefore a
 * BASELINE and a RATCHET — it is what was here, written down, and a claim
 * added after today fails until somebody adds a line and says why.
 *
 * ── AND WHAT WAS FIXED RATHER THAN LISTED ───────────────────────────────────
 *
 * The invoice download toast — "Downloading inv-9.pdf", for a file that has
 * never existed — is NOT here, because the button that said it was removed,
 * and the namespace it lived in was renamed. That is the shape a fix takes;
 * the rest are deposited, see below.
 *
 * The remainder is recorded as follow-up work for this app: each of these
 * is either a demo disclaimer this app already carries in prose (the returns
 * pair), narrative fiction inside a seeded scenario (the breach screens), or a
 * simulated result that needs the same treatment the billing toast got.
 */
const DELIVERY_CLAIMS: Record<string, string> = {
  // Already honest, in prose rather than with a marker: "…in this demo — no
  // email is actually sent", translated into all eight.
  'screensB.returns.labelEmailed': 'carries its own in-sentence demo disclaimer, ×8',
  'screensB.returns.doneBody': 'carries its own in-sentence demo disclaimer, ×8',

  // Narrative inside a seeded scenario — a fictional breach that happened to a
  // fictional address before the reader arrived. Not a claim about an action
  // this app took.
  'chrome.breach.hit': 'seeded scenario: a past event in the fiction, not an action taken now',
  'screensA.breach.checkIntro': 'seeded scenario: a past event in the fiction',

  // Simulated results. Deposited as follow-up work for this app.
  'chrome.toast.downloading': 'simulated: no file is written — 27-residual, support-desk',
  'lib.clips.downloadToast': 'simulated: no file is written — 27-residual, support-desk',
  'screensA.downloads.toastFile': 'simulated: no file is written — 27-residual, support-desk',
  'lib.transfer.done': 'simulated: no email leaves — 27-residual, support-desk',
  'screensB.warranty.doneBody': 'simulated: no email leaves — 27-residual, support-desk',
  'screensB.members.inviteSentTo': 'simulated: no invite is sent — 27-residual, support-desk',
  'screensB.refer.inviteSent': 'simulated: no invite is sent — 27-residual, support-desk',
  'screensA.installers.toastRequest': 'simulated: nothing is requested — 27-residual, support-desk',
  'screensA.gift.sentNow': 'simulated: nothing is dispatched — 27-residual, support-desk',
  'chrome.recycle.title.post': 'simulated: no label is posted — 27-residual, support-desk',
  'screensB.tradein.doneTitle': 'simulated: no pack is dispatched — 27-residual, support-desk',
};


/* ─── the kit's own gates ─────────────────────────────────────────────────── */

/**
 * The vocabulary ban, over the MERGED bundle. Importing `./registry.ts` above
 * is what merges the add-on's strings into `MESSAGES` at module load — the
 * import is for its side effect as much as for `demoAddOns`. Reading the
 * host's own area modules instead would run this gate over exactly the half
 * of the copy that is not on trial.
 */
lexiconGuard(hostKit, { bundleFor: (locale) => MESSAGES[locale as keyof typeof MESSAGES] ?? {} });

brandGuard(hostKit);
labelPairingSourceGuard(hostKit);
payloadCastsGuard(hostKit);
/*
 * The facts guard reads the declaration each vendored add-on brings, and fails on
 * none, so it runs while the desk vendors one. It vendors none today (asserted
 * below, so this cannot stay off unnoticed); the day one is vendored again, it runs.
 */
if (demoAddOns().length > 0) factsGuard(hostKit);
vendoredGuard(hostKit);
stylesGuard(hostKit);
/*
 * This app labels no simulation — it has no demo-marker convention at
 * all — so every claim it makes has to be answered in `claimsDeclared`, by
 * name, with the argument being made.
 */
deliveryClaimsGuard(hostKit, {
  bundleFor: (locale) => MESSAGES[locale as keyof typeof MESSAGES] ?? {},
  /*
   * This app DOES label its simulations — it just does it in a sentence rather
   * than with a suffix: "…in this demo — no email is actually sent", translated
   * into all eight. These are that sentence's stable half, per language.
   */
  /*
   * NONE. This app labels its simulations in PROSE — "…in this demo, no email
   * is actually sent" — rather than with a suffix, and eight declared
   * substrings matched most of those and missed the ones a translator phrased
   * differently. Every claim is answered by name below instead.
   */
  demoLabels: {},
  claimsDeclared: DELIVERY_CLAIMS,
});
recordPayloadGuard(hostKit);

tierGuard(hostKit);

/* ─── what is true of THIS host and no other ──────────────────────────────── */

describe("support-desk · the add-ons it registers", () => {
  const registry = createRegistry(demoAddOns());

  it("registers none: the desk is finished without one, and every slot draws its empty state", () => {
    expect(registry.all).toEqual([]);
    expect(registeredAddOnMessageKeys()).toEqual([]);
    for (const slot of HOSTED_SLOTS) {
      expect(registry.fillsFor(slot, new Set()), slot).toEqual([]);
    }
  });

  it("holds no secret, because there is nowhere in this app to put one", () => {
    const flat = JSON.stringify(DEFAULT_ADD_ON_SETTINGS);
    expect(flat).not.toContain("api_key");
    expect(flat).not.toContain("account_number");
  });
});

/**
 * THE MAPPING THE HOST OWNS, held to what the payloads promise.
 *
 * `records.ts` is where this app's wizard state becomes the seam's shapes,
 * and the far side can never notice a wrong key or a hollow address — an
 * add-on handed a reference belonging to nothing simply reports, forever,
 * that nothing exists. `mountsGuard` would watch the rendered half of this
 * and needs a DOM; this host declares tier 1, so these cases are the half
 * that runs.
 */
describe("support-desk · the shapes it hands across the seam", () => {
  const wizard = {
    rRma: "RMA-4419137",
    rOrder: "HH-87109",
    rPicked: ["Hearth Video Doorbell"],
    rReason: "faulty",
    rMethod: "post",
  };

  it("names the record a return, identified by the RMA reference", () => {
    const payload = returnRecordFor(wizard);
    expect(payload.entity).toBe("return");
    expect(payload.recordId).toBe(wizard.rRma);
    expect(payload.now).toEqual(SHOP_CLOCK);
  });

  it("hands the dispatch panel the same reference, or the two surfaces tell two stories", () => {
    // The action fill books under `recordId` and the tracking panel looks up
    // `order.ref`; they meet inside the transport, so the two spellings of
    // the reference must be one.
    expect(inboundOrderFor(wizard).ref).toBe(returnRecordFor(wizard).recordId);
  });

  it("states its own end of the route as a complete address", () => {
    const origin = inboundOrderFor(wizard).origin;
    expect(origin.name).toBe(dataSource.brand());
    expect(origin.city.trim().length).toBeGreaterThan(0);
    expect(origin.postcode.trim().length).toBeGreaterThan(0);
    expect(origin.country).toMatch(/^[A-Z]{2}$/);
  });

  it("maps only the PICKED lines into the parcel, with real quantities", () => {
    const items = inboundOrderFor(wizard).items;
    expect(items.map((i) => i.label)).toEqual(wizard.rPicked);
    for (const item of items) {
      expect(Number.isInteger(item.quantity) && item.quantity > 0, item.label).toBe(true);
    }
  });

  it("pins the shop's clock to a working day, mid-morning", () => {
    // The carrier's collection arithmetic runs off this pin; a weekend pin
    // would make every screenshot show a postponed collection.
    const day = new Date(`${SHOP_CLOCK.iso}T12:00:00Z`).getUTCDay();
    expect(day).toBeGreaterThanOrEqual(1);
    expect(day).toBeLessThanOrEqual(5);
    expect(SHOP_CLOCK.hour).toBeLessThan(15);
  });

  it("samples the catalogue by keys that are rows", () => {
    const products = dataSource.products();
    const keys = new Set<string>(products.map((p) => p.id));
    const samples = sampleCatalogue(products);
    expect(samples.length).toBeGreaterThan(0);
    expect(samples.filter((sample) => !keys.has(sample.key))).toEqual([]);
  });
});

describe("support-desk · the slots it says it hosts", () => {
  it("hosts a strict subset of the closed registry", () => {
    for (const slot of HOSTED_SLOTS) {
      expect(slot in SLOT_FILL, slot).toBe(true);
    }
    expect(HOSTED_SLOTS.length).toBeLessThan(Object.keys(SLOT_FILL).length);
  });

  it("decides an empty behaviour for every slot it hosts, and no other", () => {
    expect(Object.keys(SLOT_EMPTY_BEHAVIOUR).sort()).toEqual([...HOSTED_SLOTS].sort());
  });

  it("does not claim the staff surfaces it has no screen for", () => {
    /*
     * `manifest.json` declares one frontend and its side is `customer`. The
     * DOING of a dispatch is somebody in a warehouse, and the checkout rate
     * step belongs to a till this help desk does not have. Named here rather
     * than merely absent, because "we did not get to it" and "this app has no
     * such surface" look identical in a list.
     */
    const hosted: readonly string[] = HOSTED_SLOTS;
    for (const slot of ["order.dispatch.actions", "checkout.delivery.methods"]) {
      expect(hosted.includes(slot), slot).toBe(false);
    }
  });
});
