/**
 * THE CUSTOMERS: the list, most recent real contact first; a
 * customer's profile, addresses, requests and chats; and, for a holder of
 * Adminium's privacy right, their export and their erase.
 *
 * Where several people share the customer's address, both ask first whom they
 * are about. An erase shows everything it changes before it is confirmed with
 * the name typed again, and afterwards no title names them. Counts are
 * the server's; the words, and their plural forms, are chosen here.
 */
import { AtSign, CircleAlert, CircleCheck, Download, Eraser, FileArchive, Inbox, LoaderCircle, MessagesSquare, Paperclip, Replace, Star, User, Users, X, Check, ArrowLeft, ArrowRight } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";

import { confirmWord, mustChoose, tickedAtFirst } from "./address-people.ts";
import { Blocks, Callout, Card, Fact, Failed, Form, List, Mono, Pill, Reading, Row, Table, TextField, Tile, Two, type Action } from "./blocks.tsx";
import { intlTag, useDeskI18n, type DeskI18n } from "./i18n.tsx";
import { LostReply } from "./port.ts";
import { ERASED_WORDS, type AddressPeople, type AddressPerson, type CustomerChat, type CustomerView, type EraseItem, type ErasePreview, type ExportFacts, type ExportNote, type ExportState, type Ticked } from "./records-port.ts";
import { getRecords, readMay, setHeading, useRecords } from "./records-store.ts";
import { go, showToast, useDesk } from "./store.ts";
import { readOf, useRead, type Read } from "./use-read.ts";
import { STATE_TONE } from "./words.ts";

const PAGE = 50;
const POLL_MS = 3000;

const initialsOf = (name: string): string =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");

/** A language tag in the reader's words ("German"), the tag itself when the browser can't name it. */
export function languageName(tag: string | null, locale: string): string | null {
  if (tag === null) return null;
  try {
    return new Intl.DisplayNames([locale], { type: "language" }).of(tag) ?? tag;
  } catch {
    return tag;
  }
}

/** A day with its year ("8 Feb 2024"): how long someone has been a customer reads wrong without it. */
function longDay(iso: string | null, locale: Parameters<typeof intlTag>[0]): string {
  if (iso === null) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : new Intl.DateTimeFormat(intlTag(locale), { day: "numeric", month: "short", year: "numeric" }).format(d);
}

const toCustomers = () => go({ screen: "section", section: "customers" });
const toCustomer = (id: string, ...rest: string[]) => go({ screen: "section", section: "customers", path: [id, ...rest] });

export function CustomersSection({ path }: { path: string[] }): ReactNode {
  const [id, part] = path;
  if (id === undefined) return <CustomerList />;
  if (part === "export") return <Afresh key={id} id={id} of={ExportScreen} />;
  if (part === "erase") return <Afresh key={id} id={id} of={EraseScreen} />;
  return <CustomerProfile id={id} />;
}

function NotThere({ read, again }: { read: Read<unknown>; again: () => void }): ReactNode {
  const { t } = useDeskI18n();
  if (read.state === "loading") return <Reading />;
  if (read.state === "missing")
    return (
      <div className="q-empty">
        <h2>{t("custMissing")}</h2>
        <button type="button" onClick={toCustomers}>
          {t("custBack")}
        </button>
      </div>
    );
  if (read.state === "conflict") return <Shared again={again} />;
  return <Failed refused={read.state === "refused"} onRetry={again} />;
}

/** Adminium's own page for a person's data, on the same address as the desk. */
const PRIVACY_PAGE = "/studio/privacy?tab=person";

/** Adminium did nothing, as it no longer knows who is meant: several people share the address. */
function Shared({ again }: { again: () => void }): ReactNode {
  const { t } = useDeskI18n();
  return (
    <Blocks>
      <Callout tone="warn" icon={Users} title={t("shTitle")} text={t("shChoose")} live actions={[{ label: t("shLook"), primary: true, onClick: again }, { label: t("shPage"), href: PRIVACY_PAGE, external: true }]} />
    </Blocks>
  );
}

/** Everybody at the address, to choose from: any number of them, or (`one`) a single one. */
function PeopleList({ found, picked, onPick, one = false, hint, disabled = false }: { found: AddressPeople; picked: readonly string[]; onPick: (ids: string[]) => void; one?: boolean; hint: string; disabled?: boolean }): ReactNode {
  const { t } = useDeskI18n();
  const group = useId();
  const nameOf = (p: AddressPerson): string => p.name ?? t("shNoName");
  return (
    <List title={t("shTitle")} hint={hint}>
      {found.people.map((p) => (
        <li key={p.id} className="bk-row">
          <label className="bk-check bk-person">
            <input
              type={one ? "radio" : "checkbox"}
              name={one ? group : undefined}
              checked={picked.includes(p.id)}
              disabled={disabled}
              onChange={(e) => onPick(one ? [p.id] : e.target.checked ? [...picked, p.id] : picked.filter((id) => id !== p.id))}
            />
            <span className="bk-row-body">
              <span className="bk-row-line">
                <strong>
                  <bdi>{nameOf(p)}</bdi>
                </strong>
                {p.customer && <Pill tone="info">{t("shCustomer")}</Pill>}
                {p.by === "letters" && <Pill tone="neutral">{t("shLetters")}</Pill>}
                {p.by === "child" && <Pill tone="neutral">{t("shChild")}</Pill>}
                {p.maybe && <Pill tone="warn">{t("shMaybe")}</Pill>}
              </span>
              {p.places.length > 0 && (
                <span className="bk-row-sub">
                  <bdi>{p.places.map((at) => `${at.label} — ${at.app}`).join(", ")}</bdi>
                </span>
              )}
            </span>
          </label>
        </li>
      ))}
      {found.more > 0 && <Row icon={Users} title={t("shMore")} actions={[{ label: t("shPage"), href: PRIVACY_PAGE, external: true }]} />}
    </List>
  );
}

// ── the list ────────────────────────────────────────────────────────────

function CustomerList(): ReactNode {
  const i18n = useDeskI18n();
  const { t } = i18n;
  const [typed, setTyped] = useState("");
  const [q, setQ] = useState("");
  const [offset, setOffset] = useState(0);
  useEffect(() => {
    const timer = setTimeout(() => {
      setQ(typed.trim());
      setOffset(0);
    }, 220);
    return () => clearTimeout(timer);
  }, [typed]);
  const { read, again } = useRead(() => getRecords().customers(q, offset), [q, offset]);
  const total = read.state === "ready" ? read.data.total : null;
  useEffect(() => {
    setHeading(t("custTitle"), total === null ? "" : t("custSub", {}, total));
  }, [t, total]);

  return (
    <Blocks>
      <Form span="full">
        <TextField type="search" label={t("custSearch")} hint={t("custSearchHint")} value={typed} onChange={setTyped} />
      </Form>
      {read.state !== "ready" ? (
        <div className="bk-full">
          <NotThere read={read} again={again} />
        </div>
      ) : read.data.lines.length === 0 ? (
        <Callout
          tone="neutral"
          icon={User}
          title={q === "" ? t("custNone") : t("custNoMatch", { q })}
          text={q === "" ? "" : t("custNoMatchText")}
          actions={q === "" ? [] : [{ label: t("clearSearch"), onClick: () => setTyped("") }]}
        />
      ) : (
        <Table
          label={t("custTitle")}
          columns={[{ label: t("cName") }, { label: t("cEmail") }, { label: t("cLast"), width: "180px" }, { label: t("cOpen"), width: "90px", end: true }]}
          rows={read.data.lines.map((c) => ({
            key: c.id,
            onOpen: () => toCustomer(c.id),
            cells: [<Tile key="n" initials={initialsOf(c.name)} text={c.name} />, <Two key="a" text={c.address ?? ""} />, <Mono key="l">{c.lastContactAt === null ? t("never") : i18n.stamp(c.lastContactAt)}</Mono>, <Mono key="o">{i18n.number(c.open)}</Mono>],
          }))}
          foot={
            <>
              <span>{t("showingRange", { from: i18n.number(offset + 1), to: i18n.number(offset + read.data.lines.length), of: i18n.number(read.data.total) })}</span>
              {read.data.total > PAGE && (
                <span className="bk-actions">
                  <button type="button" className="bk-btn s" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE))}>
                    <ArrowLeft size={15} aria-hidden className="flip" />
                    <span>{t("pagePrev")}</span>
                  </button>
                  <button type="button" className="bk-btn s" disabled={offset + PAGE >= read.data.total} onClick={() => setOffset(offset + PAGE)}>
                    <span>{t("pageNext")}</span>
                    <ArrowRight size={15} aria-hidden className="flip" />
                  </button>
                </span>
              )}
            </>
          }
        />
      )}
    </Blocks>
  );
}

// ── a customer ─────────────────────────────────────────────────────

const chatLine = (chat: CustomerChat, t: DeskI18n["t"]): string =>
  chat.outcome === "added" ? (chat.chat === null ? t("chatAddedToNoId", { code: chat.code }) : t("chatAddedTo", { id: chat.chat, code: chat.code })) : chat.chat === null ? t("chatBecameNoId", { code: chat.code }) : t("chatBecame", { id: chat.chat, code: chat.code });

function RequestsTable({ view }: { view: CustomerView }): ReactNode {
  const i18n = useDeskI18n();
  const { t } = i18n;
  return (
    <Table
      title={t("cRequests")}
      label={t("cRequests")}
      columns={[{ label: t("cCode"), width: "110px" }, { label: t("cSubject") }, { label: t("d_state"), width: "170px" }, { label: t("cUpdated"), width: "180px" }]}
      rows={view.requests.map((r) => ({
        key: r.id,
        onOpen: () => go({ screen: "ticket", code: r.code, id: r.id }),
        openName: t("openRequest", { code: r.code }),
        cells: [<Mono key="c">{r.code}</Mono>, <Two key="s" text={r.subject} />, <Pill key="p" tone={STATE_TONE[r.state]}>{t(`st_${r.state}`)}</Pill>, <Mono key="u">{i18n.stamp(r.updatedAt)}</Mono>],
      }))}
      foot={view.hidden > 0 ? t("custHidden", {}, view.hidden) : view.requests.length === 0 ? t("noRequests") : undefined}
    />
  );
}

function CustomerProfile({ id }: { id: string }): ReactNode {
  const i18n = useDeskI18n();
  const { t } = i18n;
  const { read, again } = useRead(() => getRecords().customer(id), [id]);
  const may = useRecords((s) => s.may);
  useEffect(() => {
    void readMay();
  }, []);
  const view = read.state === "ready" ? read.data : null;
  useEffect(() => {
    if (view === null) setHeading(t("navCustomers"));
    else if (view.erasedAt !== null) setHeading(t("erasedCustomer"), t("erasedSub", { when: i18n.stamp(view.erasedAt) }));
    else setHeading(view.name, t("custSince", { d: longDay(view.since, i18n.locale), n: t("nRequests", {}, view.requests.length + view.hidden) }));
  }, [view, t, i18n]);
  if (view === null) return <NotThere read={read} again={again} />;

  if (view.erasedAt !== null)
    return (
      <Blocks>
        <Callout tone="neutral" icon={Eraser} title={t("erasedTitle")} text={t("erasedText", { when: i18n.stamp(view.erasedAt) })} />
        <RequestsTable view={view} />
      </Blocks>
    );

  const privacy: Action[] =
    may?.privacy === true
      ? [
          { label: t("exportBtn"), icon: Download, onClick: () => toCustomer(id, "export") },
          { label: t("eraseBtn"), icon: Eraser, danger: true, onClick: () => toCustomer(id, "erase") },
        ]
      : [];
  return (
    <Blocks>
      <Card title={t("cProfile")} actions={privacy}>
        <Fact k={t("cLang")}>{languageName(view.language, i18n.locale) ?? t("none")}</Fact>
        <Fact k={t("cPhone")} mono={view.phone !== null}>
          {view.phone ?? t("none")}
        </Fact>
        {view.noSurveys !== false && (
          <Fact k={t("cSurveys")}>
            <Pill tone="neutral">{view.noSurveys === true ? t("noSurveys") : t("surveysUnknown")}</Pill>
          </Fact>
        )}
      </Card>
      <Card title={t("cAddresses")} sub={t("cAddrHint")}>
        {view.addresses.length === 0 && <span className="bk-hint">{t("noAddresses")}</span>}
        {view.addresses.map((e) => (
          <Fact key={e.address} k={e.address} kMono>
            <span className="bk-pills">
              {e.main && <Pill tone="info">{t("signsIn")}</Pill>}
              <Pill tone={e.confirmed ? "pos" : "warn"}>{e.confirmed ? t("confirmed") : t("notConfirmed")}</Pill>
            </span>
          </Fact>
        ))}
      </Card>
      <RequestsTable view={view} />
      <List title={t("cChats")}>
        {view.chats.length === 0 ? <Row icon={MessagesSquare} title={t("noChats")} /> : view.chats.map((chat) => <Row key={`${chat.code}:${chat.at}`} icon={MessagesSquare} title={chatLine(chat, t)} meta={i18n.stamp(chat.at)} />)}
      </List>
    </Blocks>
  );
}

interface PrivacyScreen {
  id: string;
  /** Starts the page over: every read again, and nothing ticked or typed. */
  onLookAgain: () => void;
}

/** A page about a person's data, started over once who shares their address has changed under it. */
function Afresh({ id, of: Screen }: { id: string; of: (props: PrivacyScreen) => ReactNode }): ReactNode {
  const [round, setRound] = useState(0);
  return <Screen key={round} id={id} onLookAgain={() => setRound((n) => n + 1)} />;
}

// ── export ──────────────────────────────────────────────────────────────

function useCustomerAndMay(id: string): { view: Read<CustomerView>; again: () => void; mayPrivacy: boolean | null } {
  const { read, again } = useRead(() => getRecords().customer(id), [id]);
  const may = useRecords((s) => s.may);
  useEffect(() => {
    void readMay();
  }, []);
  return { view: read, again, mayPrivacy: may === null ? null : may.privacy };
}

function ExportScreen({ id, onLookAgain }: PrivacyScreen): ReactNode {
  const i18n = useDeskI18n();
  const { t } = i18n;
  const { view, again, mayPrivacy } = useCustomerAndMay(id);
  const people = useRead<AddressPeople | null>(() => getRecords().addressPeople(id), [id]);
  const [picked, setPicked] = useState<string | null>(null);
  const [changed, setChanged] = useState(false);
  const facts = useRead<ExportFacts>(() => getRecords().exportFacts(id), [id]);
  const notes = useRead<ExportNote[]>(() => getRecords().exportNotes(id), [id]);
  const [withhold, setWithhold] = useState<string[]>([]);
  const [job, setJob] = useState<ExportState | null>(null);
  const [asking, setAsking] = useState(false);
  const [lost, setLost] = useState(false);
  const c = view.state === "ready" ? view.data : null;
  const f = facts.read.state === "ready" ? facts.read.data : null;

  useEffect(() => {
    if (c === null) setHeading(t("navCustomers"));
    else setHeading(t("exportTitle", { name: c.name }), f?.asked == null ? t("exportSubNone") : t("exportSub", { code: f.asked.code, when: i18n.stamp(f.asked.receivedAt) }));
  }, [c, f, t, i18n]);

  // While the server writes the file, ask again now and then.
  useEffect(() => {
    if (job === null || (job.status !== "queued" && job.status !== "running")) return;
    const timer = setTimeout(() => {
      getRecords()
        .exportState(job.id)
        .then(setJob, () => setLost(true));
    }, POLL_MS);
    return () => clearTimeout(timer);
  }, [job]);

  if (mayPrivacy === false) return <Failed refused onRetry={again} />;
  if (c === null || mayPrivacy === null) return <NotThere read={view} again={again} />;
  if (c.erasedAt !== null)
    return (
      <Blocks>
        <Callout tone="neutral" icon={Eraser} title={t("erasedTitle")} text={t("erasedText", { when: i18n.stamp(c.erasedAt) })} actions={[{ label: t("custBack"), onClick: toCustomers }]} />
      </Blocks>
    );
  if (people.read.state !== "ready") return <NotThere read={people.read} again={people.again} />;
  if (changed) return <Shared again={onLookAgain} />;
  const found = people.read.data;
  const chooses = mustChoose(found);
  const person = chooses ? (picked ?? tickedAtFirst(found)[0] ?? null) : null;
  // Of somebody else at the address, the desk's own counts and notes say nothing.
  const theirs = !chooses || found.people.some((p) => p.id === person && p.customer);
  const main = c.addresses.find((e) => e.main) ?? null;

  const prepare = (): void => {
    setAsking(true);
    setLost(false);
    getRecords()
      .prepareExport(id, theirs ? withhold : [], person ?? undefined)
      .then(
        (state) => setJob(state),
        (error: unknown) => {
          if (error instanceof LostReply) setLost(true);
          else if (readOf(error).state === "conflict") setChanged(true);
          else showToast(t("exFailed"));
        },
      )
      .finally(() => setAsking(false));
  };
  const url = job?.status === "ready" ? getRecords().exportUrl(job.id) : null;

  return (
    <Blocks>
      {chooses && (
        <PeopleList
          one
          found={found}
          picked={person === null ? [] : [person]}
          hint={t("shExport")}
          disabled={asking}
          onPick={([next]) => {
            setPicked(next ?? null);
            setJob(null);
            setLost(false);
          }}
        />
      )}
      <List title={t("exIncluded")} span="half">
        <Row icon={User} title={t("exProfile")} />
        {!theirs ? null : f === null ? (
          <Row icon={LoaderCircle} title={t("loading")} />
        ) : (
          <>
            <Row icon={AtSign} title={t("exAddresses", {}, f.addresses)} />
            <Row icon={Inbox} title={t("exRequests", {}, f.requests)} sub={t("exMessages", {}, f.messages)} />
            <Row icon={Paperclip} title={t("exFiles", {}, f.files)} />
            <Row icon={Star} title={t("exRatings", {}, f.ratings)} />
          </>
        )}
      </List>
      <Card title={t("exWho")}>
        <Fact k={t("exAsked")}>{c.name}</Fact>
        <Fact k={t("cEmail")} mono>
          {main?.address ?? t("none")}
        </Fact>
        {main !== null && (
          <Fact k={t("exAddressState")}>
            <Pill tone={main.confirmed ? "pos" : "warn"}>{main.confirmed ? t("confirmed") : t("notConfirmed")}</Pill>
          </Fact>
        )}
        {f?.asked != null && (
          <>
            <Fact k={t("exTicket")} mono>
              {f.asked.code}
            </Fact>
            <Fact k={t("exReceived")} mono>
              {i18n.stamp(f.asked.receivedAt)}
            </Fact>
            <Fact k={t("exDue")} mono>
              {i18n.day(f.asked.dueAt)}
            </Fact>
          </>
        )}
        {main !== null && !main.confirmed && <span className="bk-hint">{t("exUnconfirmed")}</span>}
      </Card>
      {theirs && notes.read.state === "ready" && notes.read.data.length > 0 && (
        <List title={t("exNotes", {}, notes.read.data.length)} hint={t("exNotesHint")}>
          {notes.read.data.map((n) => (
            <NoteRow key={n.id} note={n} out={withhold.includes(n.id)} disabled={job !== null} onToggle={(out) => setWithhold((w) => (out ? [...w, n.id] : w.filter((one) => one !== n.id)))} />
          ))}
        </List>
      )}
      {job === null ? (
        <Callout
          tone={lost ? "danger" : "neutral"}
          icon={lost ? CircleAlert : FileArchive}
          title={lost ? t("exLost") : t("exReady")}
          text={lost ? t("exLostText") : theirs && withhold.length > 0 ? t("exWithheld", {}, withhold.length) : t("exReadyText")}
          live={lost}
          actions={[{ label: asking ? t("exPreparing") : t("exPrepare"), primary: true, disabled: asking || (chooses && person === null), onClick: prepare }]}
        />
      ) : job.status === "ready" ? (
        <Callout
          tone="pos"
          icon={CircleCheck}
          title={t("exPrepared")}
          text={job.expiresAt === null ? t("exPreparedText", { when: i18n.stamp(job.requestedAt) }) : t("exPreparedUntil", { when: i18n.stamp(job.requestedAt), until: i18n.day(job.expiresAt) })}
          live
          actions={[
            url === null ? { label: t("download"), icon: Download, primary: true, onClick: () => showToast(t("exSampleNoFile")) } : { label: t("download"), icon: Download, primary: true, href: url },
            ...(f?.asked != null ? [{ label: t("exAttach", { code: f.asked.code }), onClick: () => go({ screen: "ticket", code: f.asked!.code, id: "" }) }] : []),
          ]}
        />
      ) : job.status === "failed" || job.status === "expired" ? (
        <Callout tone="danger" icon={CircleAlert} title={job.status === "failed" ? t("exFailed") : t("exExpired")} live actions={[{ label: t("exPrepare"), primary: true, onClick: () => setJob(null) }]} />
      ) : (
        <Callout tone="info" icon={LoaderCircle} title={t("exPreparing")} text={t("exPreparingText")} live />
      )}
    </Blocks>
  );
}

function NoteRow({ note, out, disabled, onToggle }: { note: ExportNote; out: boolean; disabled: boolean; onToggle: (out: boolean) => void }): ReactNode {
  const i18n = useDeskI18n();
  const { t } = i18n;
  return (
    <li className="bk-row">
      <div className="bk-row-body">
        <div className="bk-row-line">
          <strong dir="auto">{note.author ?? t("someone")}</strong>
          <span className="bk-row-meta">
            {note.code} · {i18n.stamp(note.createdAt)}
          </span>
        </div>
        <span className="bk-row-sub" dir="auto">
          {note.text}
        </span>
        <label className="bk-check">
          <input type="checkbox" checked={out} disabled={disabled} onChange={(e) => onToggle(e.target.checked)} />
          <span>{t("exLeaveOut")}</span>
        </label>
      </div>
    </li>
  );
}

// ── erase ───────────────────────────────────────────────────────────────

const same = (a: string, b: string): boolean => a.trim().normalize("NFC") === b.trim().normalize("NFC");

function goesWord(item: EraseItem, t: DeskI18n["t"]): string {
  switch (item.key) {
    case "name":
      return t("erName");
    case "addresses":
      return t("erAddr", {}, item.count);
    case "files":
      return t("erFiles", {}, item.count);
    case "cc":
      return t("erCc", {}, item.count);
    case "held":
      return t("erHeld", {}, item.count);
    case "ratingComments":
      return t("erRatingComments", {}, item.count);
    case "noteFiles":
      return t("erNoteFiles", {}, item.count);
    case "subjects":
      return t("erSubjects", {}, item.count);
    case "customerMessages":
      return t("erMsgs", {}, item.count);
    case "chatLines":
      return t("erChatLines", {}, item.count);
    default:
      return t("erOther", {}, item.count);
  }
}

function EraseScreen({ id, onLookAgain }: PrivacyScreen): ReactNode {
  const i18n = useDeskI18n();
  const { t } = i18n;
  const { view, again, mayPrivacy } = useCustomerAndMay(id);
  const people = useRead<AddressPeople | null>(() => getRecords().addressPeople(id), [id]);
  const [ticked, setTicked] = useState<string[] | null>(null);
  const [erasing, setErasing] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const c = view.state === "ready" ? view.data : null;

  const found = people.read.state === "ready" ? people.read.data : null;
  const chooses = mustChoose(found);
  const chosen = ticked ?? tickedAtFirst(found);
  // Somebody else at the address was erased: the customer is still there.
  const theirs = !chooses || found.people.some((p) => p.customer && chosen.includes(p.id));

  useEffect(() => {
    if (done !== null) setHeading(t(theirs ? "erasedCustomer" : "navCustomers"), t("erDoneText", { when: i18n.stamp(done) }));
    else if (c === null) setHeading(t("navCustomers"));
    else setHeading(t("eraseTitle", { name: c.name }), t("eraseSub"));
  }, [c, done, theirs, t, i18n]);

  if (mayPrivacy === false) return <Failed refused onRetry={again} />;
  if (done !== null)
    return (
      <Blocks>
        <Callout tone="pos" icon={CircleCheck} title={t("erDone")} text={t("erDoneText", { when: i18n.stamp(done) })} live actions={[{ label: t("custTitle"), primary: true, onClick: toCustomers }]} />
      </Blocks>
    );
  if (c === null || mayPrivacy === null) return <NotThere read={view} again={again} />;
  if (c.erasedAt !== null)
    return (
      <Blocks>
        <Callout tone="neutral" icon={Eraser} title={t("erasedTitle")} text={t("erasedText", { when: i18n.stamp(c.erasedAt) })} actions={[{ label: t("custBack"), onClick: toCustomers }]} />
      </Blocks>
    );
  if (people.read.state !== "ready") return <NotThere read={people.read} again={people.again} />;
  // Each choice is looked at anew: what was read, and typed, was about the last one.
  const about = chooses ? { people: chosen, confirm: confirmWord(found, chosen, c.addresses.find((e) => e.main)?.address ?? c.name) } : null;

  return (
    <Blocks>
      {chooses && <PeopleList found={found} picked={chosen} hint={t("shErase")} disabled={erasing} onPick={setTicked} />}
      {about?.people.length !== 0 && <EraseOf key={chosen.join()} id={id} name={about?.confirm ?? c.name} about={about} erasing={erasing} setErasing={setErasing} onDone={setDone} onShared={onLookAgain} />}
    </Blocks>
  );
}

/** What an erase changes, and its confirmation. `about`: the ticked ones, where several people share the address. */
function EraseOf({ id, name, about, erasing, setErasing, onDone, onShared }: { id: string; name: string; about: Ticked | null; erasing: boolean; setErasing: (on: boolean) => void; onDone: (at: string) => void; onShared: () => void }): ReactNode {
  const { t } = useDeskI18n();
  const preview = useRead<ErasePreview>(() => getRecords().erasePreview(id, about?.people), [id]);
  const [typed, setTyped] = useState("");
  const [failed, setFailed] = useState<"lost" | "refused" | "conflict" | null>(null);
  const field = useRef<HTMLInputElement>(null);

  if (failed === "conflict" || preview.read.state === "conflict") return <Shared again={onShared} />;
  if (preview.read.state !== "ready") return <NotThere read={preview.read} again={preview.again} />;
  const p = preview.read.data;
  const matches = same(typed, name);

  const erase = (): void => {
    if (!matches) {
      field.current?.focus();
      return;
    }
    setErasing(true);
    setFailed(null);
    getRecords()
      .erase(id, about ?? undefined)
      .then(
        (r) => {
          onDone(r.at);
          useDesk.setState({ said: t("erDone") });
        },
        (error: unknown) => {
          const { state } = readOf(error);
          setFailed(state === "refused" || state === "conflict" ? state : "lost");
        },
      )
      .finally(() => setErasing(false));
  };

  return (
    <>
      {p.openTickets.length > 0 && <Callout tone="warn" icon={CircleAlert} title={t("erOpenTitle", {}, p.openTickets.length)} text={t("erOpenText", { codes: p.openTickets.join(", ") }, p.openTickets.length)} />}
      <List title={t("erRemoved")} span="half">
        {p.goes.map((item) => (
          <Row key={item.key} icon={X} title={goesWord(item, t)} />
        ))}
      </List>
      <List title={t("erReplaced")} span="half">
        {p.replaced.length === 0 ? <Row icon={Replace} title={t("erNothingReplaced")} /> : p.replaced.map((item, i) => <Row key={item.key} icon={Replace} title={goesWord(item, t)} pre={i === 0 ? ERASED_WORDS : undefined} />)}
      </List>
      <List title={t("erStays")}>
        <Row icon={Check} title={t("erStay1", {}, p.tickets)} sub={t("erStay1Why")} />
        <Row icon={Check} title={t("erStay2", {}, p.agentReplies)} sub={t("erStay2Why")} />
        <Row icon={Check} title={t("erStay3", {}, p.notesToCheck)} sub={t("erStay3Why")} />
      </List>
      {p.mailboxCopies.map((m) => (
        <Callout key={m.mailbox} tone="neutral" icon={Inbox} title={t("erMailbox", { mailbox: m.mailbox }, m.count)} text={t("erMailboxText")} />
      ))}
      {failed !== null && <Callout tone="danger" icon={CircleAlert} title={failed === "refused" ? t("erRefused") : t("erLost")} text={failed === "refused" ? "" : t("erLostText")} live />}
      <Form
        title={t("erConfirm")}
        onSubmit={erase}
        actions={[
          { label: t("cancel"), onClick: () => toCustomer(id) },
          { label: erasing ? t("erErasing") : about === null ? t("erDo") : t("shEraseDo"), danger: true, primary: true, disabled: !matches || erasing, onClick: erase },
        ]}
      >
        <TextField inputRef={field} label={t("erType", { name })} hint={t("erTypeHint")} value={typed} onChange={setTyped} />
      </Form>
    </>
  );
}
