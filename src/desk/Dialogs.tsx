/**
 * The desk's dialogs and its toast. A dialog takes the focus when it opens,
 * keeps Tab inside, closes on Esc, and gives the focus back to what opened
 * it. The bulk ones list only what the change can do: Assign offers the
 * people in every selected ticket's team, Set state the four states
 * a person sets by hand.
 */
import { CircleDot, Tag, UserMinus, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { useDeskI18n, type DeskKey } from "./i18n.tsx";
import { useNavGroups } from "./nav.tsx";
import { HAND_STATES, type BulkAction } from "./port.ts";
import { closeDialog, go, openDialog, runBulk, saveView, setKeysOn, showToast, useDesk, type Dialog } from "./store.ts";
import { refusedWhy } from "./words.ts";

export function Frame({ title, children, label, onClose = closeDialog, wide = false }: { title: string; children: ReactNode; label?: string; onClose?: () => void; wide?: boolean }): ReactNode {
  const box = useRef<HTMLDivElement>(null);
  const opener = useRef<Element | null>(null);
  useEffect(() => {
    opener.current = document.activeElement;
    const first = box.current?.querySelector<HTMLElement>("[data-autofocus], input, button");
    first?.focus();
    return () => {
      if (opener.current instanceof HTMLElement && opener.current.isConnected) opener.current.focus();
    };
  }, []);
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      onClose();
      return;
    }
    if (e.key !== "Tab" || box.current === null) return;
    const all = [...box.current.querySelectorAll<HTMLElement>("button, input, select, [tabindex='0']")].filter((el) => !el.hasAttribute("disabled"));
    if (all.length === 0) return;
    const [first, last] = [all[0]!, all[all.length - 1]!];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };
  return (
    <div className="scrim dk-layer" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={box} className={wide ? "dialog wide" : "dialog"} role="dialog" aria-modal="true" aria-label={label ?? title} onKeyDown={onKey}>
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  );
}

export function Dialogs(): ReactNode {
  const dialog = useDesk((s) => s.dialog);
  if (dialog === null) return null;
  switch (dialog.kind) {
    case "assign":
      return <AssignDialog />;
    case "state":
      return <StateDialog />;
    case "tag":
      return <TagDialog />;
    case "saveView":
      return <SaveViewDialog />;
    case "shortcuts":
      return <ShortcutsDialog />;
    case "more":
      return <MoreDialog />;
    case "bulkResult":
      return <BulkResultDialog dialog={dialog} />;
  }
}

/** Run a bulk change and say how it went: a toast for what was done, a list for what was not. */
/** A bulk change, said in a toast; `undo`, when given, puts an Undo beside it for the tickets it changed. */
export async function bulk(action: BulkAction, said: (done: number) => string, t: ReturnType<typeof useDeskI18n>["t"], undo?: (ids: string[]) => void): Promise<void> {
  const result = await runBulk(action);
  if (result.lost) {
    showToast(t("bulkLost"));
    return;
  }
  if (result.done > 0) showToast(said(result.done), undo === undefined ? undefined : { label: t("undo"), on: () => undo(result.doneIds) });
  if (result.refused.length > 0) openDialog({ kind: "bulkResult", done: result.done, refused: result.refused });
}

function AssignDialog(): ReactNode {
  const { t } = useDeskI18n();
  const s = useDesk();
  const n = s.selected.length;
  const chosen = s.lines.filter((l) => s.selected.includes(l.id));
  const teams = [...new Set(chosen.map((l) => l.teamId).filter((x): x is string => x !== null))];
  const canAssign = s.me?.rights.assign === true;
  // Only the people in every selected ticket's team; an agent without the assign right takes them.
  const people = (s.setup?.agents ?? []).filter((a) => a.active && teams.every((team) => a.teams.includes(team)) && (canAssign || a.id === s.me?.agentId));
  const title = `${t(canAssign ? "assignTitle" : "bTake")} · ${t("nSelected", {}, n)}`;
  return (
    <Frame title={title}>
      {canAssign && <p className="dialog-lead">{people.length === 0 ? t("assignNoOne") : t("assignOnlyTeam")}</p>}
      <ul className="dialog-items">
        {people.map((a) => (
          <li key={a.id}>
            <button
              type="button"
              className="dialog-item"
              onClick={() => void bulk({ kind: "assign", assignee: a.id }, (done) => (a.id === s.me?.agentId && !canAssign ? t("toastTaken", {}, done) : t("toastAssigned", { who: a.name }, done)), t)}
            >
              <span className="who" data-tint={a.tint} aria-hidden>
                {a.initials}
              </span>
              <span className="dialog-item-text">{a.name}</span>
            </button>
          </li>
        ))}
        {canAssign && (
          <li>
            <button type="button" className="dialog-item" onClick={() => void bulk({ kind: "assign", assignee: null }, (done) => t("toastUnassigned", {}, done), t)}>
              <UserMinus size={16} aria-hidden />
              <span className="dialog-item-text">{t("nobodyUnassign")}</span>
            </button>
          </li>
        )}
      </ul>
      <div className="dialog-actions">
        <button type="button" className="btn" onClick={closeDialog}>
          {t("cancel")}
        </button>
      </div>
    </Frame>
  );
}

function StateDialog(): ReactNode {
  const { t } = useDeskI18n();
  const n = useDesk((s) => s.selected.length);
  return (
    <Frame title={`${t("stateTitle")} · ${t("nSelected", {}, n)}`}>
      <ul className="dialog-items">
        {HAND_STATES.map((st) => (
          <li key={st}>
            <button type="button" className="dialog-item" onClick={() => void bulk({ kind: "state", state: st }, (done) => t("toastStateSet", { st: t(`st_${st}` as DeskKey) }, done), t)}>
              <CircleDot size={16} aria-hidden />
              <span className="dialog-item-text">{t(`st_${st}` as DeskKey)}</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="dialog-actions">
        <button type="button" className="btn" onClick={closeDialog}>
          {t("cancel")}
        </button>
      </div>
    </Frame>
  );
}

function TagDialog(): ReactNode {
  const { t } = useDeskI18n();
  const n = useDesk((s) => s.selected.length);
  const tags = useDesk((s) => s.setup?.tags ?? []);
  return (
    <Frame title={`${t("tagTitle")} · ${t("nSelected", {}, n)}`}>
      <ul className="dialog-items">
        {tags.map((tag) => (
          <li key={tag.id}>
            <button type="button" className="dialog-item" onClick={() => void bulk({ kind: "tags", add: [tag.id] }, (done) => t("toastTagged", { tag: tag.name }, done), t)}>
              <Tag size={16} aria-hidden />
              <span className="dialog-item-text">{tag.name}</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="dialog-actions">
        <button type="button" className="btn" onClick={closeDialog}>
          {t("cancel")}
        </button>
      </div>
    </Frame>
  );
}

function SaveViewDialog(): ReactNode {
  const { t } = useDeskI18n();
  const filters = useDesk((s) => s.filters);
  const setup = useDesk((s) => s.setup);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const lead = Object.keys(filters).length === 0 ? t("noFiltersYet") : Object.entries(filters).map(([k, v]) => `${t(`f_${k}` as DeskKey)}: ${valueName(k, v ?? "", setup, t)}`).join(" · ");
  const submit = async () => {
    const trimmed = name.trim();
    if (trimmed === "") {
      setError(t("viewNameErr"));
      return;
    }
    setBusy(true);
    const view = await saveView(trimmed);
    setBusy(false);
    if (view === null) setError(t("viewFailed"));
    else showToast(t("viewSaved", { name: view.name }));
  };
  return (
    <Frame title={t("saveView")}>
      <p className="dialog-lead">{lead}</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <label className="dialog-field">
          {t("viewName")}
          <input
            data-autofocus
            value={name}
            maxLength={80}
            aria-invalid={error !== null}
            aria-describedby={error === null ? undefined : "vw-err"}
            onChange={(e) => {
              setName(e.target.value);
              setError(null);
            }}
          />
        </label>
        {error !== null && (
          <p id="vw-err" className="dialog-error" role="alert">
            {error}
          </p>
        )}
      </form>
      <div className="dialog-actions">
        <button type="button" className="btn" onClick={closeDialog}>
          {t("cancel")}
        </button>
        <button type="button" className="btn primary" disabled={busy} onClick={() => void submit()}>
          {t("save")}
        </button>
      </div>
    </Frame>
  );
}

function valueName(key: string, v: string, setup: ReturnType<typeof useDesk.getState>["setup"], t: ReturnType<typeof useDeskI18n>["t"]): string {
  const find = (list: { id: string; name: string }[] | undefined) => list?.find((x) => x.id === v)?.name ?? v;
  if (key === "state") return t(`st_${v}` as DeskKey);
  if (key === "priority") return t(`pr_${v}` as DeskKey);
  if (key === "assignee") return v === "none" ? t("fNobody") : find(setup?.agents);
  const lists: Record<string, { id: string; name: string }[] | undefined> = { inbox: setup?.inboxes, team: setup?.teams, topic: setup?.topics, tag: setup?.tags, product: setup?.products };
  return find(lists[key]);
}

function ShortcutsDialog(): ReactNode {
  const { t } = useDeskI18n();
  const keysOn = useDesk((s) => s.keysOn);
  const keys: [string, DeskKey][] = [
    ["/", "k_slash"],
    ["j", "k_j"],
    ["k", "k_k"],
    ["x", "k_x"],
    ["Enter", "k_enter"],
    ["?", "k_q"],
    ["Esc", "k_esc"],
  ];
  return (
    <Frame title={t("shortcuts")}>
      <label className="switch">
        <input type="checkbox" checked={keysOn} onChange={(e) => setKeysOn(e.target.checked)} />
        <span className="switch-text">
          <span>{t("keysOn")}</span>
          <span>{t("keysOnHint")}</span>
        </span>
      </label>
      <dl className="keys">
        {keys.map(([key, label]) => (
          <div key={key} className="keys-row">
            <dt>
              <kbd className="kbd">{key}</kbd>
            </dt>
            <dd>{t(label)}</dd>
          </div>
        ))}
      </dl>
      <div className="dialog-actions">
        <button type="button" className="btn primary" onClick={closeDialog}>
          {t("close")}
        </button>
      </div>
    </Frame>
  );
}

function BulkResultDialog({ dialog }: { dialog: Extract<Dialog, { kind: "bulkResult" }> }): ReactNode {
  const { t } = useDeskI18n();
  const lines = useDesk((s) => s.lines);
  const count = dialog.done + dialog.refused.length;
  return (
    <Frame title={t("bulkSomeTitle")}>
      <p className="dialog-lead">{t("bulkSomeLead", { done: dialog.done }, count)}</p>
      <ul className="refused">
        {dialog.refused.map((o) => (
          <li key={o.ticket}>
            <span className="mono">{lines.find((l) => l.id === o.ticket)?.code ?? o.ticket}</span>
            <span>{refusedWhy(o.code, o.outcome, t)}</span>
          </li>
        ))}
      </ul>
      <div className="dialog-actions">
        <button type="button" className="btn primary" onClick={closeDialog}>
          {t("close")}
        </button>
      </div>
    </Frame>
  );
}

/** The phone's More: every section the person reaches. */
function MoreDialog(): ReactNode {
  const { t } = useDeskI18n();
  const groups = useNavGroups();
  return (
    <Frame title={t("navMore")}>
      <ul className="dialog-items">
        {groups.flatMap((g) =>
          g.items.map((item) => (
            <li key={item.section}>
              <button type="button" className="dialog-item" onClick={() => go(item.section === "queue" ? { screen: "queue" } : { screen: "section", section: item.section })}>
                {item.icon}
                <span className="dialog-item-text">
                  {item.label}
                  <span className="sub">{g.label}</span>
                </span>
              </button>
            </li>
          )),
        )}
      </ul>
      <div className="dialog-actions">
        <button type="button" className="btn primary" onClick={closeDialog}>
          {t("close")}
        </button>
      </div>
    </Frame>
  );
}

export function Toast(): ReactNode {
  const toast = useDesk((s) => s.toast);
  const { t } = useDeskI18n();
  if (toast === null) return null;
  return (
    <div className="toast dk-layer" key={toast.id}>
      <span>{toast.text}</span>
      {toast.action !== undefined && (
        <button
          type="button"
          className="toast-act"
          onClick={() => {
            useDesk.setState({ toast: null });
            toast.action!.on();
          }}
        >
          {toast.action.label}
        </button>
      )}
      <button type="button" aria-label={t("close")} onClick={() => useDesk.setState({ toast: null })}>
        <X size={15} aria-hidden />
      </button>
    </div>
  );
}

