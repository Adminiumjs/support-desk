/**
 * The app's section in Adminium's console. The work happens on the desk; the
 * console has the Support Overview (`overview.ts`), the product list the
 * help articles and the new-request form offer, and the desk's settings: its
 * name and the business automatic mail signs with, when a solved request
 * closes and a reply reopens it, and which parts of the help centre are on.
 * How the help centre looks is set on the desk's Look pane, not here.
 */
import { l, titles } from "./labels.ts";
import { OVERVIEW_LAYOUT } from "./overview.ts";

export const NAV_GROUPS = [{ key: "support", label: l("Support"), order: 1 }];

export const pages = (): Record<string, unknown>[] => [
  {
    ref: "hd-overview",
    template: "page-dashboard",
    title: { key: "mft.helpdesk.page.overview", fallback: "Support Overview" },
    titles: titles("Support Overview"),
    nav: { group: "overview", icon: "layout-dashboard", order: 0 },
    config: { layout: OVERVIEW_LAYOUT },
  },
  {
    ref: "hd-products",
    template: "page-crud",
    title: { key: "mft.helpdesk.page.products", fallback: "Products" },
    titles: titles("Products"),
    nav: { group: "support", icon: "package", order: 1 },
    bindings: { rows: "products" },
  },
  {
    ref: "hd-settings",
    template: "page-crud",
    title: { key: "mft.helpdesk.page.settings", fallback: "Desk settings" },
    titles: titles("Desk settings"),
    nav: { group: "support", icon: "settings", order: 2 },
    bindings: { rows: "desk_settings" },
    config: {
      form: {
        v: 2,
        sections: [
          {
            id: "names",
            fields: [
              { column: "desk_name", control: "title", span: 2 },
              { column: "business_name" },
              { column: "business_email", control: "email" },
            ],
          },
          {
            id: "handling",
            fields: [
              { column: "close_after_days", control: "stepper" },
              { column: "reopen_days", control: "stepper" },
              { column: "unconfirmed_days", control: "stepper" },
              { column: "at_risk_share", control: "stepper" },
              { column: "per_person", control: "toggle-row", span: 2 },
            ],
          },
          {
            id: "customer-side",
            fields: [
              { column: "kb_on", control: "toggle-row", span: 2 },
              { column: "web_form_on", control: "toggle-row", span: 2 },
              { column: "status_on", control: "toggle-row", span: 2 },
              { column: "ratings_on", control: "toggle-row", span: 2 },
            ],
          },
        ],
      },
    },
  },
];
