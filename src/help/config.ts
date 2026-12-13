/**
 * WHAT THE HELP CENTRE IS SERVED WITH: its key and where to call.
 *
 * Baked into a standalone build (`VITE_ADMINIUM_API_BASE_URL` and
 * `VITE_ADMINIUM_PUBLISHABLE_KEY`), or served by Adminium beside a hosted
 * customer bundle as `surface-config.json`: the newest browser key bound to
 * the app, its real table names, its other keys (`ticket`, a request's own
 * link), the skin and look, and where changed words are read. A mount under
 * an instance (`/apps/<key>/<slug>/customer/`) and a mapped domain (`/`)
 * each ask their own document, so an instance never serves another's rows.
 */
export interface HelpConfig {
  baseUrl: string;
  publishableKey: string;
  tables: Record<string, string>;
  publicKeys: Record<string, string>;
  appName: string | null;
  /** Where words people changed are read: `<base><part>/<tag>.json?v=<v>`. */
  translations: { base: string; v: number | null } | null;
  skin: unknown;
  look: string | null;
}

const strings = (value: unknown): Record<string, string> => {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value as Record<string, unknown>).filter((e): e is [string, string] => typeof e[1] === "string" && e[1] !== ""));
};

/** Where the config document sits for this page: the app's mount, an instance's, or a mapped domain's root. */
export function configBase(bakedBase: string, pathname: string): string {
  const baked = bakedBase.endsWith("/") ? bakedBase : `${bakedBase}/`;
  const b = baked.split("/").filter((p) => p !== "");
  if (b.length !== 3 || b[0] !== "apps") return baked;
  const [, appKey, side] = b;
  const [root, app, slug, foundSide] = pathname.split("/").filter((p) => p !== "");
  if (root === "apps" && app === appKey && slug === side) return baked;
  if (root === "apps" && app === appKey && foundSide === side && slug !== undefined && slug !== "staff" && slug !== "customer") return `/apps/${appKey}/${slug}/${side}/`;
  if (root !== "apps") return "/";
  return baked;
}

export async function resolveHelpConfig(options: { hosted: boolean; fetchImpl?: typeof fetch; pathname?: string; origin?: string } = { hosted: false }): Promise<HelpConfig | null> {
  const bakedUrl = import.meta.env.VITE_ADMINIUM_API_BASE_URL;
  const bakedKey = import.meta.env.VITE_ADMINIUM_PUBLISHABLE_KEY;
  if (typeof bakedUrl === "string" && bakedUrl !== "" && typeof bakedKey === "string" && bakedKey !== "")
    return { baseUrl: bakedUrl, publishableKey: bakedKey, tables: {}, publicKeys: {}, appName: null, translations: null, skin: null, look: null };
  if (!options.hosted) return null;
  const base = configBase(import.meta.env.BASE_URL, options.pathname ?? window.location.pathname);
  try {
    const res = await (options.fetchImpl ?? fetch)(`${base}surface-config.json`, { cache: "no-store" });
    if (!res.ok) return null;
    const doc = (await res.json()) as Record<string, unknown> | null;
    if (doc === null || typeof doc !== "object") return null;
    const key = doc["publishableKey"];
    if (typeof key !== "string" || key === "") return null;
    const served = doc["baseUrl"];
    const tr = doc["translations"] as { base?: unknown; v?: unknown } | undefined;
    return {
      baseUrl: typeof served === "string" && served !== "" ? served : (options.origin ?? window.location.origin),
      publishableKey: key,
      tables: strings(doc["tables"]),
      publicKeys: strings(doc["publicKeys"]),
      appName: typeof doc["appName"] === "string" && doc["appName"] !== "" ? doc["appName"] : null,
      translations: tr !== undefined && typeof tr.base === "string" ? { base: tr.base.endsWith("/") ? tr.base : `${tr.base}/`, v: typeof tr.v === "number" ? tr.v : null } : null,
      skin: doc["skin"] ?? null,
      look: typeof doc["look"] === "string" ? doc["look"] : null,
    };
  } catch {
    return null;
  }
}

const asked = new Map<string, Promise<Record<string, string>>>();

/** The customer words people changed for one language, or none. Asked once per page and language. */
export function changedWords(config: HelpConfig | null, tag: string): Promise<Record<string, string>> {
  if (config?.translations == null) return Promise.resolve({});
  const { base, v } = config.translations;
  const url = `${base}customer/${tag}.json${v === null ? "" : `?v=${String(v)}`}`;
  let p = asked.get(url);
  if (p === undefined) {
    p = fetch(url)
      .then((r) => (r.ok ? (r.json() as Promise<unknown>) : {}))
      .then(strings)
      .catch(() => ({}));
    asked.set(url, p);
  }
  return p;
}
