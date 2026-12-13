/**
 * The app's section in Adminium's console. The work happens on the desk; the
 * console has the Support Overview (`overview.ts`) and the product list the
 * help articles and the new-request form offer.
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
];
