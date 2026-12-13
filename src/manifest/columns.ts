/**
 * The column makers every table module uses, and the shapes they make.
 *
 * Who decides a column is said where it is declared: Adminium's desk door (a
 * ticket and everything kept with it, `desk.ts`), Adminium itself (a stamp, a
 * default), or a person through a role's grants on the desk's settings and
 * lists. A column that holds something about a person is marked `personal`
 * by `mine`, so the export and erase paths know it.
 */
import { l, type Labels } from "./labels.ts";

export type Tone = "pos" | "warn" | "danger" | "info" | "neutral" | "accent";

export interface Column {
  ref: string;
  type: "int" | "text" | "bool" | "enum" | "date" | "timestamptz" | "fk" | "json";
  role?: "pk" | "created_at" | "updated_at";
  semantic?: "name" | "email" | "image";
  nullable?: true;
  enum?: string[];
  references?: string;
  default?: string | number | boolean;
  maxLength?: number;
  unique?: true;
  index?: true;
  hidden?: true;
  rules?: Record<string, unknown>;
  label?: Labels;
}

export interface Table {
  ref: string;
  label: Labels;
  labelPlural: Labels;
  keyField?: string;
  private?: true;
  unique?: string[][];
  indexes?: string[][];
  states?: Record<string, unknown>;
  belongs?: Record<string, unknown>[];
  desk?: Record<string, unknown>;
  columns: Column[];
}

export const id: Column = { ref: "id", type: "int", role: "pk" };
export const opt = { nullable: true } as const;

export function text(ref: string, maxLength: number, label: string, more: Partial<Column> = {}): Column {
  return { ref, type: "text", maxLength, label: l(label), ...more };
}
/** Long text with no length the engine checks: a message, a note, an article. */
export function prose(ref: string, label: string, more: Partial<Column> = {}): Column {
  return { ref, type: "text", label: l(label), ...more };
}
export function int(ref: string, label: string, more: Partial<Column> = {}): Column {
  return { ref, type: "int", label: l(label), ...more };
}
export function bool(ref: string, label: string, value: boolean, more: Partial<Column> = {}): Column {
  return { ref, type: "bool", default: value, label: l(label), ...more };
}
export function fk(ref: string, references: string, label: string, more: Partial<Column> = {}): Column {
  return { ref, type: "fk", references, label: l(label), ...more };
}
export function date(ref: string, label: string, more: Partial<Column> = {}): Column {
  return { ref, type: "date", label: l(label), ...more };
}
export function at(ref: string, label: string, more: Partial<Column> = {}): Column {
  return { ref, type: "timestamptz", label: l(label), ...more };
}
export function json(ref: string, label: string, more: Partial<Column> = {}): Column {
  return { ref, type: "json", label: l(label), ...more };
}
/** When the row was made: Adminium's clock, never a writer's. */
export const created = (label = "Created"): Column => ({ ref: "created_at", type: "timestamptz", role: "created_at", label: l(label) });
/** A staff account: a person's sign-in, never a typed name. Empty until they have one. */
export function staff(ref: string, label: string, more: Partial<Column> = {}): Column {
  const { rules, ...rest } = more;
  return { ref, type: "text", maxLength: 36, nullable: true, label: l(label), rules: { staff: true, ...rules }, ...rest };
}
/** An enum, each value labelled, with tones where a list shows it as a chip. */
export function choice(ref: string, label: string, values: Record<string, string>, more: Partial<Column> & { tones?: Record<string, Tone> } = {}): Column {
  const { tones, rules, ...rest } = more;
  return {
    ref,
    type: "enum",
    enum: Object.keys(values),
    label: l(label),
    ...rest,
    rules: {
      ...rules,
      enumLabels: {
        labels: Object.fromEntries(Object.entries(values).map(([value, word]) => [value, l(word)])),
        ...(tones === undefined ? {} : { tones }),
      },
    },
  };
}
/** The same column, marked as personal data whatever its name suggests. */
export function mine(column: Column): Column {
  return { ...column, rules: { ...column.rules, personal: true } };
}
/** The same column, held to an e-mail address on every write. Empty stays allowed. */
export function address(column: Column): Column {
  return { ...column, rules: { ...column.rules, validation: { format: "email" } } };
}
/** The same column, never left blank by a write: `""` and spaces are refused. */
export function filled(column: Column): Column {
  const validation = (column.rules?.["validation"] ?? {}) as Record<string, unknown>;
  return { ...column, rules: { ...column.rules, validation: { ...validation, minLength: 1 } } };
}
/** The same column, unique. */
export const once = (column: Column): Column => ({ ...column, unique: true });
/** A table's two names. */
export const named = (one: string, many: string) => ({ label: l(one), labelPlural: l(many) });
