/**
 * THE RECORDS SCREENS' BLOCKS, drawn from the comp's: a grid of cards (a
 * card of facts, a table, a list of rows, a callout, a form), a row of
 * section tabs, and the plain loading, offline and refused states.
 *
 * A table is a real table: on a phone its headings hide and each value
 * carries its own label. A callout is a live region only when it says
 * something that just changed. A hint is described only when there is one.
 */
import { CircleAlert, GripVertical, type LucideIcon } from "lucide-react";
import { useId, type DragEvent, type ReactNode } from "react";

import { useDeskI18n } from "./i18n.tsx";
import type { Tone } from "./words.ts";

import "./blocks.css";

export function Blocks({ children, label }: { children: ReactNode; label?: string }): ReactNode {
  return (
    <div className="bk" aria-label={label}>
      {children}
    </div>
  );
}

/** Half the grid on a wide screen, the whole row on a phone. */
type Span = "half" | "full";

export function Pill({ tone, children }: { tone: Tone; children: ReactNode }): ReactNode {
  return <span className={`pill tone-${tone}`}>{children}</span>;
}

export interface Action {
  label: string;
  onClick?: () => void;
  icon?: LucideIcon;
  primary?: boolean;
  danger?: boolean;
  disabled?: boolean;
  /** A longer name for a screen reader, when the label repeats on every row. */
  name?: string;
  href?: string;
  /** A page elsewhere (opened in a new tab), not a file to save. */
  external?: boolean;
}

export function Btn({ a, small }: { a: Action; small?: boolean }): ReactNode {
  const Icon = a.icon;
  const cls = ["bk-btn", small === true ? "s" : "", a.primary === true ? "primary" : "", a.danger === true ? "danger" : ""].filter(Boolean).join(" ");
  const inner = (
    <>
      {Icon !== undefined && <Icon size={15} aria-hidden />}
      <span>{a.label}</span>
    </>
  );
  if (a.href !== undefined && a.disabled !== true)
    return (
      <a className={cls} href={a.href} aria-label={a.name} {...(a.external === true ? { target: "_blank", rel: "noopener noreferrer" } : { download: true })}>
        {inner}
      </a>
    );
  return (
    <button type="button" className={cls} onClick={a.onClick} disabled={a.disabled} aria-label={a.name}>
      {inner}
    </button>
  );
}

const Actions = ({ list, end, small }: { list: Action[]; end?: boolean; small?: boolean }): ReactNode =>
  list.length === 0 ? null : (
    <div className={end === true ? "bk-actions end" : "bk-actions"}>
      {list.map((a) => (
        <Btn key={a.label} a={a} small={small} />
      ))}
    </div>
  );

export function Card({ title, sub, span = "half", actions = [], children }: { title: string; sub?: string; span?: Span; actions?: Action[]; children: ReactNode }): ReactNode {
  return (
    <section className={`bk-card bk-${span}`}>
      <h2 dir="auto">{title}</h2>
      {sub !== undefined && sub !== "" && <p className="bk-card-sub">{sub}</p>}
      {children}
      <Actions list={actions} />
    </section>
  );
}

/** One fact on a card: a name, and its value as text, a mono figure or a pill. */
export function Fact({ k, children, mono, kMono }: { k: string; children: ReactNode; mono?: boolean; kMono?: boolean }): ReactNode {
  return (
    <div className="bk-fact">
      <span className={kMono === true ? "bk-fact-k mono" : "bk-fact-k"} dir="auto">
        {k}
      </span>
      <span className={mono === true ? "bk-fact-v mono" : "bk-fact-v"} dir="auto">
        {children}
      </span>
    </div>
  );
}

export interface Column {
  label: string;
  /** A width on a wide screen ("110px"); the rest share what is left. */
  width?: string;
  /** Kept to the end of the row. */
  end?: boolean;
}

export function Table({
  title,
  label,
  columns,
  rows,
  foot,
  actions = [],
  span = "full",
}: {
  title?: string;
  /** The table's name when it has no title on screen. */
  label: string;
  columns: Column[];
  rows: { key: string; cells: ReactNode[]; onOpen?: () => void; openName?: string }[];
  foot?: ReactNode;
  actions?: Action[];
  span?: Span;
}): ReactNode {
  const id = useId();
  return (
    <section className={`bk-table bk-${span}`} aria-labelledby={title === undefined ? undefined : id}>
      {title !== undefined && (
        <div className="bk-table-head">
          <h2 id={id} dir="auto">
            {title}
          </h2>
        </div>
      )}
      {actions.length > 0 && <Actions list={actions} end />}
      {/* The roles stay explicit: a phone lays the rows out as blocks, which some browsers read as no table. */}
      <table role="table" aria-label={title === undefined ? label : undefined}>
        <colgroup>
          {columns.map((c, i) => (
            <col key={i} style={c.width === undefined ? undefined : { width: c.width }} />
          ))}
        </colgroup>
        <thead role="rowgroup">
          <tr role="row">
            {columns.map((c, i) => (
              <th key={i} scope="col" role="columnheader" className={c.end === true ? "end" : undefined}>
                {c.label === "" ? <span className="sr">{label}</span> : c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody role="rowgroup">
          {rows.map((r) => (
            <tr key={r.key} role="row" data-open={r.onOpen === undefined ? undefined : "true"}>
              {r.cells.map((cell, i) => {
                const c = columns[i]!;
                const Cell = i === 0 ? "th" : "td";
                return (
                  <Cell key={i} scope={i === 0 ? "row" : undefined} role={i === 0 ? "rowheader" : "cell"} data-label={c.label === "" ? undefined : c.label} className={c.end === true ? "end" : undefined}>
                    {i === 0 && r.onOpen !== undefined ? (
                      <button type="button" className="bk-row-open" onClick={r.onOpen} aria-label={r.openName}>
                        {cell}
                      </button>
                    ) : (
                      cell
                    )}
                  </Cell>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {foot !== undefined && <div className="bk-table-foot">{foot}</div>}
    </section>
  );
}

/** A cell's two lines: the value, and a quieter one under it. */
export function Two({ text, sub, strong }: { text: ReactNode; sub?: ReactNode; strong?: boolean }): ReactNode {
  return (
    <span className="bk-two">
      <span className={strong === true ? "bk-two-a strong" : "bk-two-a"} dir="auto">
        {text}
      </span>
      {sub !== undefined && sub !== "" && (
        <span className="bk-two-b" dir="auto">
          {sub}
        </span>
      )}
    </span>
  );
}

export const Mono = ({ children }: { children: ReactNode }): ReactNode => (
  <span className="bk-mono" dir="auto">
    {children}
  </span>
);

export function Tile({ initials, text }: { initials: string; text: string }): ReactNode {
  return (
    <span className="bk-tile">
      <span className="bk-tile-i" aria-hidden>
        {initials}
      </span>
      <span className="bk-tile-t" dir="auto">
        {text}
      </span>
    </span>
  );
}

export function List({ title, hint, span = "full", children, ordered }: { title?: string; hint?: string; span?: Span; children: ReactNode; ordered?: boolean }): ReactNode {
  const id = useId();
  const Tag = ordered === true ? "ol" : "ul";
  return (
    <section className={`bk-list bk-${span}`} aria-labelledby={title === undefined ? undefined : id}>
      {title !== undefined && (
        <h2 id={id} dir="auto">
          {title}
        </h2>
      )}
      {hint !== undefined && <p className="bk-hint">{hint}</p>}
      <Tag>{children}</Tag>
    </section>
  );
}

export interface DragProps {
  draggable: true;
  onDragStart: (e: DragEvent) => void;
  onDragOver: (e: DragEvent) => void;
  onDrop: (e: DragEvent) => void;
}

export function Row({
  icon: Icon,
  title,
  meta,
  pills,
  sub,
  pre,
  actions = [],
  drag,
}: {
  icon?: LucideIcon;
  title: ReactNode;
  meta?: ReactNode;
  pills?: ReactNode;
  sub?: ReactNode;
  pre?: string;
  actions?: Action[];
  drag?: DragProps;
}): ReactNode {
  return (
    <li className="bk-row" {...drag}>
      {drag !== undefined && (
        <span className="bk-grip" aria-hidden>
          <GripVertical size={16} />
        </span>
      )}
      {Icon !== undefined && (
        <span className="bk-row-icon" aria-hidden>
          <Icon size={16} />
        </span>
      )}
      <div className="bk-row-body">
        <div className="bk-row-line">
          <strong dir="auto">{title}</strong>
          {pills}
          {meta !== undefined && meta !== "" && <span className="bk-row-meta">{meta}</span>}
        </div>
        {sub !== undefined && sub !== "" && (
          <span className="bk-row-sub" dir="auto">
            {sub}
          </span>
        )}
        {pre !== undefined && (
          <pre className="bk-pre" dir="ltr">
            {pre}
          </pre>
        )}
        <Actions list={actions} small />
      </div>
    </li>
  );
}

export function Callout({
  tone,
  icon: Icon,
  title,
  text,
  actions = [],
  live,
  span = "full",
}: {
  tone: Tone;
  icon: LucideIcon;
  title?: string;
  text?: ReactNode;
  actions?: Action[];
  /** It says something that just changed: read out when it appears. */
  live?: boolean;
  span?: Span;
}): ReactNode {
  return (
    <div className={`bk-callout tone-${tone} bk-${span}`} role={live === true ? "status" : undefined}>
      <span className="bk-callout-icon" aria-hidden>
        <Icon size={18} />
      </span>
      <div className="bk-callout-body">
        {title !== undefined && <strong dir="auto">{title}</strong>}
        {text !== undefined && text !== "" && <span className="bk-callout-text">{text}</span>}
        <Actions list={actions} />
      </div>
    </div>
  );
}

export function Form({ title, sub, span = "full", actions = [], children, onSubmit }: { title?: string; sub?: string; span?: Span; actions?: Action[]; children: ReactNode; onSubmit?: () => void }): ReactNode {
  return (
    <form
      className={`bk-form bk-${span}`}
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit?.();
      }}
      noValidate
    >
      {title !== undefined && (
        <div className="bk-form-head">
          <h2 dir="auto">{title}</h2>
          {sub !== undefined && sub !== "" && <span>{sub}</span>}
        </div>
      )}
      {children}
      <Actions list={actions} end />
    </form>
  );
}

function FieldFoot({ id, hint, error }: { id: string; hint?: string; error?: string }): ReactNode {
  return (
    <>
      {error !== undefined && error !== "" && (
        <span id={`${id}-e`} className="bk-error" role="alert">
          <CircleAlert size={14} aria-hidden />
          {error}
        </span>
      )}
      {hint !== undefined && hint !== "" && (
        <span id={`${id}-h`} className="bk-field-hint">
          {hint}
        </span>
      )}
    </>
  );
}
const describedBy = (id: string, hint?: string, error?: string): string | undefined => {
  const ids = [error !== undefined && error !== "" ? `${id}-e` : "", hint !== undefined && hint !== "" ? `${id}-h` : ""].filter(Boolean);
  return ids.length === 0 ? undefined : ids.join(" ");
};

export function TextField({
  label,
  value,
  onChange,
  hint,
  error,
  mono,
  type = "text",
  autoComplete = "off",
  inputRef,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  hint?: string;
  error?: string;
  mono?: boolean;
  type?: "text" | "search";
  autoComplete?: string;
  inputRef?: React.Ref<HTMLInputElement>;
}): ReactNode {
  const id = useId();
  return (
    <div className="bk-field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        ref={inputRef}
        type={type}
        value={value}
        className={mono === true ? "mono" : undefined}
        autoComplete={autoComplete}
        aria-invalid={error !== undefined && error !== "" ? true : undefined}
        aria-describedby={describedBy(id, hint, error)}
        onChange={(e) => onChange(e.target.value)}
        dir="auto"
      />
      <FieldFoot id={id} hint={hint} error={error} />
    </div>
  );
}

export function AreaField({ label, value, onChange, hint, error, rows = 5 }: { label: string; value: string; onChange: (v: string) => void; hint?: string; error?: string; rows?: number }): ReactNode {
  const id = useId();
  return (
    <div className="bk-field">
      <label htmlFor={id}>{label}</label>
      <textarea
        id={id}
        value={value}
        rows={rows}
        aria-invalid={error !== undefined && error !== "" ? true : undefined}
        aria-describedby={describedBy(id, hint, error)}
        onChange={(e) => onChange(e.target.value)}
        dir="auto"
      />
      <FieldFoot id={id} hint={hint} error={error} />
    </div>
  );
}

export interface Choice {
  value: string;
  label: string;
}

export function SelectField({ label, value, onChange, options, groups, hint, quiet = false }: { label: string; value: string; onChange: (v: string) => void; options?: Choice[]; groups?: { label: string; options: Choice[] }[]; hint?: string; /** A field in a table's cell: its column says what it is, so its own name is heard, not shown. */ quiet?: boolean }): ReactNode {
  const id = useId();
  return (
    <div className="bk-field">
      <label htmlFor={id} className={quiet ? "sr" : undefined}>
        {label}
      </label>
      <select id={id} value={value} aria-describedby={describedBy(id, hint)} onChange={(e) => onChange(e.target.value)}>
        {options?.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
        {groups?.map((g) =>
          g.options.length === 0 ? null : (
            <optgroup key={g.label} label={g.label}>
              {g.options.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </optgroup>
          ),
        )}
      </select>
      <FieldFoot id={id} hint={hint} />
    </div>
  );
}

export function RadioField({ label, value, onChange, options, disabled }: { label: string; value: string; onChange: (v: string) => void; options: (Choice & { sub?: string })[]; disabled?: boolean }): ReactNode {
  const id = useId();
  return (
    <fieldset className="bk-radios" disabled={disabled}>
      <legend>{label}</legend>
      {options.map((o) => (
        <label key={o.value} className="bk-radio" data-on={o.value === value ? "true" : undefined}>
          <input type="radio" name={id} value={o.value} checked={o.value === value} onChange={() => onChange(o.value)} />
          <span>
            <span className="bk-radio-l">{o.label}</span>
            {o.sub !== undefined && <span className="bk-radio-s">{o.sub}</span>}
          </span>
        </label>
      ))}
    </fieldset>
  );
}

export interface SubTab {
  key: string;
  label: string;
  onClick: () => void;
}

/** A section's own tabs under the top bar: each a page of its own, so the current one is the page. */
export function SubTabs({ tabs, current, label }: { tabs: SubTab[]; current: string; label: string }): ReactNode {
  return (
    <nav className="bk-tabs" aria-label={label}>
      {tabs.map((tab) => (
        <button key={tab.key} type="button" aria-current={tab.key === current ? "page" : undefined} onClick={tab.onClick}>
          {tab.label}
        </button>
      ))}
    </nav>
  );
}

/** While a screen reads. */
export function Reading(): ReactNode {
  const { t } = useDeskI18n();
  return (
    <div className="bk-reading" aria-busy="true">
      <span className="sr">{t("loading")}</span>
      <div className="skel bk-skel-a" />
      <div className="skel bk-skel-b" />
      <div className="skel bk-skel-c" />
    </div>
  );
}

/** A read that failed: lost (try again) or refused (said plainly). */
export function Failed({ refused, onRetry }: { refused: boolean; onRetry: () => void }): ReactNode {
  const { t } = useDeskI18n();
  return (
    <div className="q-empty">
      <h2>{refused ? t("noAccessTitle") : t("offline")}</h2>
      <p>{refused ? t("noAccessText") : t("offlineText")}</p>
      {!refused && (
        <button type="button" onClick={onRetry}>
          {t("retry")}
        </button>
      )}
    </div>
  );
}

/**
 * A switch: a real checkbox with the switch role, its name the label. Off is
 * drawn with a 3:1 border so it reads as a control, not as empty space.
 */
export function ToggleField({ label, on, onChange, hint, disabled }: { label: string; on: boolean; onChange: (on: boolean) => void; hint?: string; disabled?: boolean }): ReactNode {
  const id = useId();
  return (
    <div className="bk-field bk-toggle-field">
      <label className="bk-toggle" htmlFor={id}>
        <input id={id} type="checkbox" role="switch" checked={on} disabled={disabled} aria-describedby={describedBy(id, hint)} onChange={(e) => onChange(e.target.checked)} />
        <span className="bk-knob" aria-hidden />
        <span className="bk-toggle-l">{label}</span>
      </label>
      <FieldFoot id={id} hint={hint} />
    </div>
  );
}

/** A whole number: a text box for digits (a phone's number pad), checked by the caller. */
export function NumberField({ label, value, onChange, hint, error, unit }: { label: string; value: string; onChange: (v: string) => void; hint?: string; error?: string; unit?: string }): ReactNode {
  const id = useId();
  return (
    <div className="bk-field">
      <label htmlFor={id}>{label}</label>
      <span className="bk-unit">
        <input
          id={id}
          inputMode="numeric"
          value={value}
          className="mono"
          autoComplete="off"
          aria-invalid={error !== undefined && error !== "" ? true : undefined}
          aria-describedby={describedBy(id, hint, error)}
          onChange={(e) => onChange(e.target.value)}
        />
        {unit !== undefined && <span aria-hidden>{unit}</span>}
      </span>
      <FieldFoot id={id} hint={hint} error={error} />
    </div>
  );
}

/** A date: the browser's own date control. */
export function DateField({ label, value, onChange, hint, error, min }: { label: string; value: string; onChange: (v: string) => void; hint?: string; error?: string; min?: string }): ReactNode {
  const id = useId();
  return (
    <div className="bk-field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="date"
        value={value}
        min={min}
        className="mono"
        aria-invalid={error !== undefined && error !== "" ? true : undefined}
        aria-describedby={describedBy(id, hint, error)}
        onChange={(e) => onChange(e.target.value)}
      />
      <FieldFoot id={id} hint={hint} error={error} />
    </div>
  );
}

/** A time of day, hours and minutes: the browser's own time control. */
/** A time of day as the comp writes it, 24-hour "09:00", whatever clock the browser's own control would show. */
export function TimeField({ label, value, onChange, error, hint }: { label: string; value: string; onChange: (v: string) => void; error?: string; hint?: string }): ReactNode {
  const id = useId();
  return (
    <div className="bk-field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        maxLength={5}
        placeholder="09:00"
        dir="ltr"
        value={value}
        className="mono"
        aria-invalid={error !== undefined && error !== "" ? true : undefined}
        aria-describedby={describedBy(id, hint, error)}
        onChange={(e) => onChange(e.target.value)}
      />
      <FieldFoot id={id} hint={hint} error={error} />
    </div>
  );
}

export interface Stat {
  label: string;
  value: string;
  sub?: string;
}

/** A row of figures, each a name and its value: a description list, so a reader hears them paired. */
export function Stats({ label, stats }: { label: string; stats: Stat[] }): ReactNode {
  return (
    <section className="bk-stats bk-full" aria-label={label}>
      <dl>
        {stats.map((s) => (
          <div key={s.label} className="bk-stat">
            <dt>{s.label}</dt>
            <dd>
              <span className="bk-stat-v">{s.value}</span>
              {s.sub !== undefined && s.sub !== "" && <span className="bk-stat-s">{s.sub}</span>}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/**
 * Two counts per period as paired bars, with the figures as a table under it
 * for a screen reader (the drawing is hidden from it). Scrolls sideways on a
 * narrow screen rather than squeezing the labels.
 */
export function Bars({ title, series, points, span = "full" }: { title: string; series: [{ label: string; tone: "accent" | "pos" }, { label: string; tone: "accent" | "pos" }]; points: { key: string; label: string; a: number; b: number }[]; span?: Span }): ReactNode {
  const id = useId();
  const top = Math.max(1, ...points.flatMap((p) => [p.a, p.b]));
  return (
    <section className={`bk-bars bk-${span}`} aria-labelledby={id}>
      <div className="bk-bars-head">
        <h2 id={id} dir="auto">
          {title}
        </h2>
        <span className="bk-legend" aria-hidden>
          {series.map((s) => (
            <span key={s.label}>
              <i className={`bk-sw ${s.tone}`} />
              {s.label}
            </span>
          ))}
        </span>
      </div>
      <div className="bk-bars-scroll" aria-hidden>
        <div className="bk-bars-plot" style={{ minWidth: `${String(points.length * 56)}px` }}>
          {points.map((p) => (
            <div key={p.key} className="bk-bar-col">
              <div className="bk-bar-pair">
                <span className="bk-bar accent" style={{ blockSize: `${String((p.a / top) * 100)}%` }}>
                  <em>{p.a}</em>
                </span>
                <span className="bk-bar pos" style={{ blockSize: `${String((p.b / top) * 100)}%` }}>
                  <em>{p.b}</em>
                </span>
              </div>
              <span className="bk-bar-l">{p.label}</span>
            </div>
          ))}
        </div>
      </div>
      <table className="sr">
        <caption>{title}</caption>
        <thead>
          <tr>
            <th scope="col" />
            <th scope="col">{series[0].label}</th>
            <th scope="col">{series[1].label}</th>
          </tr>
        </thead>
        <tbody>
          {points.map((p) => (
            <tr key={p.key}>
              <th scope="row">{p.label}</th>
              <td>{p.a}</td>
              <td>{p.b}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
