/**
 * The staff side's requests to Adminium, through the operator's own session:
 * the desk door (`/desk/…`), the generic data door (`/data/…`) and the rest of
 * the API, with the CSRF token on every write. A reply over 499 or none at
 * all is a lost reply (try again); a refusal carries the server's reason.
 */
import { DeskError, LostReply } from "./port.ts";
import type { StaffDeskConfig } from "./staff-port.ts";

const API = "/api/v1";
const CSRF_HEADER = "x-adminium-csrf";
export type Row = Record<string, unknown>;

export const text = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);
export const record = (v: unknown): Row => (v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Row) : {});
export const key = (v: unknown): string | null => (v === null || v === undefined || v === "" ? null : String(v));
export const num = (v: unknown): number => (typeof v === "number" ? v : Number(v ?? 0) || 0);
export const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
export const flag = (v: unknown): boolean => v === true || v === 1 || v === "1" || v === "true" || v === "t";
/** A JSON column as the door hands it: parsed, or as text on an engine that keeps it so. */
export const jsonOf = (v: unknown): unknown => {
  if (typeof v !== "string") return v ?? null;
  try {
    return JSON.parse(v);
  } catch {
    return null;
  }
};

export type Where = { column: string; op: string; value?: unknown };
export const where = (...conditions: Where[]): string => JSON.stringify(conditions.length === 1 ? conditions[0] : { and: conditions });

export function staffHttp(config: StaffDeskConfig, fetchImpl: typeof fetch) {
  const conn = encodeURIComponent(config.connectionId);
  const real = (ref: string): string => config.tables[ref] ?? ref;
  const desk = (rest: string): string => `/desk/${conn}/${encodeURIComponent(real("tickets"))}${rest}`;
  const data = (ref: string, rest = ""): string => `/data/${conn}/${encodeURIComponent(real(ref))}${rest}`;

  async function send(method: string, path: string, body?: unknown): Promise<unknown> {
    const headers: Record<string, string> = { accept: "application/json" };
    if (method !== "GET") headers[CSRF_HEADER] = config.csrfToken;
    if (body !== undefined) headers["content-type"] = "application/json";
    let res: Response;
    try {
      res = await fetchImpl(`${API}${path}`, { method, credentials: "same-origin", headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    } catch (cause) {
      throw new LostReply(cause);
    }
    if (res.status >= 500) throw new LostReply(res.status);
    if (res.status === 204) return null;
    let doc: unknown = null;
    try {
      doc = await res.json();
    } catch {
      if (res.ok) return null;
    }
    if (res.ok) return doc;
    const error = record(record(doc)["error"]);
    const details = record(error["details"]);
    const reason = text(details["reason"]);
    throw new DeskError(res.status, reason ?? text(error["code"]) ?? "ERROR", text(error["message"]) ?? "", details);
  }
  /** One page of a table's rows, as this person's grants and row limits read them. */
  const rows = async (ref: string, q: Record<string, string | number> = {}): Promise<Row[]> => {
    const search = new URLSearchParams(Object.entries({ limit: 200, ...q }).map(([k, v]) => [k, String(v)]));
    return list(record(await send("GET", data(ref, `?${search.toString()}`)))["data"]) as Row[];
  };
  /** Every row, a page at a time, up to `most`. */
  const all = async (ref: string, q: Record<string, string | number> = {}, most = 2000): Promise<Row[]> => {
    const out: Row[] = [];
    for (let offset = 0; offset < most; offset += 200) {
      const page = await rows(ref, { ...q, offset, limit: 200 });
      out.push(...page);
      if (page.length < 200) break;
    }
    return out;
  };
  const create = async (ref: string, values: Row): Promise<Row> => record(record(await send("POST", data(ref), { values }))["data"]);
  const update = async (ref: string, id: string, values: Row): Promise<Row> => record(record(await send("PATCH", data(ref, `/${encodeURIComponent(id)}`), { values }))["data"]);
  const remove = async (ref: string, id: string): Promise<void> => {
    await send("DELETE", data(ref, `/${encodeURIComponent(id)}?confirm=true`));
  };
  return { send, rows, all, create, update, remove, desk, data, real };
}

export type StaffHttp = ReturnType<typeof staffHttp>;
