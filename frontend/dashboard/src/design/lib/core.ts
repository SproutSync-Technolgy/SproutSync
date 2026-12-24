import {
  Activity, BadgeCheck, Bell, Boxes, ClipboardCheck, Cpu, DatabaseBackup, Droplets, FileBarChart,
  Flag, Gauge, History, House, KeyRound, Layers, LifeBuoy, Microscope, Moon, Network, ScrollText, Settings, ShieldCheck, Store,
  Thermometer, Droplet, Users, Waves, type LucideIcon,
} from "lucide-react";

/* ------------------------------------------------------------------ */
/* Domain types — one shared model for web, mobile and every role      */
/* ------------------------------------------------------------------ */

export type Role = "admin" | "operator" | "evaluator";
export type StaffRole = Exclude<Role, "admin">;
export type AccountStatus = "active" | "pending" | "rejected" | "deactivated" | "suspended" | "archived";
export type PhotoKey = "harvest" | "growing" | "early" | "packed" | "market";
export type SensorKey = "airTemp" | "humidity" | "waterTemp" | "light" | "freshTank" | "wasteTank" | "flow";
export type Tray = 1 | 2 | 3;

export interface User {
  id: string;
  serialId: string;
  role: Role;
  name: string;
  email: string;
  passwordHash: string;
  phone: string;
  org: string;
  city: string;
  status: AccountStatus;
  joinedAt: string;
  lastActiveAt?: string;
  esp32Serial?: string;
  credential?: string;
  googleLinked?: boolean;
  hasPassword?: boolean;
  emailVerified: boolean;
  phoneVerified?: boolean;
  organization?: string;
  statusNote?: string;
  prefs: { inApp: boolean; harvest: boolean; email: boolean };
}

export interface Application {
  id: string;
  userId: string;
  role: StaffRole;
  proof: string;
  org: string;
  city: string;
  submittedAt: string;
  status: "pending" | "approved" | "rejected";
  reviewedBy?: string;
  reviewedAt?: string;
  reason?: string;
  invited?: boolean;
}

export interface Chamber {
  id: string;
  operatorId: string;
  name: string;
  esp32Serial: string;
  firmware: string;
  gateway: string;
  paired: boolean;
  lastSeenAt: string;
  location: string;
}

export interface Component {
  id: string;
  chamberId: string;
  name: string;
  kind: "controller" | "gateway" | "pump" | "valve" | "sensor" | "storage";
  detail: string;
  status: "ok" | "fault" | "maintenance" | "offline";
  lastCheckAt: string;
  calibrationDue?: string;
  sensorKey?: SensorKey;
  note?: string;
}

export type Stage = "scheduled" | "soaking" | "growing" | "ready" | "harvested" | "closed" | "cancelled" | "failed";

export interface BatchNote { id: string; at: string; by: string; text: string }

export interface Batch {
  id: string;
  code?: string;
  chamberId: string;
  operatorId: string;
  tray: Tray;
  seedLot: string;
  seedKg: number | null;
  profileId: string;
  stage: Stage;
  startAt: string;
  notes: string;
  operatorNotes?: BatchNote[];
  photo: PhotoKey;
  evaluation?: "requested" | "in_progress" | "completed";
  readyAt?: string;
  harvest?: { marketableKg: number; rejectedKg: number; reason: string; at: string; by: string };
  sanitation?: { at: string; by: string; checklist: string[] };
  closedReason?: string;
}

export interface Evaluation {
  id: string;
  batchId: string;
  operatorId: string;
  evaluatorId?: string;
  requestedBy: string;
  requestedAt: string;
  notes: string;
  status: "pending" | "in_progress" | "completed";
  claimedAt?: string;
  rating?: number;
  criteria?: Record<string, number>;
  observations?: string;
  discrepancy?: string;
  completedAt?: string;
  photoAttached?: boolean;
}

export interface Listing {
  publicId?: string;
  ratingAverage?: number | null;
  ratingCount?: number;
  operatorId: string;
  storeName: string;
  city: string;
  pickup: string;
  hours: string;
  pricePerKg: number;
  minOrderKg: number;
  availability: "available" | "limited" | "sold_out";
  nextHarvest: string;
  phone: string;
  channel: string;
  email: string;
  visible: boolean;
  moderation: "ok" | "warned" | "hidden";
  photo: PhotoKey;
  description: string;
  updatedAt: string;
}

export interface BuyerReport {
  reinstated?: boolean;
  id: string;
  operatorId: string;
  reason: string;
  details: string;
  status: "open" | "resolved" | "dismissed";
  action?: string;
  createdAt: string;
  source: "mobile" | "web";
}

export type Severity = "critical" | "warning" | "info";

export interface Alert {
  id: string;
  key: string;
  chamberId: string;
  severity: Severity;
  title: string;
  source: string;
  reading: string;
  threshold: string;
  recommendation: string;
  firstAt: string;
  lastAt: string;
  state: "active" | "acknowledged" | "resolved";
  ackBy?: string;
  ackAt?: string;
  ackNote?: string;
  resolvedAt?: string;
  resolution?: string;
}

export interface Notice {
  id: string;
  to: string; // user id or "role:admin" / "role:evaluator"
  kind: "alert" | "batch" | "evaluation" | "account" | "system" | "report";
  title: string;
  body: string;
  at: string;
  readBy: string[];
  page?: string;
}

export interface IrrigationCycle {
  id: string;
  chamberId: string;
  at: string;
  source: "schedule" | "manual";
  state: "completed" | "rejected" | "timed_out";
  trays: { tray: Tray; batchId?: string; deliveredL: number; durationS: number; drainage: "verified" | "failed" | "skipped" }[];
  reason?: string;
  by?: string;
}

export interface Maintenance {
  id: string;
  chamberId: string;
  componentId: string;
  kind: "request" | "record";
  issue: string;
  priority: "low" | "medium" | "high";
  status: "open" | "in_progress" | "closed";
  by: string;
  at: string;
  photo?: boolean;
}

export interface LogEvent {
  id: string;
  at: string;
  kind: "audit" | "operational";
  actor: string;
  role: string;
  action: string;
  target?: string;
  outcome: "ok" | "blocked" | "failed" | "info";
  chamberId?: string;
}

export interface OperatingProfile {
  id: string;
  name: string;
  version: string;
  status: "approved" | "draft" | "retired";
  growDays: number;
  turnaroundDays: number;
  rinseEveryH: number;
  rinseSecondsPerTray: number;
  ranges: Record<"airTemp" | "humidity" | "waterTemp" | "light", [number, number]>;
  lowFreshPct: number;
  highWastePct: number;
  updatedAt: string;
  updatedBy: string;
  note: string;
}

export interface NameRequest { id: string; userId: string; current: string; requested: string; reason: string; status: "pending" | "approved" | "rejected"; at: string }
export interface TicketReply { id: string; by: string; role: "admin" | "user"; text: string; at: string }
/** A support request or a moderation appeal. "open" waits for the administrator, "answered" waits for the user. */
export interface Ticket {
  id: string;
  userId: string;
  kind: "support" | "appeal";
  subject: string;
  message: string;
  category?: string;
  reportId?: string;
  appealType?: "fixed" | "disagree";
  status: "open" | "answered" | "closed";
  replies: TicketReply[];
  at: string;
  resolution?: string;
  outcome?: "reinstated" | "upheld";
  closedAt?: string;
}
export interface TrafficDay { day: string; visits: number; storefront: Record<string, number> }
export interface Session { userId: string; role: Role; startedAt: string; method: "password" | "google" | "admin-2fa" }
export interface Settings { sessionTimeoutMin: number; lastSnapshotAt?: string; timezone: string }

export interface DB {
  publicDirectory?: (Listing & { operator: User; rating: { avg: number | null; count: number }; lastHarvest?: Batch })[];
  version: number;
  seededAt: string;
  users: User[];
  applications: Application[];
  chambers: Chamber[];
  components: Component[];
  batches: Batch[];
  evaluations: Evaluation[];
  listings: Listing[];
  reports: BuyerReport[];
  alerts: Alert[];
  notices: Notice[];
  cycles: IrrigationCycle[];
  maintenance: Maintenance[];
  logs: LogEvent[];
  profiles: OperatingProfile[];
  nameRequests: NameRequest[];
  tickets: Ticket[];
  traffic: TrafficDay[];
  settings: Settings;
  session: Session | null;
}

/* ------------------------------------------------------------------ */
/* Roles, permissions and navigation (central capability map)          */
/* ------------------------------------------------------------------ */

export const ROLE_LABEL: Record<Role, string> = { admin: "Administrator", operator: "Operator", evaluator: "Evaluator" };
export const ROLE_TONE: Record<Role, "amber" | "green" | "blue"> = { admin: "amber", operator: "green", evaluator: "blue" };

export type Permission =
  | "telemetry.view" | "batch.view" | "batch.run" | "irrigation.control" | "alert.view" | "alert.acknowledge"
  | "maintenance.record" | "listing.manage" | "evaluation.request" | "evaluation.submit" | "producers.view"
  | "evidence.view" | "reports.export" | "logs.operational" | "accounts.manage" | "verification.review"
  | "roles.assign" | "profiles.manage" | "moderation.manage" | "system.services" | "audit.view" | "devices.registry" | "support.manage";

const PERMS: Record<Role, Permission[]> = {
  admin: [
    "telemetry.view", "batch.view", "alert.view", "producers.view", "evidence.view", "reports.export", "logs.operational",
    "accounts.manage", "verification.review", "roles.assign", "profiles.manage", "moderation.manage", "system.services",
    "audit.view", "devices.registry", "support.manage",
  ],
  operator: [
    "telemetry.view", "batch.view", "batch.run", "irrigation.control", "alert.view", "alert.acknowledge",
    "maintenance.record", "listing.manage", "evaluation.request", "evidence.view", "reports.export", "logs.operational",
  ],
  evaluator: ["telemetry.view", "batch.view", "evaluation.submit", "producers.view", "evidence.view", "reports.export"],
};

export const can = (role: Role | undefined, p: Permission) => !!role && PERMS[role].includes(p);
export const permissionsOf = (role: Role) => PERMS[role];

export const PERMISSION_MATRIX: { group: string; label: string; perm: Permission; note?: string }[] = [
  { group: "Monitoring", label: "View live telemetry and status", perm: "telemetry.view" },
  { group: "Monitoring", label: "View alerts", perm: "alert.view" },
  { group: "Monitoring", label: "Acknowledge and resolve alerts", perm: "alert.acknowledge", note: "Recorded with actor and time" },
  { group: "Production", label: "View batch records", perm: "batch.view" },
  { group: "Production", label: "Start, harvest and close batches", perm: "batch.run", note: "Subject to tray availability and interlocks" },
  { group: "Production", label: "Request a rinse cycle", perm: "irrigation.control", note: "Interlocks are never bypassed" },
  { group: "Production", label: "Record maintenance", perm: "maintenance.record" },
  { group: "Quality", label: "Request quality evaluation", perm: "evaluation.request" },
  { group: "Quality", label: "Submit batch evaluations", perm: "evaluation.submit" },
  { group: "Quality", label: "Review acceptance evidence", perm: "evidence.view", note: "Read-only" },
  { group: "Marketplace", label: "Manage own public listing", perm: "listing.manage" },
  { group: "Marketplace", label: "Moderate listings and buyer reports", perm: "moderation.manage" },
  { group: "Records", label: "Export permitted reports", perm: "reports.export", note: "Scoped to role" },
  { group: "Records", label: "View operational logs", perm: "logs.operational" },
  { group: "Records", label: "View administrative audit trail", perm: "audit.view" },
  { group: "Administration", label: "Verify applications", perm: "verification.review" },
  { group: "Administration", label: "Manage accounts and status", perm: "accounts.manage" },
  { group: "Administration", label: "Assign roles", perm: "roles.assign" },
  { group: "Administration", label: "Answer support requests and appeals", perm: "support.manage" },
  { group: "Administration", label: "Manage approved operating profiles", perm: "profiles.manage", note: "Within established limits" },
  { group: "Administration", label: "Manage chambers and device registry", perm: "devices.registry" },
  { group: "Administration", label: "Backups and services", perm: "system.services" },
];

export interface NavItem { key: string; label: string; icon: LucideIcon; perm?: Permission }
export interface NavGroup { section: string; items: NavItem[] }

/* Plain-language navigation: operators and evaluators see everyday words; the admin console keeps precise terms. */
export const NAV: Record<Role, NavGroup[]> = {
  operator: [
    { section: "Today", items: [{ key: "overview", label: "Home", icon: House }] },
    { section: "Growing", items: [
      { key: "batches", label: "My trays", icon: Layers, perm: "batch.view" },
      { key: "irrigation", label: "Watering", icon: Droplets, perm: "telemetry.view" },
      { key: "readings", label: "Conditions", icon: Thermometer, perm: "telemetry.view" },
    ] },
    { section: "Care", items: [
      { key: "alerts", label: "Alerts", icon: Bell, perm: "alert.view" },
      { key: "devices", label: "Machine & repairs", icon: Cpu, perm: "telemetry.view" },
    ] },
    { section: "Selling", items: [
      { key: "evaluations", label: "My evaluations", icon: ClipboardCheck, perm: "evaluation.request" },
      { key: "listing", label: "My store", icon: Store, perm: "listing.manage" },
    ] },
    { section: "Records", items: [
      { key: "reports", label: "Reports", icon: FileBarChart, perm: "reports.export" },
      { key: "logs", label: "Activity history", icon: History, perm: "logs.operational" },
    ] },
  ],
  evaluator: [
    { section: "Today", items: [{ key: "overview", label: "Home", icon: House }] },
    { section: "Quality checks", items: [
      { key: "evaluations", label: "Check requests", icon: ClipboardCheck, perm: "evaluation.submit" },
      { key: "producers", label: "Growers", icon: Users, perm: "producers.view" },
    ] },
    { section: "Look up · view only", items: [
      { key: "batches", label: "Batches", icon: Layers, perm: "batch.view" },
      { key: "readings", label: "Conditions", icon: Thermometer, perm: "telemetry.view" },
      { key: "reports", label: "Reports", icon: FileBarChart, perm: "reports.export" },
      { key: "evidence", label: "Test checklist", icon: BadgeCheck, perm: "evidence.view" },
    ] },
  ],
  admin: [
    { section: "", items: [{ key: "overview", label: "Overview", icon: House }] },
    { section: "People & trust", items: [
      { key: "verification", label: "Grower approvals", icon: ShieldCheck, perm: "verification.review" },
      { key: "accreditation", label: "Evaluator approvals", icon: Microscope, perm: "verification.review" },
      { key: "accounts", label: "Accounts & access", icon: Users, perm: "accounts.manage" },
      { key: "trust", label: "Trust & support", icon: Flag, perm: "moderation.manage" },
    ] },
    { section: "Fleet operations", items: [
      { key: "chambers", label: "Chambers & devices", icon: Network, perm: "devices.registry" },
      { key: "operations", label: "Batches & readings", icon: Boxes, perm: "batch.view" },
      { key: "alerts", label: "Alerts", icon: Bell, perm: "alert.view" },
    ] },
    { section: "Governance", items: [
      { key: "audit", label: "Audit & reports", icon: ScrollText, perm: "audit.view" },
      { key: "system", label: "System", icon: Settings, perm: "profiles.manage" },
    ] },
  ],
};

/** Legacy admin route keys mapped to their consolidated sidebar hub + default tab. */
export const ADMIN_ROUTE_ALIASES: Record<string, { hub: string; tab?: string; label: string; perm?: Permission }> = {
  approvals: { hub: "verification", label: "Grower approvals", perm: "verification.review" },
  roles: { hub: "accounts", tab: "roles", label: "Roles & access", perm: "roles.assign" },
  moderation: { hub: "trust", tab: "reports", label: "Listings & reports", perm: "moderation.manage" },
  support: { hub: "trust", tab: "support", label: "Support inbox", perm: "support.manage" },
  batches: { hub: "operations", tab: "batches", label: "Batches", perm: "batch.view" },
  readings: { hub: "operations", tab: "readings", label: "Readings", perm: "telemetry.view" },
  reports: { hub: "audit", tab: "reports", label: "Reports", perm: "reports.export" },
  config: { hub: "system", tab: "config", label: "Configuration", perm: "profiles.manage" },
  services: { hub: "system", tab: "services", label: "Backups & services", perm: "system.services" },
  evidence: { hub: "system", tab: "evidence", label: "Acceptance evidence", perm: "evidence.view" },
};

export const canonicalNavKey = (role: Role, key: string) =>
  role === "admin" && key in ADMIN_ROUTE_ALIASES ? ADMIN_ROUTE_ALIASES[key].hub : key;

export const navItems = (role: Role) => NAV[role].flatMap((g) => g.items);
export const ACCOUNT_PAGES: Record<string, string> = { profile: "Profile & settings", help: "Help & guide" };
export const pageLabel = (role: Role, key: string) =>
  navItems(role).find((n) => n.key === key)?.label ??
  (role === "admin" ? ADMIN_ROUTE_ALIASES[key]?.label : undefined) ??
  ACCOUNT_PAGES[key] ??
  "Not found";
export const pageAllowed = (role: Role, key: string) => {
  if (key in ACCOUNT_PAGES) return true;
  if (navItems(role).some((n) => n.key === key && (!n.perm || can(role, n.perm)))) return true;
  if (role === "admin" && key in ADMIN_ROUTE_ALIASES) {
    const alias = ADMIN_ROUTE_ALIASES[key];
    return !alias.perm || can(role, alias.perm);
  }
  return false;
};

/* ------------------------------------------------------------------ */
/* Sensors                                                             */
/* ------------------------------------------------------------------ */

export const SENSOR_META: Record<SensorKey, { label: string; plain: string; unit: string; icon: LucideIcon; decimals: number; device: string; tint: string }> = {
  airTemp: { label: "Air temperature", plain: "Air warmth", unit: "°C", icon: Thermometer, decimals: 1, device: "DHT22-01", tint: "bg-orange-50 text-orange-600" },
  humidity: { label: "Humidity", plain: "Air moisture", unit: "%", icon: Droplet, decimals: 1, device: "DHT22-01", tint: "bg-sky-50 text-sky-600" },
  freshTank: { label: "Fresh-water tank", plain: "Clean water", unit: "%", icon: Waves, decimals: 0, device: "LVL-01 (25 L nominal)", tint: "bg-blue-50 text-blue-600" },
  waterTemp: { label: "Water temperature", plain: "Water coolness", unit: "°C", icon: Thermometer, decimals: 1, device: "DS18B20-01", tint: "bg-cyan-50 text-cyan-700" },
  light: { label: "Light level", plain: "Darkness", unit: "lux", icon: Moon, decimals: 1, device: "BH1750-01", tint: "bg-indigo-50 text-indigo-600" },
  wasteTank: { label: "Wastewater tank", plain: "Used water", unit: "%", icon: Waves, decimals: 0, device: "LVL-02 (25 L nominal)", tint: "bg-stone-100 text-stone-600" },
  flow: { label: "Rinse flow", plain: "Water flow", unit: "L/min", icon: Gauge, decimals: 2, device: "FM-01", tint: "bg-teal-50 text-teal-700" },
};

export const READING_KEYS: SensorKey[] = ["airTemp", "humidity", "freshTank", "waterTemp", "light", "wasteTank"];

export const rangeFor = (p: OperatingProfile | undefined, key: SensorKey): [number, number] | null => {
  if (!p) return null;
  if (key === "freshTank") return [p.lowFreshPct, 100];
  if (key === "wasteTank") return [0, p.highWastePct];
  if (key === "flow") return null;
  return p.ranges[key];
};

export const rangeText = (p: OperatingProfile | undefined, key: SensorKey) => {
  const r = rangeFor(p, key);
  const u = SENSOR_META[key].unit;
  if (!r) return "Shown during rinse";
  if (key === "freshTank") return `Above ${r[0]}%`;
  if (key === "wasteTank") return `Below ${r[1]}%`;
  if (key === "light") return `Near 0–${r[1]} lux`;
  return `${r[0]}–${r[1]}${u}`;
};

export const readingStatus = (p: OperatingProfile | undefined, key: SensorKey, v: number | null): { label: string; tone: "green" | "amber" | "red" | "gray" } => {
  if (v === null || Number.isNaN(v)) return { label: "No data", tone: "gray" };
  const r = rangeFor(p, key);
  if (!r) return { label: v > 0 ? "Flowing" : "Idle", tone: v > 0 ? "green" : "gray" };
  if (key === "freshTank" && v < r[0]) return { label: "Low", tone: "red" };
  if (key === "wasteTank" && v > r[1]) return { label: "Near full", tone: "red" };
  if (v < r[0] || v > r[1]) return { label: "Check", tone: "amber" };
  return { label: "In range", tone: "green" };
};

/* ------------------------------------------------------------------ */
/* Validation                                                          */
/* ------------------------------------------------------------------ */

export const v = {
  required: (s: string, label = "This field") => (s.trim() ? "" : `${label} is required.`),
  email: (s: string) => (!s.trim() ? "Email address is required." : /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s.trim()) ? "" : "Enter a valid email address, like name@example.com."),
  password: (s: string) => {
    if (!s) return "Password is required.";
    if (s.length < 8) return "Use at least 8 characters.";
    if (!/[A-Z]/.test(s) || !/[a-z]/.test(s) || !/\d/.test(s)) return "Include uppercase, lowercase and a number.";
    return "";
  },
  phone: (s: string, optional = false) => {
    const d = s.replace(/[\s-]/g, "");
    if (!d) return optional ? "" : "Contact number is required.";
    return /^(09\d{9}|\+639\d{9})$/.test(d) ? "" : "Use a PH mobile number, like 0917 123 4567.";
  },
  esp32: (s: string) => (!s.trim() ? "Hardware serial is required." : /^ESP32-SS-\d{4}-\d{3}$/i.test(s.trim()) ? "" : "Format: ESP32-SS-2026-042 (printed on the controller label)."),
  credential: (s: string) => (!s.trim() ? "Accreditation or ID number is required." : s.trim().length < 6 ? "Enter the full accreditation or faculty ID." : ""),
  range: (n: number, min: number, max: number, label: string) => (Number.isNaN(n) ? `${label} must be a number.` : n < min || n > max ? `${label} must be between ${min} and ${max}.` : ""),
  minLen: (s: string, n: number, label: string) => (s.trim().length < n ? `${label} needs at least ${n} characters.` : ""),
};

export const passwordStrength = (s: string) => {
  let score = 0;
  if (s.length >= 8) score++;
  if (/[A-Z]/.test(s) && /[a-z]/.test(s)) score++;
  if (/\d/.test(s)) score++;
  if (/[^A-Za-z0-9]/.test(s) || s.length >= 12) score++;
  return { score, label: ["Too short", "Weak", "Fair", "Good", "Strong"][score] };
};

/* ------------------------------------------------------------------ */
/* Formatting                                                          */
/* ------------------------------------------------------------------ */

const TZ = "Asia/Manila";
export const fmtDate = (iso: string) => !iso || !Number.isFinite(Date.parse(iso)) ? "Not recorded" : new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: TZ });
export const fmtShort = (iso: string) => !iso || !Number.isFinite(Date.parse(iso)) ? "Not recorded" : new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: TZ });
export const fmtTime = (iso: string) => !iso || !Number.isFinite(Date.parse(iso)) ? "Not recorded" : new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: TZ });
export const fmtDateTime = (iso: string) => !iso || !Number.isFinite(Date.parse(iso)) ? "Not recorded" : `${fmtShort(iso)}, ${fmtTime(iso)}`;
export const fmtNum = (n: number, d = 1) => n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
export const timeAgo = (iso: string, now = Date.now()) => {
  if (!iso || !Number.isFinite(Date.parse(iso))) return "Not reported";
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 10) return "just now";
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
};
export const initials = (name: string) => name.replace(/^(Dr\.|Engr\.)\s+/i, "").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
export const maskEmail = (e: string) => { const [u, d] = e.split("@"); return d ? `${u.slice(0, 2)}${"•".repeat(Math.max(2, u.length - 2))}@${d}` : e; };
export const uid = (prefix: string) => `${prefix}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;

export const downloadFile = (filename: string, content: string, type = "text/csv") => {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export const toCSV = (rows: (string | number | null | undefined)[][], meta: string[] = []) =>
  [...meta.map((m) => `# ${m.replace(/[\r\n]+/g," ")}`), ...rows.map((r) => r.map((c) => {
    const value=c==null?"":String(c);
    const safe=typeof c==='string'&&/^[\s]*[=+@-]/.test(value)?`'${value}`:value;
    return /[",\n\r]/.test(safe)?`"${safe.replace(/"/g,'""')}"`:safe;
  }).join(","))].join("\n");

/* ------------------------------------------------------------------ */
/* Batch lifecycle helpers                                             */
/* ------------------------------------------------------------------ */

export const STAGE_META: Record<Stage, { label: string; tone: "green" | "amber" | "blue" | "gray" | "red" | "violet"; plain: string }> = {
  scheduled: { label: "Planned", tone: "gray", plain: "Set up and waiting to start." },
  soaking: { label: "Soaking", tone: "blue", plain: "Seeds are soaking up water before they sprout." },
  growing: { label: "Growing", tone: "green", plain: "Sprouts are growing. The machine waters them on schedule." },
  ready: { label: "Ready to harvest", tone: "amber", plain: "The growing days are done. Check the tray and harvest." },
  harvested: { label: "Needs cleaning", tone: "violet", plain: "Harvested. Clean the tray so it can be used again." },
  closed: { label: "Finished", tone: "gray", plain: "Harvested and the tray was cleaned." },
  cancelled: { label: "Stopped", tone: "red", plain: "This batch was stopped early. Its records are kept." },
  failed: { label: "Failed", tone: "red", plain: "This batch did not finish. Its records are kept." },
};

export const ACTIVE_STAGES: Stage[] = ["scheduled", "soaking", "growing", "ready", "harvested"];

export const batchProgress = (b: Batch, p: OperatingProfile | undefined, now = Date.now()) => {
  const totalH = (p?.growDays ?? 4) * 24;
  const elapsedH = Math.max(0, (now - new Date(b.startAt).getTime()) / 3.6e6);
  const pct = Math.min(100, Math.round((elapsedH / totalH) * 100));
  const day = Math.min(p?.growDays ?? 4, Math.floor(elapsedH / 24) + 1);
  const estHarvest = new Date(new Date(b.startAt).getTime() + totalH * 3.6e6).toISOString();
  let stage: Stage = b.stage;
  return { totalH, elapsedH, pct, day, totalDays: p?.growDays ?? 4, estHarvest, stage };
};

export const RATING_CRITERIA = ["Appearance & color", "Length & uniformity", "Freshness & odor", "Texture & crispness"];
/** Short names for the four quality criteria, used where space is tight. */
export const CRITERIA_SHORT: Record<string, string> = { "Appearance & color": "Appearance", "Length & uniformity": "Uniformity", "Freshness & odor": "Freshness & odor", "Texture & crispness": "Crispness" };
export const criteriaAvg = (e: Pick<Evaluation, "criteria">) => {
  const vals = RATING_CRITERIA.map((c) => e.criteria?.[c]).filter((x): x is number => typeof x === "number");
  return vals.length ? Math.round((vals.reduce((a, x) => a + x, 0) / vals.length) * 10) / 10 : null;
};
/** Queued → Claimed → Rated, the three steps every quality check goes through. */
export const EVAL_STATUS: Record<Evaluation["status"], { label: string; tone: "amber" | "blue" | "green"; plain: string }> = {
  pending: { label: "Queued", tone: "amber", plain: "Waiting for an evaluator to take it" },
  in_progress: { label: "Claimed", tone: "blue", plain: "An evaluator is checking the sample" },
  completed: { label: "Rated", tone: "green", plain: "Scores published on the store page" },
};

export const REPORT_REASONS = ["Incorrect stock or price information", "Seller could not be contacted", "Quality or hygiene concern", "Misleading listing details", "Other"];

export const FAQ = [
  { q: "How do I monitor watering?", a: "Use the Watering page to review the schedule and recorded activity. Check the trays and tanks at the chamber to confirm that a rinse finished and drained." },
  { q: "What happens if the internet goes down?", a: "Check the chamber in person. Readings can become outdated while offline. Reconnect and review the last update before sending another command." },
  { q: "Why does a reading show a dash (—)?", a: "A dash means the sensor didn't send a reading — it may be unplugged or broken. SproutSync never shows a missing reading as zero or as 'good'." },
  { q: "Is opening a notification the same as handling an alert?", a: "No. Opening a notification only marks it as read. Press 'I'm on it' to show you're handling an alert, then 'Mark as fixed' once the problem is solved." },
  { q: "How is my quality rating worked out?", a: "It's the average score from quality checks done by verified evaluators. Growers can't change their own rating." },
  { q: "Can buyers pay through SproutSync?", a: "No. Buyers only see products, stock and contact details, then deal with the grower directly. There's no cart, checkout or online payment." },
];

/* ------------------------------------------------------------------ */
/* Plain-language status words                                         */
/* ------------------------------------------------------------------ */

export type Level = "good" | "watch" | "act" | "none";
export const LEVEL_TONE: Record<Level, "green" | "amber" | "red" | "gray"> = { good: "green", watch: "amber", act: "red", none: "gray" };

export const PLAIN: Record<SensorKey, { name: string; why: string; best: string; low?: [string, string]; high?: [string, string] }> = {
  airTemp: { name: "Air warmth", why: "Sprouts grow evenly when the air inside the chamber stays comfortably warm.", best: "Comfortably warm", low: ["Too cool", "Move the chamber away from cold drafts or air-conditioning."], high: ["Too warm", "Open a window or let more air move around the chamber. The machine watches warmth but can't cool the air."] },
  humidity: { name: "Air moisture", why: "Moist air stops sprouts from drying out between waterings.", best: "Nice and moist", low: ["Too dry", "Check that watering is running on schedule and the door is closed."], high: ["Too damp", "Let air move around the chamber and check that the trays drain properly."] },
  waterTemp: { name: "Water coolness", why: "Cool, clean rinse water keeps sprouts crisp and fresh.", best: "Cool and fresh", low: ["Too cold", "Let the clean-water tank sit at room temperature for a while."], high: ["Too warm", "Keep the clean-water tank out of direct sun or refill it with cooler water."] },
  light: { name: "Darkness", why: "Mung bean sprouts grow white and crisp in the dark.", best: "Dark enough", high: ["Too bright", "Close the chamber door and cover any gaps that let light in."] },
  freshTank: { name: "Clean water", why: "The machine rinses the trays with water from this tank.", best: "Plenty left", low: ["Refill soon", "Check and refill the clean-water tank before watering."] },
  wasteTank: { name: "Used water", why: "Rinse water drains into this tank. It is never reused on the sprouts.", best: "Has room", high: ["Empty soon", "Check and empty the used-water tank before watering."] },
  flow: { name: "Water flow", why: "Shows water moving through the pipes while a tray is being rinsed.", best: "Watering now" },
};

/** Turns a reading into everyday words: "Just right", "Too warm", "Refill soon"… plus what to do about it. */
export function plainStatus(p: OperatingProfile | undefined, key: SensorKey, val: number | null): { word: string; level: Level; todo?: string } {
  const info = PLAIN[key];
  if (val === null || Number.isNaN(val)) return { word: "No signal", level: "none", todo: "The sensor isn't sending readings. Check that it's plugged in, then report it under Machine & repairs." };
  if (key === "flow") return val > 0 ? { word: "Watering now", level: "good" } : { word: "Not watering", level: "none" };
  if (key === "freshTank") {
    const stop = p?.lowFreshPct ?? 15;
    if (val < stop) return { word: "Low — refill needed", level: "act", todo: `Refill the clean-water tank now. The recorded reference is ${stop}%. Check the controller before watering.` };
    if (val < 30) return { word: "Refill soon", level: "watch", todo: info.low![1] };
    return { word: info.best, level: "good" };
  }
  if (key === "wasteTank") {
    const stop = p?.highWastePct ?? 85;
    if (val > stop) return { word: "High — empty tank", level: "act", todo: `Empty the used-water tank now. The recorded reference is ${stop}%. Check the controller before watering.` };
    if (val > 70) return { word: "Empty soon", level: "watch", todo: info.high![1] };
    return { word: info.best, level: "good" };
  }
  const r = rangeFor(p, key);
  if (!r) return { word: info.best, level: "good" };
  if (val < r[0] && info.low) return { word: info.low[0], level: "watch", todo: info.low[1] };
  if (val > r[1] && info.high) return { word: info.high[0], level: "watch", todo: info.high[1] };
  return { word: key === "light" ? info.best : "Just right", level: "good" };
}

/** Friendly "best range" text, e.g. "Best between 21–27 °C". */
export const plainRange = (p: OperatingProfile | undefined, key: SensorKey) => {
  const r = rangeFor(p, key);
  const u = SENSOR_META[key].unit;
  if (!r) return "Only measured while watering";
  if (key === "freshTank") return `Watering pauses below ${r[0]}%`;
  if (key === "wasteTank") return `Watering pauses above ${r[1]}%`;
  if (key === "light") return `Best below ${r[1]} lux`;
  return `Best between ${r[0]}–${r[1]} ${u}`;
};

export const GLOSSARY: [string, string][] = [
  ["Batch", "One tray of sprouts from planting to harvest. Every tray holds one batch at a time."],
  ["Watering round", "The machine rinses Tray 1, then Tray 2, then Tray 3 — and checks each one drains before moving on."],
  ["Safety stop", "Check the tank levels and confirm the controller status before resuming watering."],
  ["Growing recipe", "The approved settings for a batch: how many days to grow, how often to water and the best ranges."],
  ["Cleaning time", "After harvest, a tray needs cleaning. It's free for a new batch once you tick the cleaning checklist."],
  ["Quality check", "A verified evaluator looks at a sample and scores it 1–5. The score appears on the grower's store page."],
  ["No signal (—)", "The sensor didn't send a reading. It's never shown as zero or as 'good'."],
  ["I'm on it / Fixed", "'I'm on it' tells others you're handling an alert. 'Mark as fixed' records what you did to solve it."],
];

export interface PageGuide { title: string; intro: string; steps: string[] }
export const PAGE_GUIDES: Partial<Record<Role, Record<string, PageGuide>>> = {
  operator: {
    overview: { title: "Your home screen", intro: "A quick picture of your chamber today: water left, what each tray is doing, and anything that needs your hands.", steps: ["Start with the to-do list — it shows what needs you today.", "The chamber picture works like the real machine: clean water on top, Trays 3·2·1 in the middle, used water at the bottom.", "Tap any tray, tank or reading to see the full details."] },
    batches: { title: "How trays work", intro: "Your chamber has 3 trays. Each tray grows one batch of sprouts at a time.", steps: ["Start a batch on an empty tray: enter the seed pack code and how much seed you used.", "Tap a tray to open its page: Day 1 to Day 4 progress, watering, your notes and the quality check.", "When it says Ready, weigh the good sprouts and record the harvest, then ask for a quality check.", "Tick the cleaning checklist to close the batch and free the tray."] },
    irrigation: { title: "How watering works", intro: "The machine rinses Tray 1, 2 and 3 one after another on a schedule — no need to water by hand.", steps: ["Check when the next watering happens.", "Press 'Water now' for an extra rinse. The machine checks the tanks first and says no if it isn't safe.", "Tell the app when you refill clean water or empty the used water."] },
    readings: { title: "What conditions mean", intro: "Sensors inside the chamber measure warmth, moisture, water coolness and darkness.", steps: ["Green means good. Amber means take a look. Red means act now.", "Tap a card to see the last 24 hours and tips on what to do.", "A dash (—) means no reading came in — it's never shown as zero."] },
    alerts: { title: "Handling alerts", intro: "Alerts tell you when something in the chamber needs a look.", steps: ["Read what happened and what to do.", "Press 'I'm on it' so everyone knows you're handling it.", "Fix the problem, then press 'Mark as fixed' and say what you did."] },
    devices: { title: "Your machine", intro: "Every part of your chamber and whether it's working right now.", steps: ["Green parts are fine. Amber or red parts need a look.", "Tap a part to see when it was last checked.", "Send a repair request if something is broken — or record a fix you already did."] },
    evaluations: { title: "Your quality checks", intro: "Every quality check on your batches, from request to published rating.", steps: ["Ask for a check from a harvested batch — it's queued for any evaluator.", "An evaluator claims it, looks at a real sample and scores four qualities from 1 to 5.", "You're notified when the rating is published. Your store shows the average."] },
    listing: { title: "Your store page", intro: "This is what buyers see in the SproutSync directory and mobile app.", steps: ["Keep price, stock and pickup details up to date.", "Share your store link on Facebook, Messenger or Viber.", "Buyers contact you directly — there's no online payment."] },
    reports: { title: "Reports", intro: "Simple summaries of your harvests, water use and alerts.", steps: ["Pick a time period.", "Check the totals and the chart.", "Download any report as a spreadsheet file."] },
    logs: { title: "Activity history", intro: "Everything that happened in your chamber, newest first.", steps: ["Waterings, harvests, alerts and repairs are all listed.", "Filter by type to find something quickly.", "History is permanent — nobody can edit it."] },
  },
  evaluator: {
    overview: { title: "Your home screen", intro: "Quality-check requests from growers, what you're working on, and the ratings you've given.", steps: ["'Next up' shows the oldest request waiting for you.", "The flow strip shows requests moving from new → checking → rated.", "Your ratings appear on growers' public store pages."] },
    evaluations: { title: "How quality checks work", intro: "Growers ask for a quality check when their sprouts are ready.", steps: ["Take a request so other evaluators know it's yours.", "Look at the sample and score 4 qualities from 1 to 5.", "Give an overall rating, add notes and submit. Ratings can't be changed afterwards."] },
    producers: { title: "Growers", intro: "Every verified grower, their chamber status and their quality history.", steps: ["Ratings are averages of finished quality checks.", "Tap a grower to see their batches and past checks."] },
    batches: { title: "Batches (view only)", intro: "Look up any batch while you check quality.", steps: ["Use the filters to find a batch.", "Tap a batch to see its full record."] },
    readings: { title: "Conditions (view only)", intro: "What the sensors inside a chamber are measuring.", steps: ["Green means good, amber means take a look.", "Tap a card for the 24-hour chart."] },
    reports: { title: "Reports", intro: "Download the results of your quality checks and other summaries.", steps: ["Pick a time period and download a spreadsheet."] },
    evidence: { title: "Test checklist", intro: "The system tests the project still has to pass on real hardware.", steps: ["Results are added only after real tests.", "Record the test date and operator."] },
  },
  admin: {
    overview: { title: "Console overview", intro: "Decisions waiting for you, network health and recent activity across every chamber.", steps: ["Start with 'Needs your decision'.", "Watch chambers that are stale or offline.", "Every admin action is written to the audit trail."] },
    approvals: { title: "Approvals hub", intro: "Review grower sign-ups, evaluator accreditations, and pending name corrections from one queue.", steps: ["Switch between Growers, Evaluators, and Name fixes using the tabs.", "Use structured search tokens like city:caloocan or serial:ESP32 to filter backlogs.", "Every approval or rejection is logged automatically."] },
    trust: { title: "Trust & support", intro: "Handle buyer reports, store moderation, and grower/evaluator support threads in one place.", steps: ["Check open buyer reports first so misleading listings are reviewed quickly.", "Inspect all store pages to reinstate fixed listings.", "Answer questions and moderation appeals in the Support inbox tab."] },
    operations: { title: "Batches & readings", intro: "Monitor every sprout tray and sensor stream across the network.", steps: ["Use Batches to track active trays and harvest progress.", "Switch to Live readings for 24-hour sensor trends and chamber diagnostics."] },
    system: { title: "System governance", intro: "Manage default growing recipes, workspace snapshots, service health, and hardware acceptance evidence.", steps: ["Edit growing recipes safely as drafts before approving.", "Monitor backend services and download workspace snapshots.", "Record hardware test evidence before release sign-off."] },
    verification: { title: "Grower approvals", intro: "New growers apply here with the serial printed on their chamber's controller.", steps: ["Check the serial matches a delivered chamber and isn't taken.", "Approve to issue an OP- ID, a chamber record and a hidden store page.", "The grower pairs the chamber after their first sign-in."] },
    accreditation: { title: "Evaluator approvals", intro: "Quality evaluators apply here with an accreditation or faculty ID.", steps: ["Check the ID and the school or agency email.", "Approve to issue an EV- ID and open the quality-check board.", "Reject with a reason they'll see if the ID can't be verified."] },
    accounts: { title: "Accounts", intro: "Every account, its role and its status.", steps: ["Tap an account to change status or role.", "Records are never deleted — accounts are deactivated or archived."] },
    roles: { title: "Roles & access", intro: "SproutSync has three fixed roles. Each one only sees the pages it needs.", steps: ["Read what each role does and which pages it sees.", "Use the map to follow how work passes between roles.", "To change someone's role, open their account — not this page."] },
    moderation: { title: "Listings & reports", intro: "Buyers can flag a store page that looks wrong. You decide what happens.", steps: ["Open a report to read it next to the store it's about.", "Pick the lightest fix that solves it: dismiss, warn, hide pending review or suspend.", "Hidden stores can be reinstated any time from 'All store pages'."] },
    support: { title: "Support inbox", intro: "Questions from growers and evaluators, plus appeals against moderation decisions.", steps: ["Start with requests that need a reply.", "Appeals show the buyer report and the decision next to the grower's message.", "Reply, reinstate the store or keep the decision — the user is notified either way."] },
    chambers: { title: "Chambers & devices", intro: "Every registered chamber, who runs it and whether its readings are arriving.", steps: ["Green means readings are arriving. Amber means they're late.", "Tap a chamber to see its conditions, parts and recent events.", "New chambers appear here when you approve a grower."] },
    batches: { title: "Batches across the network", intro: "Every tray of sprouts in every chamber, from planting to harvest.", steps: ["Filter by stage or grower.", "Tap a batch for its full record: seed, watering, harvest and quality check.", "Administrators can look but don't run batches — growers do."] },
    readings: { title: "Readings", intro: "What the sensors in a chamber are measuring right now and over the last day.", steps: ["Green means good, amber means take a look, red means act now.", "Tap a card for the 24-hour chart.", "A dash (—) means no reading arrived."] },
    alerts: { title: "Alerts across the network", intro: "Problems reported by any chamber and who is handling them.", steps: ["Red alerts need action now.", "'Being handled' means a grower pressed 'I'm on it'.", "Resolved alerts keep a note of what was done."] },
    config: { title: "Configuration", intro: "The growing recipe every new batch follows, plus sign-in security.", steps: ["Edit a draft — the recipe in use keeps running until you approve the new one.", "Changed fields are highlighted next to the value in use.", "Safety stops can be adjusted within limits but never turned off."] },
    services: { title: "Backups & services", intro: "The health of everything that keeps SproutSync running, and your backups.", steps: ["Follow the data from chamber to cloud.", "Download the permitted workspace records as a snapshot; this is not a database backup.", "Review service errors before retrying a failed check."] },
    audit: { title: "Audit trail", intro: "A permanent record of every important action and who did it.", steps: ["Filter by type or search for a name.", "Records can't be edited or deleted.", "Support requests and appeals are answered in the Support inbox."] },
    reports: { title: "Reports", intro: "Network-wide summaries you can download as spreadsheets.", steps: ["Pick a time period.", "Check the totals and the water chart.", "Download any report as a CSV file."] },
    evidence: { title: "Acceptance evidence", intro: "The tests the system must pass on real hardware before it's accepted.", steps: ["Each test shows what it checks and its current result.", "Results are added only after a real test.", "Review the test log before signing off."] },
  },
};

export const ROLE_INFO: Record<Role, { title: string; short: string; tagline: string; does: string[]; proof?: string }> = {
  operator: { title: "Operator", short: "Grower", tagline: "I grow sprouts in a SproutSync chamber.", does: ["See every tray's progress at a glance", "Get alerts when water runs low", "Record harvests and sell to local buyers"], proof: "Controller serial number" },
  evaluator: { title: "Evaluator", short: "Quality checker", tagline: "I check sprout quality for growers.", does: ["Get quality-check requests from growers", "Score samples with a simple guided form", "Publish fair ratings buyers can trust"], proof: "Accreditation or faculty ID" },
  admin: { title: "Administrator", short: "Admin", tagline: "I manage the SproutSync network.", does: ["Approve new growers and evaluators", "Keep listings honest and safe", "Watch the health of every chamber"] },
};
