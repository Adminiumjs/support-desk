/**
 * `manifest.json`, assembled from the modules beside this file.
 *
 * The manifest is what Adminium installs: the tables and the desk word over
 * them, the roles, the customer side's read doors, the console's Overview and
 * the starting rows. It is written from typed modules because it is long and
 * mostly the same eight languages over and over; the modules say each thing
 * once. The file itself is checked in, and `manifest-drift.test.ts` fails when
 * it and the modules disagree (`npm run manifest` re-writes it).
 */
import SKIN_CONTRACT from "../../public/skin-contract.json";
import { POINTS_TO_CHECK } from "../legal/points-to-check.ts";
import { SAMPLE_PEOPLE } from "../sample/hearth.ts";
import { ADD_ONS } from "./add-ons.ts";
import { untranslated } from "./labels.ts";
import { NAV_GROUPS, pages } from "./pages.ts";
import { PUBLIC_ACCESS, PUBLIC_KEYS } from "./public.ts";
import { ROLES } from "./roles.ts";
import { SEEDS } from "./seeds.ts";
import { TABLES } from "./tables.ts";

/**
 * This release: the desk rebuilt on Adminium's desk door. 0.1.0 was a browser
 * mock-up whose tables had another shape and no prefix, and it was never
 * released, so nothing updates from it.
 */
export const VERSION = "0.2.3";

/** The first Adminium that lists an app's points to check for the owner, beside the legal texts. */
export const MIN_ADMINIUM = "0.4.34";

/** 0.1.x kept its tables unprefixed and in another shape: it cannot be updated in place. */
export const UPDATES_FROM = ">=0.2.0";

/**
 * The legal texts the customer side shows, kept by Adminium per install and
 * written in Studio › Legal texts: a legal notice and a privacy notice.
 * Nothing is sold, so there are no terms and no withdrawal text. The business
 * name automatic mail carries is the install's own identity; until the owner
 * names one in Studio it is read from the desk's settings.
 */
export const LEGAL = {
  kinds: ["legal_notice", "privacy"],
  identity: { table: "desk_settings", name: "business_name", email: "business_email" },
};

/**
 * Who the customers are, so export and erase find every copy of them: a
 * ticket keeps the name and address its form or chat handed in.
 */
export const PEOPLE = [
  {
    table: "customers",
    kind: "people",
    email: "email",
    name: "name",
    firstName: "firstWordOfName",
    language: "language",
    copies: [
      { table: "tickets", column: "name", holds: "name", via: "customer_id" },
      { table: "tickets", column: "email", holds: "email", via: "customer_id" },
    ],
  },
];

const ENV = {
  VITE_ADMINIUM_API_BASE_URL: { required: false, example: "https://admin.example.com" },
  VITE_ADMINIUM_PUBLISHABLE_KEY: { required: false, example: "adm_pub_..." },
};

export function buildManifest(): Record<string, unknown> {
  return {
    kind: "app",
    manifestVersion: 1,
    key: "helpdesk",
    name: "Support Desk",
    version: VERSION,
    publisher: { id: "adminium", name: "Adminium", url: "https://adminium.dev" },
    license: "MIT",
    description: {
      key: "mft.helpdesk.desc",
      fallback: "A help desk for a small support team: one queue, replies by e-mail, internal notes, reply targets on your working hours, a help centre and a customer's own requests, backed by your own database.",
    },
    categories: ["crm"],
    compatibility: {
      minAdminiumVersion: MIN_ADMINIUM,
      updatesFrom: UPDATES_FROM,
      engines: ["sqlite", "postgres", "mysql"],
      requires: ["realtime"],
    },
    capabilities: ["email-delivery", "file-storage", "realtime"],
    frontends: [
      { side: "staff", kind: "spa", entry: "index.html", env: ENV, placement: "internal", routes: { queue: "/", held: "/held" } },
      // The help centre's routes, the ones its skin contract (`public/skin-contract.json`) lets a skin link to.
      {
        side: "customer",
        kind: "spa",
        entry: "index.html",
        env: ENV,
        // Each install's help centre is its own (`/apps/helpdesk/<slug>/customer/`), and a business's own skin package
        // written for this contract's major can dress it (the build carries the contract beside its index).
        instances: true,
        skin: { contract: SKIN_CONTRACT.contract },
        routes: {
          home: "/",
          help: "/help",
          new: "/new",
          requests: "/requests",
          status: "/status",
          signin: "/sign-in",
          confirm: "/confirm",
          "legal-notice": "/legal-notice",
          privacy: "/privacy",
          accessibility: "/accessibility",
        },
      },
    ],
    navGroups: NAV_GROUPS,
    addOns: ADD_ONS,
    requiredSchema: { prefixed: true, tables: TABLES },
    seeds: SEEDS,
    pages: pages(),
    roles: ROLES,
    publicKeys: PUBLIC_KEYS,
    publicAccess: PUBLIC_ACCESS,
    people: PEOPLE,
    legal: LEGAL,
    points: POINTS_TO_CHECK,
    sampleData: { file: "seeds/helpdesk.sample.json", people: SAMPLE_PEOPLE },
  };
}

/** The manifest as it is written to disk: two-space JSON and a final newline. */
export function manifestText(): string {
  const text = `${JSON.stringify(buildManifest(), null, 2)}\n`;
  const missing = untranslated();
  if (missing.length > 0) {
    throw new Error(`these labels have no translation in translations/manifest, so the manifest would show English in seven languages:\n  ${missing.join("\n  ")}`);
  }
  return text;
}
