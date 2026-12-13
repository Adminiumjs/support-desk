/**
 * THE DESK'S SETUP AND ITS REPORTS, AS ONE SEAM: the inboxes, held mail and
 * routing rules; the targets, hours, closed days, service status, the people
 * on the desk and the desk's settings; the reports and the per-person
 * workload; and the help centre's look.
 *
 * Beside the queue's `DeskPort` and the records' `RecordsPort`, with the same
 * two ports: `staff` (a real Adminium through the operator's session) and
 * `sample` (Hearth's sample at its clock, nothing sent). Rows come as the
 * setup tables hold them; what the desk decides from them (where a rule sends
 * a ticket, how a clock was counted) is worked out here from the same pure
 * code the server runs (`desk-core`).
 *
 * Who may: the setup is the desk admin's (the desk's `settings` right, and the
 * table grants that go with it); held mail is whoever holds `release`; the
 * reports are the `reports` right's; the workload switch is `settings` only.
 */
import type { DeskState, Priority } from "./port.ts";

/** One inbox: where customer mail for the desk arrives. */
export interface InboxRow {
  id: string;
  name: string;
  address: string | null;
  teamId: string | null;
  priority: Priority;
  greeting: boolean;
  webForm: boolean;
  active: boolean;
}

/** Why a mail waits for a person, as the server holds it. */
export const HELD_REASONS = ["sender-check", "not-verified", "different-sender", "from-cc", "unconfirmed", "closed-unverified", "same-id-different-text", "too-large", "spam"] as const;
export type HeldReason = (typeof HELD_REASONS)[number];

/** One held mail, as the server lists it: its reply address is never sent, only that it came to this ticket's. */
export interface HeldLine {
  id: string;
  reason: HeldReason | string;
  ticketId: string | null;
  /** The ticket's code, when the reader reaches it. */
  ticketCode: string | null;
  subject: string | null;
  /** Who it came from. */
  address: string | null;
  body: string;
  /** What the sender's domain said of it: failed means the From address can't be trusted. */
  senderTrust: "pass" | "unknown" | "fail" | null;
  receivedAt: string | null;
  /** A ticket a person marked as spam rather than a mail held at the door: releasing it is "Not spam". */
  marked: boolean;
}

export interface HeldDecided {
  id: string;
  subject: string | null;
  address: string | null;
  state: "released" | "blocked" | "allowed";
  /** The person's account, as the row keeps it. */
  decidedBy: string | null;
  decidedAt: string | null;
}

export interface HeldPage {
  /** Every held mail, counted on the server; `lines` may be fewer. */
  count: number;
  lines: HeldLine[];
  /** The latest decided, newest first; empty when the reader may not read them. */
  decided: HeldDecided[];
}

export type ReleaseAs = "message" | "note" | "new";

export interface ReleaseInput {
  as: ReleaseAs;
  /** Said, in so many words, that a mail from another sender is the customer's own (a forged-sender hold). */
  confirm?: boolean;
  /** A spam hold only: the sender is always let through from now on. */
  always?: boolean;
}

/** One address always let through, and from which held mail. */
export interface AllowedLine {
  id: string;
  address: string | null;
  ticketId: string | null;
  decidedBy: string | null;
  decidedAt: string | null;
}

/** A condition's field as the rule editor offers it; any other column of the ticket works too. */
export const RULE_FIELDS = ["topic", "subject", "inbox", "sender", "domain", "priority", "source", "serial"] as const;
export const RULE_OPS = ["is", "is_not", "in", "not_in", "contains", "empty", "present"] as const;
export type RuleOp = (typeof RULE_OPS)[number];

export interface RuleCondition {
  field: string;
  op: RuleOp;
  value: string | string[] | null;
}

export interface RuleRow {
  id: string;
  name: string;
  position: number;
  active: boolean;
  when: RuleCondition[];
  team: string | null;
  assignee: string | null;
  spread: boolean;
  priority: Priority | null;
  tag: string | null;
}

export type RuleInput = Omit<RuleRow, "id" | "position"> & { position?: number };

/** The test of the rules on one ticket, opened again as if new. */
export interface RuleTest {
  code: string;
  team: string | null;
  assignee: string | null;
  spread: boolean;
  priority: string | null;
  tags: string[];
  /** The rules that matched, in order. */
  matched: string[];
  /** Rules the desk can't read, skipped. */
  skipped: string[];
}

export interface TargetRow {
  id: string;
  priority: Priority;
  first: number;
  next: number;
  resolution: number;
}

export type Weekday = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";

/** One set of hours, and the teams that work to it. */
export interface HoursSet {
  id: string;
  name: string;
  zone: string;
  teams: string[];
}

export interface HoursView {
  id: string;
  name: string;
  zone: string;
  /** Each weekday's open spans, `HH:MM`; none is a closed day. */
  week: Record<Weekday, { id: string; starts: string; ends: string }[]>;
}

export interface ClosedDay {
  id: string;
  /** `YYYY-MM-DD`. */
  day: string;
  name: string;
  source: "typed" | "holiday-calendars";
}

export interface ClosedPage {
  /** Closed days from today on, in date order. */
  lines: ClosedDay[];
  /** More past these. */
  more: boolean;
}

/** One day of a clock's working out. */
export interface ClockDay {
  day: string;
  /** The day's open spans, `HH:MM–HH:MM`; empty on a closed day. */
  open: string[];
  closedName: string | null;
  /** The minutes the clock counted, as spans; none on a closed day or outside hours. */
  counted: string[];
  minutes: number;
}

export interface ClockExplained {
  code: string;
  subject: string;
  clock: "first" | "next" | "resolution";
  basis: "business" | "calendar";
  target: number;
  days: ClockDay[];
  used: number;
  outcome: "met" | "missed" | "running" | "paused" | "void";
  stoppedAt: string | null;
  /** Paused spans, taken out of the count. */
  paused: { from: string; to: string | null }[];
}

export type ComponentState = "working" | "degraded" | "outage" | "maintenance";
export type IncidentState = "draft" | "investigating" | "identified" | "monitoring" | "resolved";

export interface StatusComponent {
  id: string;
  name: string;
  blurb: string | null;
  state: ComponentState;
  position: number;
  shown: boolean;
}

export interface IncidentUpdate {
  id: string;
  body: string;
  postedAt: string | null;
  published: boolean;
}

export interface Incident {
  id: string;
  title: string;
  state: IncidentState;
  impact: "degraded" | "outage" | "maintenance";
  componentId: string | null;
  startedAt: string | null;
  resolvedAt: string | null;
  published: boolean;
  updates: IncidentUpdate[];
}

export interface StatusView {
  on: boolean;
  components: StatusComponent[];
  incidents: Incident[];
}

export interface PersonRow {
  agentId: string;
  userId: string | null;
  name: string;
  active: boolean;
  /** Their teams, and in which they lead. */
  teams: { teamId: string; lead: boolean }[];
}

export interface TeamRow {
  id: string;
  name: string;
  active: boolean;
  hoursId: string | null;
}

export interface PeopleView {
  people: PersonRow[];
  teams: TeamRow[];
}

/** The help centre's look and the owner's line, as the desk keeps them. */
export interface LookSettings {
  look: "hearth" | "editorial" | "lantern";
  accent: string | null;
  accentDark: string | null;
  shape: "square" | "soft" | "round" | null;
  headingFace: string | null;
  textFace: string | null;
  logo: string | null;
  /** The owner's line, per shown language (R13); the plain one is the desk's own language. */
  announcement: AnnouncementLine;
  announcements: Record<string, AnnouncementLine>;
}

export interface AnnouncementLine {
  text: string;
  link: string | null;
  linkLabel: string | null;
}

export interface DeskSettings {
  id: string;
  deskName: string;
  businessName: string;
  businessEmail: string | null;
  perPerson: boolean;
  closeAfterDays: number;
  reopenDays: number;
  unconfirmedDays: number;
  atRiskShare: number;
  ratingsOn: boolean;
  statusOn: boolean;
  kbOn: boolean;
  webFormOn: boolean;
  /** The six states' names on the desk; a state with none keeps its own. */
  stateNames: Partial<Record<DeskState, string>>;
  accessibility: string | null;
  accessibilityAt: string | null;
  look: LookSettings;
}

export type SettingsPatch = Partial<Omit<DeskSettings, "id" | "look" | "accessibilityAt">> & { look?: Partial<LookSettings> };

/** What a skin package on the server says of this help centre's look (86 N14). */
export interface WornPackage {
  /** none: no package; worn: the help centre's own choice; server: the server's admin set it for every app. */
  state: "none" | "worn" | "server";
  name: string | null;
  /** May open Studio › Skins. */
  manage: boolean;
}

/** One report's figures: the server's sums, never a person's own. */
export interface ReportStat {
  count: number;
  met: number;
  metPct: number | null;
  medianMinutes: number | null;
}

export interface ReportFigures {
  created: number;
  solved: number;
  firstReply: ReportStat;
  nextReply: ReportStat;
  resolution: ReportStat;
  dataProtection: { answered: number; met: number };
  targetsMet: { met: number; of: number; pct: number | null };
  rating: { answers: number; shown: boolean; pct: number | null };
}

export interface Report {
  from: string;
  to: string;
  figures: ReportFigures;
  weeks: { from: string; to: string; created: number; solved: number }[];
  byTopic: { topic: string; name: string; count: number }[];
  byTeam: (ReportFigures & { team: string; name: string })[];
  /** Teams too small to be shown apart without describing a person. */
  teamsWithheld: number;
  /** The whole desk is so small that its figures describe people. */
  describesIndividuals: boolean;
  /** Open tickets per person, in name order; null while the switch is off. */
  workload: { agent: string; name: string; open: number }[] | null;
}

export interface SetupMay {
  /** The desk admin's setup (`settings`). */
  settings: boolean;
  /** Held mail (`release`). */
  release: boolean;
  /** The reports (`reports`). */
  reports: boolean;
}

export interface SetupPort {
  inboxes(): Promise<InboxRow[]>;
  held(): Promise<HeldPage>;
  release(id: string, input: ReleaseInput): Promise<{ ticketId: string; created: boolean; as: string; allowed: boolean }>;
  block(id: string): Promise<void>;
  allowed(): Promise<AllowedLine[]>;
  stopAllowing(id: string): Promise<void>;
  rules(): Promise<RuleRow[]>;
  saveRule(id: string | null, input: RuleInput): Promise<RuleRow>;
  /** Saves every rule's place at once, top first. */
  reorderRules(ids: string[]): Promise<void>;
  setRuleOn(id: string, on: boolean): Promise<void>;
  testRules(code: string): Promise<RuleTest | null>;
  targets(): Promise<TargetRow[]>;
  saveTargets(rows: TargetRow[]): Promise<void>;
  /** Every set of hours, those a team works to first. */
  hoursSets(): Promise<HoursSet[]>;
  hours(id: string): Promise<HoursView>;
  saveDay(hoursId: string, day: Weekday, spans: { starts: string; ends: string }[]): Promise<void>;
  closedDays(hoursId: string): Promise<ClosedPage>;
  addClosedDay(hoursId: string, day: string, name: string): Promise<ClosedDay>;
  removeClosedDay(id: string): Promise<void>;
  /** Whether Holiday calendars is installed beside the desk. */
  holidayCalendars(): Promise<boolean>;
  explainClock(code: string, clock: "first" | "next" | "resolution"): Promise<ClockExplained | null>;
  status(): Promise<StatusView>;
  setComponents(states: Record<string, ComponentState>): Promise<void>;
  postIncident(input: { title: string; componentId: string | null; impact: "degraded" | "outage" | "maintenance"; body: string }): Promise<Incident>;
  postUpdate(incidentId: string, input: { state: IncidentState; body: string }): Promise<void>;
  people(): Promise<PeopleView>;
  setPerson(agentId: string, patch: { active?: boolean; teams?: { teamId: string; lead: boolean }[] }): Promise<void>;
  settings(): Promise<DeskSettings>;
  saveSettings(patch: SettingsPatch): Promise<DeskSettings>;
  worn(): Promise<WornPackage>;
  /** What the install still needs of its legal texts, as Adminium reads them out; null when this person may not read them. */
  legalNeeds(): Promise<{ missing: string[]; identityMissing?: boolean; importFailed?: boolean } | null>;
  report(from: string, to: string): Promise<Report>;
}

/** A state's own name on the desk, when the settings give it one. */
export const STATE_NAME_KEY = "state_names";
