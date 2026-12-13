import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  Bell,
  Sprout,
  LayoutDashboard,
  MoreHorizontal,
  Droplets,
  Cpu,
  ClipboardCheck,
  Settings,
  LogOut,
  RefreshCw,
  Plus,
  Printer,
  Download,
  Search,
  ChevronRight,
  CheckCircle2,
  X,
  Activity,
  Menu,
  ShieldCheck,
  HelpCircle,
  ChevronDown,
  ChevronUp,
  Star,
  LifeBuoy,
  Users,
  UserPlus,
  UserCheck,
  Clock,
  FileText,
  Key,
  Thermometer,
  Sun,
  Pencil,
  Trash2,
  AlertTriangle,
  Store,
  Shield,
  History,
} from "lucide-react";
import { apiFetch, supabase } from "../supabase";
import {
  emptyWorkspace,
  loadWorkspace,
  isOperator,
  isSuperAdmin,
  isStrictOperator,
  isEvaluator,
  hasActiveGrant,
  errorMessage,
  fetchAccounts,
  updateAccount,
  deleteAccount,
  grantDeviceSerial,
  assignEvaluator,
  fetchOperatorEvaluators,
  updateOperatorEvaluator,
  fetchAccessRequests,
  approveAccessRequest,
  declineAccessRequest,
  requestOperatorAccess,
  exportCsv,
  type Profile,
  type WorkspaceData,
  type Batch,
  type Alert,
  type Evaluation,
  type UserAccount,
  type Reading,
  type EvaluatorSummary,
  type AccessRequest,
} from "../data/workspace";
import { Logo, Btn, Modal, NotebookInspectIcon, Skeleton } from "./FormControls";
import { PersonalDetails } from "./PersonalDetails";
import { WaterUseChart, QualityGradeChart } from "./WorkspaceCharts";
import {TelemetryMetricCard, type TelemetryPoint} from "./TelemetryMetricCard";
import {IrrigationActuatorControls} from "./IrrigationActuatorControls";
import { CalendarDatePicker } from "./CalendarDatePicker";
import { mergeReadings, useLiveTelemetry } from "../data/liveTelemetry";
import { DeviceConnectionForm } from "./DeviceConnection";
import { WorkspaceNavigation } from "./WorkspaceNavigation";
import logoUrl from "../assets/logo.png";
import { BatchRatingPicker } from "./StarRating";
import { AdminOverview } from "./AdminOverview";
import { SystemStatus, controllerOff } from "./SystemStatus";
import { WorkspaceSearch, type SearchResult } from "./WorkspaceSearch";
import { SearchRecordDetails } from "./SearchRecordDetails";
import { ChamberOverview } from "./ChamberOverview";
import { RecordForm, localDateTime, type Field } from "./RecordForm";
import {aggregationLabel, deviceIsConnected} from "../data/deviceHealth";
import {measurement, ReadingSummary} from "./ReadingSummary";
import { RoleAccessGuide, StoreEditor, StoreModeration } from "./StoreManagement";
import { WorkspaceRecords } from "./WorkspaceRecords";

export function getRolePages(profile: Profile, hasGrant: boolean) {
  if (!["admin", "superadmin", "operator", "evaluator"].includes(profile.role) || (!hasGrant && !isSuperAdmin(profile))) {
    return [{ key: "home", title: profile.role === "operator" ? "Connect a device" : "Access Pending", icon: ShieldCheck }];
  }
  if (isSuperAdmin(profile)) {
    return [
      { key: "home", title: "Overview", icon: LayoutDashboard },
      { key: "accounts", title: "Accounts", icon: Users },
      { key: "approvals", title: "Approvals", icon: UserCheck },
      { key: "roles", title: "Roles & access", icon: Shield },
      { key: "moderation", title: "Listings & moderation", icon: Store },
      { key: "registry", title: "Chambers & devices", icon: Cpu },
      { key: "production", title: "Batches", icon: Sprout },
      { key: "readings", title: "Readings", icon: Activity },
      { key: "alerts", title: "Alerts", icon: Bell },
      { key: "audit", title: "Audit Log", icon: FileText },
      { key: "reports", title: "Reports", icon: Printer },
    ];
  }
  if (isStrictOperator(profile) || profile.role === "operator") {
    return [
      { key: "home", title: "Home", icon: LayoutDashboard },
      { key: "production", title: "My trays", icon: Sprout },
      { key: "irrigation", title: "Watering", icon: Droplets },
      { key: "readings", title: "Conditions", icon: Activity },
      { key: "alerts", title: "Alerts", icon: Bell },
      { key: "system", title: "Machine & repairs", icon: Settings },
      { key: "evaluations", title: "My evaluations", icon: ClipboardCheck },
      { key: "listing", title: "My store", icon: Store },
      { key: "reports", title: "Reports", icon: Printer },
      { key: "logs", title: "Activity history", icon: History },
    ];
  }
  // Evaluator: production and telemetry stay read-only and grant-scoped.
  return [
    { key: "home", title: "Home", icon: LayoutDashboard },
    { key: "production", title: "Batch evaluations", icon: ClipboardCheck },
    { key: "readings", title: "Conditions", icon: Activity },
    { key: "evidence", title: "Test checklist", icon: CheckCircle2 },
    { key: "reports", title: "Reports", icon: Printer },
  ];
}

const routeToPage: Record<string, string> = { overview: "home", batches: "production", irrigation: "irrigation", readings: "readings", alerts: "alerts", devices: "system", evaluations: "evaluations", listing: "listing", reports: "reports", logs: "logs", accounts: "accounts", approvals: "approvals", roles: "roles", moderation: "moderation", chambers: "registry", audit: "audit", evidence: "evidence", profile: "settings" };
const pageToRoute = Object.fromEntries(Object.entries(routeToPage).map(([route, page]) => [page, route]));
function requestedWorkspacePage() {
  const parts = window.location.pathname.split("/").filter(Boolean);
  if (!parts[1]) return "home";
  return routeToPage[parts[1]] ?? "denied";
}
const date = (value: string | null) =>
  value
    ? new Date(value).toLocaleString([], {
      dateStyle: "medium",
      timeStyle: "short",
    })
    : "Not set";

function printBrandedReport(
  title: string,
  subtitle: string,
  headers: string[],
  rows: (string | number | null | undefined)[][],
  options: { largeWatermark?: boolean; footer?: string } = {},
): boolean {
  const reportWindow = window.open("", "_blank");
  if (!reportWindow) return false;

  const escapeHtml = (value: string | number | null | undefined) =>
    String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  const generatedAt = new Date().toLocaleString();
  const watermarkSize = options.largeWatermark ? "560px" : "340px";
  const watermarkOpacity = options.largeWatermark ? ".1" : ".055";
  const footer =
    options.footer ??
    "Sensor values are reported by chamber equipment. This report is a read-only snapshot and does not modify recorded readings.";
  const tableRows = rows
    .map(
      (row) =>
        `<tr>${headers
          .map((_, index) => {
            const value = row[index];
            return `<td>${value === "" || value == null ? "Not recorded" : escapeHtml(value)}</td>`;
          })
          .join("")}</tr>`,
    )
    .join("");

  reportWindow.document.open();
  reportWindow.document.write(`<!doctype html>
    <html lang="en">
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <title>${escapeHtml(title)} · SproutSync</title>
        <style>
          @page { size: A4 landscape; margin: 14mm; }
          * { box-sizing: border-box; }
          body { margin: 0; color: #233b2e; font: 13px/1.5 Arial, sans-serif; }
          .report { position: relative; isolation: isolate; }
          .watermark { position: fixed; z-index: 0; top: 24%; left: 50%; width: ${watermarkSize}; height: ${watermarkSize}; max-width: 80vw; object-fit: contain; opacity: ${watermarkOpacity}; transform: translateX(-50%); pointer-events: none; }
          header, .summary, table, footer { position: relative; z-index: 1; }
          header { display: flex; align-items: center; gap: 14px; padding-bottom: 18px; border-bottom: 2px solid #dce8df; }
          header img { width: 52px; height: 52px; object-fit: contain; }
          .brand { color: #287346; font-size: 11px; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; }
          h1 { margin: 3px 0 0; font-size: 23px; line-height: 1.2; }
          .subtitle { margin: 5px 0 0; color: #617468; }
          .summary { display: flex; justify-content: space-between; gap: 16px; margin: 18px 0 10px; color: #63766a; font-size: 11px; }
          table { width: 100%; border-collapse: collapse; table-layout: auto; font-size: 10px; }
          thead { display: table-header-group; }
          th { padding: 9px 8px; background: #edf5ef; color: #345b40; text-align: left; font-size: 9px; text-transform: uppercase; letter-spacing: .04em; }
          td { padding: 8px; border-bottom: 1px solid #e5ece6; overflow-wrap: anywhere; }
          tr { break-inside: avoid; }
          tbody tr:nth-child(even) { background: #fafcfb; }
          footer { margin-top: 20px; padding-top: 10px; border-top: 1px solid #e1e9e3; color: #728277; font-size: 10px; }
          @media screen { body { padding: 28px; background: #f5f8f5; } .report { max-width: 1200px; margin: auto; padding: 30px; background: white; border: 1px solid #dce8df; border-radius: 16px; box-shadow: 0 12px 40px #183d2812; } }
        </style>
      </head>
      <body>
        <main class="report">
          <img class="watermark" src="${escapeHtml(logoUrl)}" alt="">
          <header>
            <img src="${escapeHtml(logoUrl)}" alt="SproutSync logo">
            <div>
              <div class="brand">SproutSync · Workspace report</div>
              <h1>${escapeHtml(title)}</h1>
              <p class="subtitle">${escapeHtml(subtitle)}</p>
            </div>
          </header>
          <div class="summary"><span>${rows.length} ${rows.length === 1 ? "reading" : "readings"}</span><span>Generated ${escapeHtml(generatedAt)}</span></div>
          <table>
            <thead><tr>${headers.map((header) => `<th>${escapeHtml(header)}</th>`).join("")}</tr></thead>
            <tbody>${tableRows}</tbody>
          </table>
          <footer>${escapeHtml(footer)}</footer>
        </main>
      </body>
    </html>`);
  reportWindow.document.close();
  reportWindow.focus();
  reportWindow.setTimeout(() => reportWindow.print(), 500);
  return true;
}
const stages = ["soaking", "rinsing", "growing", "ready", "harvested"];
function telemetryStatus(
  value: number | null | undefined,
  range: {min: number; max: number},
  stale: boolean,
  labels: {low: string; high: string; good: string},
  bounds: {minInclusive?: boolean; maxInclusive?: boolean} = {},
) {
  if (value == null || !Number.isFinite(value)) return {status: "No reading", statusTone: "empty" as const};
  const belowRange = value < range.min || (bounds.minInclusive === false && value === range.min);
  const aboveRange = value > range.max || (bounds.maxInclusive === false && value === range.max);
  const condition = belowRange ? labels.low : aboveRange ? labels.high : labels.good;
  if (stale) return {status: `Last known · ${condition}`, statusTone: "stale" as const};
  return {status: condition, statusTone: condition === labels.good ? "good" as const : "attention" as const};
}

type Dialog = {
  kind: string;
  batch?: Batch;
  alert?: Alert;
  evaluation?: Evaluation;
  account?: UserAccount;
  evaluator?: EvaluatorSummary;
  operator_id?: number;
  evaluator_id?: number;
  batch_id?: number;
  initial_rating?: number;
  searchResult?: SearchResult;
} | null;

export default function Workspace({
  profile,
  onProfile,
  onSignOut,
}: {
  profile: Profile;
  onProfile: (value: Profile) => void;
  onSignOut: () => Promise<void>;
}) {
  const superadmin = isSuperAdmin(profile);
  const strictOperator = isStrictOperator(profile);
  const evaluator = isEvaluator(profile);
  const operator = isOperator(profile);
  const roleLabel = superadmin
    ? "Administrator"
    : strictOperator
      ? "Operator"
      : "Evaluator";
  const [page, setPage] = useState(requestedWorkspacePage);
  const reduceMotion = useReducedMotion();
  const pageHeading = useRef<HTMLHeadingElement>(null);
  const focusPageHeading = useRef(false);
  useEffect(() => {
    if (!focusPageHeading.current) return;
    focusPageHeading.current = false;
    const frame = requestAnimationFrame(() => {
      pageHeading.current?.focus({ preventScroll: true });
      window.scrollTo({ top: 0, behavior: "instant" });
    });
    return () => cancelAnimationFrame(frame);
  }, [page]);
  const [menu, setMenu] = useState(false);
  const [accountMenu, setAccountMenu] = useState(false);
  const [data, setData] = useState<WorkspaceData>(emptyWorkspace);
  const live = useLiveTelemetry(profile.id, setData);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [updated, setUpdated] = useState<Date | null>(null);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState("");
  const dialogErrorRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (dialogError) dialogErrorRef.current?.focus(); }, [dialogError]);
  const [toast, setToast] = useState("");
  const [actuatorPendingDevice, setActuatorPendingDevice] = useState<number | null>(null);
  const requestActuatorControl = async (deviceId: number, action: "pump_on" | "pump_off" | "valve_on" | "valve_off" | "all_off") => {
    if (action === "pump_on" || action === "valve_on") {
      const target = action === "pump_on" ? "pump" : "valve";
      const safetyCheck = target === "pump"
        ? "Confirm the pump is primed and its water path is clear."
        : "Confirm the downstream water path is clear.";
      if (!window.confirm(`Turn the ${target} on? ${safetyCheck} It will stay on until you turn it off or the controller enters a safety shutdown. Losing the MQTT connection will not turn it off. There is no flow sensor to verify water movement.`)) return;
    }
    setActuatorPendingDevice(deviceId);
    try {
      const response = await apiFetch(`/api/v1/devices/${deviceId}/actuators`, {
        method: "POST",
        headers: {"Content-Type":"application/json"},
        body: JSON.stringify({action,request_id:crypto.randomUUID(),confirmed_safe:action === "pump_on" || action === "valve_on"}),
        signal: AbortSignal.timeout(5000),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(typeof result?.detail === "string" ? result.detail : "The irrigation command could not be sent.");
      setToast(typeof result?.detail === "string" ? result.detail : "Command published; waiting for the chamber's relay telemetry.");
    } catch (failure) {
      setToast(errorMessage(failure));
    } finally {
      setActuatorPendingDevice(null);
    }
  };
  const [showWelcome, setShowWelcome] = useState(
    () => sessionStorage.getItem(`sproutsync-welcome-v2-${profile.id}`) !== "seen",
  );
  const [query, setQuery] = useState("");
  const [batchFilter, setBatchFilter] = useState("all");
  const [batchMonth, setBatchMonth] = useState("");
  const [batchDate, setBatchDate] = useState("");
  const [accounts, setAccounts] = useState<UserAccount[]>([]);
  const [accountsError, setAccountsError] = useState("");
  const [operatorEvaluators, setOperatorEvaluators] = useState<EvaluatorSummary[]>([]);
  const [accessRequests, setAccessRequests] = useState<AccessRequest[]>([]);
  const [expandedOperatorId, setExpandedOperatorId] = useState<number | null>(null);
  const [accountSearchQuery, setAccountSearchQuery] = useState("");
  const [accountRoleFilter, setAccountRoleFilter] = useState("all");
  const [showSearchSuggestions, setShowSearchSuggestions] = useState(false);
  const [pendingOperatorEmail, setPendingOperatorEmail] = useState("");
  const [pendingSubmitted, setPendingSubmitted] = useState(false);
  const [evaluationQuery, setEvaluationQuery] = useState("");
  const [evaluationBatch, setEvaluationBatch] = useState("all");
  const [auditQuery, setAuditQuery] = useState("");
  const [selectedDevice, setSelectedDevice] = useState("all");
  const [lastAlertSeenAt, setLastAlertSeenAt] = useState<string | null>(null);
  const [preferences, setPreferences] = useState({
    alerts_enabled: true,
    harvest_enabled: true,
  });
  useEffect(() => {
    let active = true;
    supabase
      .from("notification_preferences")
      .select("alerts_enabled,harvest_enabled,last_alert_seen_at")
      .eq("user_id", profile.id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) setToast("Notification preferences could not be loaded.");
        else if (data) {setPreferences({alerts_enabled: data.alerts_enabled, harvest_enabled: data.harvest_enabled}); setLastAlertSeenAt(data.last_alert_seen_at);}
      });
    return () => {
      active = false;
    };
  }, [profile.id]);
  const pending = useRef<AbortController | null>(null);
  const accountRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!accountMenu) return;
    const outside = (event: PointerEvent) => {
      if (!accountRef.current?.contains(event.target as Node))
        setAccountMenu(false);
    };
    const keyboard = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setAccountMenu(false);
        accountRef.current
          ?.querySelector<HTMLButtonElement>(".account-trigger")
          ?.focus();
      }
      const items = Array.from(
        accountRef.current?.querySelectorAll<HTMLButtonElement>(
          '[role="menuitem"]',
        ) ?? [],
      );
      if (
        !["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key) ||
        !items.length
      )
        return;
      event.preventDefault();
      const current = items.indexOf(
        document.activeElement as HTMLButtonElement,
      );
      const index =
        event.key === "Home"
          ? 0
          : event.key === "End"
            ? items.length - 1
            : (current + (event.key === "ArrowUp" ? -1 : 1) + items.length) %
            items.length;
      items[index].focus();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", keyboard);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", keyboard);
    };
  }, [accountMenu]);
  const hasGrant = hasActiveGrant(profile, data);
  const nav = getRolePages(profile, hasGrant);

  const pageAllowed = nav.some((item) => item.key === page) || page === "settings";
  useEffect(() => {
    const sync = () => setPage(requestedWorkspacePage());
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);
  const reload = useCallback(async () => {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    setRefreshing(true);
    try {
      const next = await loadWorkspace(controller.signal);
      if (!controller.signal.aborted) {
        // A slower workspace request can finish after a live packet arrives.
        // Keep those packets while respecting the newly authorized device list.
        setData((current) => ({
          ...next,
          readings: mergeReadings(next.readings, current.readings).filter((reading) =>
            next.devices.some((device) => device.id === reading.device_id),
          ),
        }));
        setError("");
        setUpdated(new Date());
        if (superadmin) {
          try {
            const rows = await fetchAccounts();
            if (!controller.signal.aborted) { setAccounts(rows); setAccountsError(""); }
          } catch (e) {
            if (!controller.signal.aborted) setAccountsError(errorMessage(e));
          }
        }
        if (strictOperator) {
          try {
            const [evaluators, requests] = await Promise.all([fetchOperatorEvaluators(), fetchAccessRequests()]);
            if (!controller.signal.aborted) { setOperatorEvaluators(evaluators); setAccessRequests(requests); }
          } catch (e) {
            if (!controller.signal.aborted) setError(errorMessage(e));
          }
        }
      }
    } catch (error) {
      if (!controller.signal.aborted) setError(errorMessage(error));
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [superadmin, strictOperator]);
  useEffect(() => {
    void reload();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void reload();
    }, 30000);
    const resume = () => {
      if (document.visibilityState === "visible") void reload();
    };
    document.addEventListener("visibilitychange", resume);
    return () => {
      clearInterval(timer);
      pending.current?.abort();
      document.removeEventListener("visibilitychange", resume);
    };
  }, [reload]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 5000);
    return () => clearTimeout(timer);
  }, [toast]);
  function navigate(key: string) {
    focusPageHeading.current = key !== page;
    setPage(key);
    setMenu(false);
    setQuery("");
    if (key === "approvals") setAccountRoleFilter("pending");
    else if (key === "accounts") setAccountRoleFilter("all");
    const base = superadmin ? "/admin" : "/workspace";
    window.history.pushState({}, "", `${base}/${pageToRoute[key] ?? key}`);
  }
  function open(next: Dialog) {
    setDialogError("");
    setDialog(next);
  }
  function selectSearchResult(result: SearchResult) {
    if (result.kind === "action") {open({kind: result.destination}); return;}
    if (result.kind === "page") {
      if (result.destination === "help") open({kind: "help"});
      else navigate(result.destination);
      return;
    }
    if (result.kind === "account") {
      setAccountRoleFilter("all"); setAccountSearchQuery(String(result.payload.email)); navigate("accounts"); return;
    }
    if (result.kind === "batch") {
      const batch = result.payload as unknown as Batch;
      setData((current) => ({...current, batches: [batch, ...current.batches.filter((item) => item.id !== batch.id)]}));
      navigate("production"); open({kind: "batch-details", batch}); return;
    }
    if (result.kind === "device") {setSelectedDevice(String(result.record_id)); navigate("readings"); return;}
    if (result.kind === "alert") {navigate("alerts"); open({kind: "alert", alert: result.payload as unknown as Alert}); return;}
    if (nav.some((item) => item.key === result.destination)) navigate(result.destination);
    open({kind: "search-record", searchResult: result});
  }
  function close() {
    if (!busy) {
      setDialog(null);
      setDialogError("");
    }
  }
  async function mutate(
    action: () => PromiseLike<{ error: unknown }>,
    success: string | (() => string),
  ) {
    setBusy(true);
    setDialogError("");
    try {
      const { error } = await action();
      if (error) throw error;
      setDialog(null);
      setToast(typeof success === "function" ? success() : success);
      await reload();
    } catch (error) {
      setDialogError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  const activeAlerts = data.alerts.filter((a) => a.status !== "resolved");
  const recentStatusDevices = data.devices.filter((device) => deviceIsConnected(device,live.staleSeconds));
  const faultingDevices = recentStatusDevices.filter((device) => device.status === "fault");
  const deviceStatusDetail = `${data.devices.length} linked ${data.devices.length === 1 ? "device" : "devices"}${faultingDevices.length ? ` · ${faultingDevices.length} reporting ${faultingDevices.length === 1 ? "a sensor fault" : "sensor faults"}` : ""}`;
  const notificationAlerts = activeAlerts.filter((a) =>
    a.category === "harvest"
      ? preferences.harvest_enabled
      : preferences.alerts_enabled,
  );
  const unreadAlerts = notificationAlerts.filter((alert) => !lastAlertSeenAt || Date.parse(alert.created_at) > Date.parse(lastAlertSeenAt));
  async function markNotificationsRead() {
    setBusy(true); setDialogError("");
    const seenAt = notificationAlerts.reduce((latest, alert) => alert.created_at > latest ? alert.created_at : latest, lastAlertSeenAt ?? "1970-01-01T00:00:00Z");
    try {
      const {error} = await supabase.from("notification_preferences").upsert({user_id: profile.id, ...preferences, last_alert_seen_at: seenAt});
      if (error) throw error;
      setLastAlertSeenAt(seenAt); setToast("Notifications marked as read.");
    } catch (err) {setDialogError(errorMessage(err));}
    finally {setBusy(false);}
  }
  const batches = data.batches.filter((b) => {
    const matchesFilter =
      batchFilter === "all"
        ? true
        : batchFilter === "active"
          ? b.status === "active"
          : batchFilter === "archived"
            ? b.status === "archived"
            : batchFilter === "unrated"
              ? data.evaluations.every((e) => e.batch_id !== b.id)
              : b.stage === batchFilter;

    const matchesDate =
      (!batchMonth || b.started_at.slice(0, 7) === batchMonth) &&
      (!batchDate || b.started_at.startsWith(batchDate));

    const matchesQuery = `${b.code} ${b.seed_type} ${b.stage}`
      .toLowerCase()
      .includes(query.toLowerCase());

    return matchesFilter && matchesDate && matchesQuery;
  });

  const sortedBatches = [...batches].sort(
    (a, b) =>
      new Date(b.started_at).getTime() - new Date(a.started_at).getTime() ||
      b.id - a.id,
  );
  const deviceName = (id: number) =>
    data.devices.find((d) => d.id === id)?.name ?? `Device ${id}`;
  const batchName = (id: number | null) =>
    data.batches.find((b) => b.id === id)?.code ?? "All batches";
  const evaluationRows = data.evaluations.filter((evaluation) => {
    const code = batchName(evaluation.batch_id);
    return (
      (evaluationBatch === "all" ||
        evaluation.batch_id === Number(evaluationBatch)) &&
      `${code} ${evaluation.comments}`
        .toLowerCase()
        .includes(evaluationQuery.toLowerCase())
    );
  });
  const deviceReadings = data.readings.map((reading) => controllerOff(reading.sensor_status)
    ? {...reading, temperature_c: null, humidity_percent: null, water_level_percent: null, water_temperature_c: null, light_lux: null, wastewater_level_percent: null}
    : reading).filter(
    (r) => selectedDevice === "all" || r.device_id === Number(selectedDevice),
  );
  const telemetryExportHeaders = [
    "Chamber",
    "Aggregation",
    "Samples represented",
    "Air Temperature (°C)",
    "Humidity (%)",
    "Fresh Water (%)",
    "Water Temperature (°C)",
    "Light (lux)",
    "Wastewater (%)",
    "Recorded At (ISO 8601)",
  ];
  const telemetryExportRows = deviceReadings.map((reading) => [
    deviceName(reading.device_id),
    aggregationLabel(reading.aggregation),
    reading.sample_count ?? 1,
    reading.temperature_c ?? "",
    reading.humidity_percent ?? "",
    reading.water_level_percent ?? "",
    reading.water_temperature_c ?? "",
    reading.light_lux ?? "",
    reading.wastewater_level_percent ?? "",
    reading.recorded_at,
  ]);
  const newest = [
    ...deviceReadings.filter((reading) => !reading.aggregation || reading.aggregation === "raw"),
    ...live.liveTrail.filter((reading) => selectedDevice === "all" || reading.device_id === Number(selectedDevice)).filter((reading) => !reading.aggregation || reading.aggregation === "raw"),
    ...live.latestReadings.filter((reading) => selectedDevice === "all" || reading.device_id === Number(selectedDevice)).filter((reading) => !reading.aggregation || reading.aggregation === "raw"),
  ]
    .sort((a, b) => Date.parse(b.received_at ?? b.recorded_at) - Date.parse(a.received_at ?? a.recorded_at))[0];
  const currentReading = newest && controllerOff(newest.sensor_status) ? {...newest, temperature_c: null, humidity_percent: null, water_level_percent: null, water_temperature_c: null, light_lux: null, wastewater_level_percent: null} : newest;
  const readingDevice = data.devices.find((d) => d.id === currentReading?.device_id);
  const readingStale = Boolean(currentReading && (
    (readingDevice && !deviceIsConnected(readingDevice,live.staleSeconds)) ||
    Date.now() - Date.parse(currentReading.received_at ?? currentReading.recorded_at) > live.staleSeconds * 1000
  ));
  const readingTrend = (() => {
    if (!currentReading) return [];
    const candidates = [
      ...deviceReadings.filter((reading) => reading.device_id === currentReading.device_id && (!reading.aggregation || reading.aggregation === "raw")),
      ...live.liveTrail.filter((reading) => reading.device_id === currentReading.device_id && (!reading.aggregation || reading.aggregation === "raw")),
    ];
    const byTimestamp = new Map<number, Reading | (typeof live.liveTrail)[number]>();
    for (const candidate of candidates) {
      const timestamp = Date.parse(candidate.received_at ?? candidate.recorded_at);
      if (!Number.isFinite(timestamp)) continue;
      byTimestamp.set(timestamp, controllerOff(candidate.sensor_status)
        ? {...candidate, temperature_c: null, humidity_percent: null, water_level_percent: null, water_temperature_c: null, light_lux: null, wastewater_level_percent: null}
        : candidate);
    }
    if (!currentReading.aggregation || currentReading.aggregation === "raw") {
      const timestamp = Date.parse(currentReading.received_at ?? currentReading.recorded_at);
      if (Number.isFinite(timestamp)) byTimestamp.set(timestamp, currentReading);
    }
    return [...byTimestamp.values()]
      .sort((a,b) => Date.parse(a.received_at ?? a.recorded_at)-Date.parse(b.received_at ?? b.recorded_at))
      .slice(-1000);
  })();
  const readingTrendPoints = (metric: "temperature_c" | "humidity_percent" | "water_level_percent" | "water_temperature_c" | "light_lux" | "wastewater_level_percent"): TelemetryPoint[] =>
    readingTrend.map((reading) => ({value: reading[metric], timestamp: reading.received_at ?? reading.recorded_at}));
  const readingMetricStatus = (
    value: number | null | undefined,
    min: number,
    max: number,
    labels: {low: string; high: string; good: string},
    bounds?: {minInclusive?: boolean; maxInclusive?: boolean},
  ) => telemetryStatus(value,{min,max},readingStale,labels,bounds);
  const irrigationTelemetry = data.devices.filter((device) => !device.is_demo).map((device) => {
    const rows = [
      ...data.readings.filter((reading) => reading.device_id === device.id),
      ...live.liveTrail.filter((reading) => reading.device_id === device.id),
      ...live.latestReadings.filter((reading) => reading.device_id === device.id),
    ].filter((reading) => !reading.aggregation || reading.aggregation === "raw");
    const byTimestamp = new Map<number, Reading | (typeof live.liveTrail)[number]>();
    for (const reading of rows) {
      const timestamp = Date.parse(reading.received_at ?? reading.recorded_at);
      if (Number.isFinite(timestamp)) byTimestamp.set(timestamp,reading);
    }
    const samples = [...byTimestamp.entries()].sort(([left],[right]) => left-right).map(([,reading]) =>
      controllerOff(reading.sensor_status)
        ? {...reading,water_level_percent:null,wastewater_level_percent:null}
        : reading,
    );
    const latest = samples[samples.length-1];
    const lastPacketAt = latest?.received_at ?? latest?.recorded_at;
    const packetTimestamp = Date.parse(lastPacketAt ?? "");
    const stale = !latest || !Number.isFinite(packetTimestamp) || !deviceIsConnected(device,live.staleSeconds) || Date.now()-packetTimestamp > live.staleSeconds*1000;
    const pointsFor = (metric: "water_level_percent" | "wastewater_level_percent"): TelemetryPoint[] =>
      samples.slice(-1000).map((reading) => ({value:reading[metric],timestamp:reading.received_at ?? reading.recorded_at}));
    const statusFor = (value: number | null | undefined, min: number, max: number, labels: {low:string;high:string;good:string}, bounds?: {minInclusive?:boolean;maxInclusive?:boolean}) =>
      telemetryStatus(value,{min,max},stale,labels,bounds);
    return {device,latest,lastPacketAt,stale,pointsFor,statusFor};
  });
  const readingNotice = !currentReading ? "No reading yet. Connect a chamber to start monitoring."
    : controllerOff(currentReading.sensor_status) ? "Controller off. Measurements are unavailable until the chamber resumes reporting."
    : readingStale ? "Last known reading. The chamber has not supplied fresh data. Check its power and connection."
    : currentReading.sd_ok === false ? "The chamber is connected, but its SD card reports an error. Sensor measurements below remain available."
    : !["NONE", "OK", "NORMAL"].includes(currentReading.sensor_status ?? "NONE") ? `The chamber reports ${currentReading.sensor_status}. Unavailable measurements appear as a dash.` : "";
  const initials = (profile.first_name || profile.display_name || profile.email)
    .trim()
    .split(/\s+/)
    .map((value) => value[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  const rawWelcomeName = (profile.first_name?.trim() || profile.display_name?.trim() || profile.email.split("@")[0]).split(",").pop()!.trim();
  const welcomeName = rawWelcomeName === rawWelcomeName.toLocaleUpperCase()
    ? rawWelcomeName.toLocaleLowerCase().replace(/\b\p{L}/gu, (letter) => letter.toLocaleUpperCase())
    : rawWelcomeName;
  const nextSchedule = data.schedules
    .filter((s) => s.enabled && new Date(s.next_run_at) > new Date())
    .sort((a, b) => a.next_run_at.localeCompare(b.next_run_at))[0];
  const totalLitres =
    data.watering.reduce((total, event) => total + event.volume_ml, 0) / 1000;
  const title =
    nav.find((item) => item.key === page)?.title ??
    (page === "settings" ? "Profile & settings" : "Overview");
  const PageIcon = nav.find((item) => item.key === page)?.icon ?? LayoutDashboard;
  const table = (headings: string[], rows: ReactNode[][], empty: string) => (
    <DataTable headings={headings} rows={rows} empty={empty} />
  );
  const batchTable = (rows: Batch[]) =>
    table(
      [
        "Batch",
        "Owner",
        "Crop",
        "Stage",
        "Status",
        "Quality Rating",
        "Target harvest",
        "Actions",
      ],
      rows.map((b) => {
        const batchEvaluations = data.evaluations.filter(
          (e) => e.batch_id === b.id,
        );
        const avgRating = batchEvaluations.length
          ? Math.round(
            batchEvaluations.reduce((acc, cur) => acc + cur.rating, 0) /
            batchEvaluations.length,
          )
          : null;

        return [
          <span key="code"><strong>{b.code}</strong>{b.is_demo && <small className="sample-record-label">Sample</small>}</span>,
          `Operator #${b.owner_id}`,
          b.seed_type,
          <button
            key="stage"
            className="table-link"
            onClick={() => open({ kind: "batch-details", batch: b })}
            aria-label={`${operator ? "Update" : "View"} ${b.code} stage: ${b.stage}`}
          >
            <Status value={b.stage} />
          </button>,
          <Status key="status" value={b.status} />,
          <span key="rating" className="batch-rating-cell">
            {evaluator ? <BatchRatingPicker batch={b.code} value={avgRating ?? 0}
              onSelect={(rating) => open({ kind: "evaluation", batch_id: b.id, initial_rating: rating })} />
              : avgRating !== null ? <Rating value={avgRating} /> : <span className="text-xs text-muted-foreground">Unrated</span>}
            {batchEvaluations.length > 0 && <small>{batchEvaluations.length} {batchEvaluations.length === 1 ? "review" : "reviews"}</small>}
          </span>,
          date(b.target_harvest_at),
          <button
            key="action"
            type="button"
            className="icon-action-btn"
            onClick={() => open({ kind: "batch-details", batch: b })}
            aria-label={`In-depth batch details for ${b.code}`}
            title={`Inspect ${b.code} in depth (readings, watering, evidence & evaluation)`}
          >
            <NotebookInspectIcon size={18} />
            <span className="sr-only">Inspect {b.code} in depth</span>
          </button>,
        ];
      }),
      operator
        ? "No batches yet. Create your first batch to start tracking."
        : "No batches have been shared with your account yet.",
    );

  return (
    <div className="app-workspace">
      <a href="#workspace-main" className="skip-link">
        Skip to content
      </a>
      <aside className="app-sidebar">
        <a href={superadmin ? "/superadmin" : strictOperator ? "/operator" : "/dashboard"} className="app-brand">
          <Logo className="h-16 w-16" />
          <span>SproutSync</span>
        </a>
        <p className="sidebar-caption">
          {roleLabel} workspace
        </p>
        <WorkspaceNavigation items={nav} page={page} alertCount={activeAlerts.length} onNavigate={navigate} surface="sidebar" />
      </aside>
      <div className="app-body">
        <header className="app-topbar">
          <button
            className="icon-button lg:hidden"
            onClick={() => setMenu(true)}
            aria-label="Open navigation"
            aria-expanded={menu}
            aria-haspopup="dialog"
          >
            <Menu size={22} />
          </button>
          <div className="topbar-page-title">
            <p className="text-xs text-muted-foreground">Workspace / {title}</p>
            <div className="topbar-page-heading">
              <span className="topbar-page-icon" aria-hidden="true"><PageIcon size={19} /></span>
              <h1 ref={pageHeading} tabIndex={-1} className="workspace-page-heading text-lg font-bold">{title}</h1>
            </div>
          </div>
          <WorkspaceSearch key={profile.id} pages={[...nav, {key: "settings", title: "Profile & settings"}, {key: "help", title: "Help & role guide"}]} actions={strictOperator ? [
            {key: "device", title: "Add device", keywords: "connect chamber register ESP32"},
            ...(hasGrant ? [
              {key: "batch-create", title: "Create batch", keywords: "add new production crop"},
              {key: "schedule", title: "Add irrigation plan", keywords: "schedule water rinse"},
              {key: "maintenance", title: "Record maintenance", keywords: "add new equipment service note"},
              {key: "incident-report", title: "Report current situation", keywords: "issue problem incident fault"},
            ] : []),
          ] : evaluator && data.batches.length ? [{key: "evaluation", title: "Evaluate batch", keywords: "assessment rate rating review stars"}] : []} accounts={superadmin ? accounts : []} onSelect={selectSearchResult} allowRecords={hasGrant} />
          <div className="topbar-actions ml-auto flex items-center gap-2">
                  <SystemStatus devices={data.devices} latest={live.latestReadings} mqtt={live.mqtt} error={live.error} retry={live.retry} staleSeconds={live.staleSeconds} transport={live.transport} />
            <button
              className="icon-button relative"
              title="Notifications"
              aria-label={`Notifications, ${unreadAlerts.length} unread alerts`}
              onClick={() => open({ kind: "notifications" })}
            >
              <Bell size={20} />
              {unreadAlerts.length > 0 && (
                <span className="notification-dot" />
              )}
            </button>
            <div className="account-menu" ref={accountRef}>
              <button
                className="account-trigger"
                aria-label="Account menu"
                aria-expanded={accountMenu}
                aria-haspopup="menu"
                onClick={() => setAccountMenu((value) => !value)}
              >
                <span className="avatar">
                  {profile.avatar_url ? (
                    <img
                      src={profile.avatar_url}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="h-full w-full rounded-full object-cover"
                    />
                  ) : (
                    initials
                  )}
                </span>
                <span className="account-trigger-copy">
                  <strong>{profile.display_name || profile.email}</strong>
                  <small>{roleLabel}</small>
                </span>
                <ChevronDown size={16} />
              </button>
              {accountMenu && (
                <div className="account-dropdown" role="menu">
                  <div className="account-dropdown-heading">
                    <span className="avatar">
                      {profile.avatar_url ? (
                        <img
                          src={profile.avatar_url}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="h-full w-full rounded-full object-cover"
                        />
                      ) : (
                        initials
                      )}
                    </span>
                    <div>
                      <strong>{profile.display_name || profile.email}</strong>
                      <small>
                        {roleLabel} account
                      </small>
                    </div>
                  </div>
                  <button
                    role="menuitem"
                    onClick={() => {
                      setAccountMenu(false);
                      navigate("settings");
                    }}
                  >
                    <Settings size={17} />
                    Profile & settings
                  </button>
                  <button
                    role="menuitem"
                    onClick={() => {
                      setAccountMenu(false);
                      open({ kind: "help" });
                    }}
                  >
                    <HelpCircle size={17} />
                    Help & FAQ
                  </button>
                  <div className="account-dropdown-divider" />
                  <button
                    role="menuitem"
                    className="danger"
                    onClick={() => {
                      setAccountMenu(false);
                      open({ kind: "signout" });
                    }}
                  >
                    <LogOut size={17} />
                    Sign out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>
        <main id="workspace-main" className="app-content" tabIndex={-1}>
          <div className="sync-bar">
            <span>
              {refreshing
                ? "Refreshing records…"
                : updated
                  ? `Updated ${updated.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
                  : "Connecting…"}
            </span>
            <button
              disabled={refreshing}
              onClick={() => void reload()}
              className="table-link"
            >
              <RefreshCw
                size={14}
                className={refreshing ? "animate-spin" : ""}
              />
              Refresh
            </button>
          </div>
          {data.batches.some((batch) => batch.is_demo) && <div className="sample-data-banner" role="note"><Sprout size={18} /><span><strong>Sample records are included.</strong> DEMO batches, watering history, and schedules are for demonstration. They do not indicate live sensor data or executed pump commands.</span></div>}
          {error && (
            <div role="alert" className="feedback-error mb-5">
              {error}
              {updated && " Previously loaded records are shown below."}
            </div>
          )}
          {loading ? <Skeleton /> : (
            <motion.div
              key={page}
              initial={reduceMotion ? false : { opacity: 0, y: 10, filter: "blur(3px)" }}
              animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
              transition={{ duration: reduceMotion ? 0 : 0.24, ease: [0.22, 1, 0.36, 1] }}
              className="workspace-page space-y-6"
            >
              {!pageAllowed && <section className="surface"><ShieldCheck size={32} /><h2 className="mt-4 text-xl font-bold">This page isn’t available for your role</h2><p className="public-note my-4">Your approved role and workspace grants determine which pages you can open.</p><Btn onClick={() => navigate("home")}>Back to home</Btn></section>}
              {pageAllowed && <>
              {pageAllowed && page === "listing" && strictOperator && <StoreEditor />}
              {pageAllowed && page === "moderation" && superadmin && <StoreModeration />}
              {pageAllowed && page === "roles" && superadmin && <RoleAccessGuide />}
              {pageAllowed && ["reports", "logs", "evaluations"].includes(page) && <WorkspaceRecords page={page} data={data} profile={profile} />}
              {pageAllowed && page === "registry" && superadmin && <section className="surface"><SectionTitle title="Chambers & devices" subtitle="Fleet registry and last recorded connection. Equipment actions belong to the owning grower." />{table(["Chamber", "Owner", "Serial", "Status", "Last seen"], data.devices.map((device) => [device.name, `Operator #${device.owner_id}`, device.serial_number, device.status, date(device.last_seen_at)]), "No chambers registered yet.")}</section>}
              {page === "home" && (hasGrant || superadmin) && showWelcome && (
                <section className="welcome-panel" aria-labelledby="workspace-welcome-title">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-widest text-emerald-200">
                      {superadmin ? "Your administration workspace" : operator ? "Your growing space" : "Your evaluation space"}
                    </p>
                    <h2 id="workspace-welcome-title">Welcome back, {welcomeName || "there"}.</h2>
                    <p>
                      {superadmin ? "Manage accounts, provision chambers, and review fleet activity." : operator
                        ? "A clear view of your batches, chamber, and daily operations."
                        : "Review shared batches, inspect evidence, and submit your assessment."}
                    </p>
                    {data.batches.some((b) => b.is_demo) && (
                      <span className="preview-label">
                        Sample records · Saved in your workspace
                      </span>
                    )}
                  </div>
                  <Sprout className="welcome-leaf" size={88} aria-hidden="true" />
                  <button
                    type="button"
                    className="welcome-dismiss"
                    aria-label="Dismiss welcome message"
                    onClick={() => { sessionStorage.setItem(`sproutsync-welcome-v2-${profile.id}`, "seen"); setShowWelcome(false); }}
                  >
                    <X size={17} aria-hidden="true" />
                  </button>
                </section>
              )}
              {page === "home" && (profile.role === "pending" || (!hasGrant && !superadmin)) ? (
                profile.role === "pending" ? (
                  <div className="surface text-center py-12 px-6 max-w-lg mx-auto space-y-5 my-8">
                    <div className="mx-auto w-16 h-16 rounded-2xl flex items-center justify-center bg-amber-500/10 text-amber-600">
                      <Clock size={36} />
                    </div>
                    <div>
                      <h2 className="text-2xl font-bold text-foreground">Access Pending</h2>
                      <p className="text-sm text-muted-foreground mt-2 leading-relaxed">
                        Welcome, <strong>{profile.display_name || profile.email}</strong>. Your account is awaiting an Operator assignment. Enter your designated Chamber Operator&apos;s email address below to request evaluator access.
                      </p>
                    </div>
                    {pendingSubmitted ? (
                      <div className="p-4 rounded-xl bg-emerald-500/10 text-emerald-700 text-sm font-medium">
                        Your access request has been submitted to your Operator. Please wait for their approval.
                      </div>
                    ) : (
                      <form
                        className="space-y-3 text-left"
                        onSubmit={async (e) => {
                          e.preventDefault();
                          if (!pendingOperatorEmail.trim()) return;
                          setBusy(true);
                          try {
                            await requestOperatorAccess(pendingOperatorEmail.trim());
                            setPendingSubmitted(true);
                            setToast("Access request submitted to Operator.");
                          } catch (err) {
                            setToast(errorMessage(err));
                          } finally {
                            setBusy(false);
                          }
                        }}
                      >
                        <label className="block text-xs font-semibold text-foreground">
                          Operator Email Address
                        </label>
                        <input
                          type="email"
                          required
                          placeholder="operator@farm.com"
                          value={pendingOperatorEmail}
                          onChange={(e) => setPendingOperatorEmail(e.target.value)}
                          className="w-full px-3 py-2 text-sm rounded-xl border border-border bg-background focus:ring-2 focus:ring-primary/40 focus:outline-none"
                        />
                        <Btn type="submit" disabled={busy} className="w-full justify-center">
                          {busy ? <RefreshCw className="animate-spin" size={16} /> : <UserCheck size={16} />}
                          Submit Access Request
                        </Btn>
                      </form>
                    )}
                    <div className="pt-4 border-t border-border flex items-center justify-between text-xs text-muted-foreground">
                      <span>Signed in as {profile.email}</span>
                      <Btn variant="outline" size="sm" onClick={() => open({ kind: "signout" })}>
                        <LogOut size={14} /> Sign out
                      </Btn>
                    </div>
                  </div>
                ) : (
                  <div className="surface text-center py-12 px-6 max-w-xl mx-auto space-y-4 my-6">
                    <div
                      className={`mx-auto w-14 h-14 rounded-2xl flex items-center justify-center ${evaluator
                          ? "bg-amber-500/10 text-amber-600"
                          : "bg-emerald-500/10 text-emerald-600"
                        }`}
                    >
                      {evaluator ? <ShieldCheck size={32} /> : <Cpu size={32} />}
                    </div>
                    <h2 className="text-xl font-bold text-foreground">
                      {evaluator
                        ? "Waiting for Operator Access Grant"
                        : "Connect your ESP32"}
                    </h2>
                    <p className="text-sm text-muted-foreground leading-relaxed">
                      {evaluator ? (
                        <>
                          You are signed in as an <strong>Evaluator</strong> (
                          <span className="text-foreground">{profile.email}</span>
                          ). An authorized chamber operator must grant your
                          account email address before you can inspect production
                          batches, view chamber sensors, or submit quality
                          evaluations.
                        </>
                      ) : (
                        <>
                          You are registered as an <strong>Operator</strong> (
                          <span className="text-foreground">{profile.email}</span>
                          ). Add a nearby SproutSync ESP32 using Wi-Fi or Bluetooth
                          to connect your first chamber.
                        </>
                      )}
                    </p>
                    <div className="p-4 bg-secondary/50 rounded-xl text-xs text-muted-foreground text-left space-y-2">
                      <p className="font-semibold text-foreground">
                        Next steps for activation:
                      </p>
                      {evaluator ? (
                        <>
                          <p>
                            1. Contact your SproutSync Chamber Operator or
                            Facility Manager.
                          </p>
                          <p>
                            2. Ask them to approve your request under <em>Chamber & Access → Pending requests</em>.
                          </p>
                          <p>
                            3. Click <strong>Check Grant Status</strong> once
                            granted.
                          </p>
                        </>
                      ) : (
                        <>
                          <p>
                            1. Power on the ESP32 with SproutSync discovery firmware.
                          </p>
                          <p>
                            2. Connect it to the same Wi-Fi network as this local server,
                            or enable Bluetooth on this computer.
                          </p>
                          <p>
                            3. Select <strong>Add device</strong>, choose the detected board,
                            and wait for live sensor data.
                          </p>
                        </>
                      )}
                    </div>
                    <div className="flex items-center justify-center gap-3">
                      {!evaluator && <Btn onClick={() => open({ kind: "device" })}><Plus size={16} /> Add device</Btn>}
                      <Btn
                        variant="outline"
                        disabled={refreshing}
                        onClick={() => void reload()}
                      >
                        <RefreshCw
                          size={14}
                          className={refreshing ? "animate-spin" : ""}
                        />
                        {evaluator
                          ? "Check Grant Status"
                          : "Check Equipment Status"}
                      </Btn>
                      <Btn variant="outline" onClick={() => open({ kind: "signout" })}>
                        <LogOut size={14} /> Sign out
                      </Btn>
                    </div>
                  </div>
                )
              ) : page === "home" && superadmin ? (
                <AdminOverview name={welcomeName} data={data} accounts={accounts} accountsError={accountsError}
                  onAccounts={(role = "all") => { setAccountRoleFilter(role); navigate("accounts"); }}
                  onGrant={() => open({ kind: "superadmin-grant-serial" })} onNavigate={navigate} />
              ) : page === "home" && (
                <>
                  <details className="workspace-guide"><summary><HelpCircle size={16} /> How this workspace works</summary>
                  <section className="role-brief" aria-labelledby="role-scope-title">
                    <span className="role-brief-icon" aria-hidden="true">
                      <ShieldCheck size={22} />
                    </span>
                    <div>
                      <p className="role-kicker">
                        {superadmin
                          ? "Superadmin scope"
                          : strictOperator
                            ? "Operator scope"
                            : "Evaluator scope"}
                      </p>
                      <h2 id="role-scope-title">
                        {superadmin
                          ? "Provision accounts, roles and hardware serial ID grants"
                          : strictOperator
                            ? "Run production; keep machine evidence intact"
                            : "Review evidence independently; never rewrite machine data"}
                      </h2>
                      <p>
                        {superadmin
                          ? "Manage all user accounts (names, emails, roles) and grant hardware serial IDs to operators. Oversee full fleet telemetry, alerts, and immutable audit logs."
                          : strictOperator
                            ? "Create and update batches, schedules, alerts, maintenance, and evaluator access. The chamber controller remains responsible for live sensing and safety interlocks."
                            : "Inspect only the batches shared with you by authorized operators and submit your independent evaluation. If your observation conflicts with a sensor reading, document the discrepancy—all records remain traceable."}
                      </p>
                    </div>
                  </section>
                  <section className="surface">
                    <SectionTitle
                      title="How a record is tracked"
                      subtitle="One traceable path from production through review—click any step to jump to its records."
                    />
                    <ol className="tracking-map">
                      {[
                        [
                          "1",
                          "Batch",
                          "Owner, crop, dates and stage",
                          () => navigate("production"),
                          "Batch records",
                        ],
                        [
                          "2",
                          "Sensors & alerts",
                          "Machine readings and current problems",
                          () => navigate("readings"),
                          "Sensor readings",
                        ],
                        [
                          "3",
                          "Evidence",
                          "Checks, notes and maintenance",
                          () => navigate(evaluator ? "evidence" : "irrigation"),
                          evaluator ? "Evidence checks" : "Irrigation & Water",
                        ],
                        [
                          "4",
                          "Evaluation",
                          "Independent human rating",
                          () => navigate("production"),
                          "Batch evaluations",
                        ],
                        [
                          "5",
                          "Activity log",
                          "Who changed what and when",
                          () => navigate(superadmin ? "audit" : "system"),
                          superadmin ? "Audit Log" : "Chamber & Access",
                        ],
                      ].map(
                        (
                          [step, name, detail, onStepClick, targetLabel],
                          index,
                          items,
                        ) => (
                          <li key={step as string}>
                            <button
                              type="button"
                              onClick={onStepClick as () => void}
                              className="tracking-step-btn"
                              aria-label={`Step ${step}: ${name} (${detail}). Click to jump to ${targetLabel}.`}
                            >
                              <span className="step-num">{step as string}</span>
                              <div>
                                <strong>{name as string}</strong>
                                <small>{detail as string}</small>
                              </div>
                            </button>
                            {index < items.length - 1 && (
                              <ChevronRight size={18} aria-hidden="true" />
                            )}
                          </li>
                        ),
                      )}
                    </ol>
                  </section>
                  </details>
                  {evaluator && (
                    <>
                      <div className="summary-grid">
                        <Metric
                          icon={<ClipboardCheck />}
                          label="Batches needing review"
                          value={String(
                            data.batches.filter((b) =>
                              data.evaluations.every(
                                (e) => e.batch_id !== b.id,
                              ),
                            ).length,
                          )}
                          detail="Pending evaluator rating"
                          onClick={() => {
                            setBatchFilter("unrated");
                            navigate("production");
                          }}
                          targetLabel="Batch Evaluations"
                        />
                        <Metric
                          icon={<Sprout />}
                          label="Batches ready for harvest"
                          value={String(
                            data.batches.filter((b) => b.stage === "ready")
                              .length,
                          )}
                          detail="Ready for harvest review"
                          onClick={() => {
                            setBatchFilter("ready");
                            navigate("production");
                          }}
                          targetLabel="Batch Evaluations"
                        />
                        <Metric
                          icon={<Cpu />}
                          label="Shared chamber connections"
                          value={
                            data.devices.length
                              ? `${recentStatusDevices.length} / ${data.devices.filter((device) => !device.is_demo).length} connected`
                              : "No chambers"
                          }
                          detail="Monitored growth chambers"
                          onClick={() => navigate("readings")}
                          targetLabel="Readings"
                        />
                        <Metric
                          icon={<Bell />}
                          label="Open alerts"
                          value={String(activeAlerts.length)}
                          detail="Awaiting review"
                          onClick={() => navigate("alerts")}
                          targetLabel="Alerts"
                        />
                      </div>
                      <section className="surface mt-5">
                        <SectionTitle
                          title="Quality Grade Distribution & Visual Rubric"
                          subtitle="Standardized 5-tier evaluation breakdown and sprout inspection criteria."
                        />
                        <QualityGradeChart evaluations={data.evaluations} />
                      </section>
                    </>
                  )}


                  {!evaluator && !superadmin && (
                    <div className="summary-grid">
                      <Metric
                        icon={<Cpu />}
                        label="Chamber connections"
                        value={
                          data.devices.length
                            ? `${recentStatusDevices.length} connected`
                            : "No devices"
                        }
                        detail={deviceStatusDetail}
                        onClick={() => navigate("readings")}
                        targetLabel="Readings"
                      />
                      <Metric
                        icon={<ClipboardCheck />}
                        label="Batches ready / review"
                        value={String(
                          data.batches.filter((b) => b.stage === "ready")
                            .length,
                        )}
                        detail="Ready for harvest & check"
                        onClick={() => {
                          setBatchFilter("ready");
                          navigate("production");
                        }}
                        targetLabel="Batch Production"
                      />
                      <Metric
                        icon={<Sprout />}
                        label="Active batches"
                        value={String(
                          data.batches.filter((b) => b.status === "active")
                            .length,
                        )}
                        detail="Current production"
                        onClick={() => {
                          setBatchFilter("active");
                          navigate("production");
                        }}
                        targetLabel="Batch Production"
                      />
                      <Metric
                        icon={<Bell />}
                        label="Open alerts"
                        value={String(activeAlerts.length)}
                        detail="Awaiting resolution"
                        onClick={() => navigate("alerts")}
                        targetLabel="Alerts"
                      />
                    </div>
                  )}
                  <ChamberOverview devices={data.devices} readings={data.readings} latest={live.latestReadings} mqtt={live.mqtt} error={live.error} staleSeconds={live.staleSeconds} onOpen={(id) => {setSelectedDevice(String(id)); navigate("readings");}} />
                  <div className="space-y-5">
                    <section className="surface">
                      <SectionTitle title="Next irrigation" />
                      <p className="text-2xl font-bold">
                        {nextSchedule
                          ? date(nextSchedule.next_run_at)
                          : "No upcoming run"}
                      </p>
                      <p className="mt-2 text-sm text-muted-foreground">
                        {nextSchedule
                          ? `${deviceName(nextSchedule.device_id)} · ${nextSchedule.duration_seconds} seconds`
                          : "Your configured irrigation schedule will appear here."}
                      </p>
                      <button
                        className="table-link mt-5"
                        onClick={() => navigate("irrigation")}
                      >
                        View irrigation <ChevronRight size={15} />
                      </button>
                    </section>
                  </div>
                  <section className="surface">
                    <SectionTitle
                      title="Recent batches"
                      action={
                        <Btn
                          variant="ghost"
                          onClick={() => navigate("production")}
                        >
                          View all
                        </Btn>
                      }
                    />
                    {batchTable(data.batches.slice(0, 5))}
                  </section>
                </>
              )}
              {page === "production" && (
                <section className="surface">
                  <SectionTitle
                    title={
                      evaluator ? "Batch evaluations" : "Production batches"
                    }
                    subtitle={
                      evaluator
                        ? "Inspect production batches, view machine conditions, and record human quality ratings."
                        : "Track every batch from soaking to harvest."
                    }
                    action={
                      operator && (
                        <Btn onClick={() => open({ kind: "batch-create" })}>
                          <Plus size={16} />
                          New batch
                        </Btn>
                      )
                    }
                  />
                  <div className="table-toolbar">
                    <label className="search-field">
                      <Search size={17} />
                      <input
                        aria-label="Search batches"
                        placeholder="Search code, crop, stage…"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                      />
                    </label>
                    <select
                      className="filter-select"
                      aria-label="Batch status and stage filter"
                      value={batchFilter}
                      onChange={(e) => setBatchFilter(e.target.value)}
                    >
                      <option value="all">All stages & statuses</option>
                      <option value="active">Active batches</option>
                      <option value="ready">Ready for review / harvest</option>
                      <option value="soaking">Soaking</option>
                      <option value="growing">Growing</option>
                      <option value="harvested">Harvested</option>
                      {evaluator && <option value="unrated">Unrated by me</option>}
                      <option value="archived">Archived</option>
                    </select>
                    <CalendarDatePicker
                      value={batchDate}
                      onChange={setBatchDate}
                      placeholder="Filter start date"
                    />
                  </div>
                  {(query || batchFilter !== "all" || batchDate || batchMonth) && (
                    <div className="filter-summary" role="status">
                      <span>
                        {sortedBatches.length} matching batch
                        {sortedBatches.length === 1 ? "" : "es"} (Newest first)
                      </span>
                      <button
                        className="table-link"
                        onClick={() => {
                          setQuery("");
                          setBatchFilter("all");
                          setBatchDate("");
                          setBatchMonth("");
                        }}
                      >
                        Clear filters
                      </button>
                    </div>
                  )}
                  {batchTable(sortedBatches)}
                </section>
              )}
              {page === "readings" && (
                <div className="space-y-6">
                  <section className="surface">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
                      <div>
                        <h2 className="text-xl font-bold text-foreground">
                          Readings & Chamber Telemetry
                        </h2>
                        <p className="text-sm text-muted-foreground">
                          Live telemetry and historical conditions across granted chambers.
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        {operator && <Btn onClick={() => open({ kind: "device" })}><Plus size={16} /> Add device</Btn>}
                        <label className="text-xs font-semibold text-muted-foreground flex items-center gap-2">
                          <span>Chamber:</span>
                          <select
                            className="filter-select"
                            value={selectedDevice}
                            onChange={(e) => setSelectedDevice(e.target.value)}
                            aria-label="Filter readings by chamber"
                          >
                            <option value="all">
                              All chambers ({data.devices.length})
                            </option>
                            {data.devices.map((d) => (
                              <option key={d.id} value={d.id}>
                                {d.name} ({d.serial_number})
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>
                    </div>

                    {readingNotice && <p className="reading-notice" role="status"><AlertTriangle size={16} />{readingNotice}</p>}
                    <p className="telemetry-storage-note telemetry-compact-help"><span className="irrigation-help-tooltip" tabIndex={0} title="Live readings refresh every 2 seconds. History stores 5-minute averages in normal conditions and 1-minute averages during faults."><HelpCircle size={15} aria-hidden="true" /></span><span>Live readings</span></p>
                    <div className="telemetry-metric-grid">
                      <TelemetryMetricCard
                        label="Air Temperature" value={currentReading?.temperature_c} unit="°C" color="#10b981" icon={<Thermometer size={17} />}
                        {...readingMetricStatus(currentReading?.temperature_c,21,27,{low:"Too cool",high:"Too warm",good:"In range"})}
                        reference="21–27 °C" range={{min:21,max:27}} points={readingTrendPoints("temperature_c")}
                      />
                      <TelemetryMetricCard
                        label="Humidity" value={currentReading?.humidity_percent} unit="%" color="#3b82f6" icon={<Droplets size={17} />}
                        {...readingMetricStatus(currentReading?.humidity_percent,80,90,{low:"Too dry",high:"Too humid",good:"In range"})}
                        reference="80–90%" range={{min:80,max:90}} points={readingTrendPoints("humidity_percent")}
                      />
                      <TelemetryMetricCard
                        label="Fresh-Water Tank" value={currentReading?.water_level_percent} unit="%" color="#f59e0b" icon={<Droplets size={17} />}
                        {...readingMetricStatus(currentReading?.water_level_percent,40,100,{low:"Getting low",high:"Check sensor",good:"Healthy"},{minInclusive:false})}
                        reference="Above 40%" range={{min:40,max:100}} points={readingTrendPoints("water_level_percent")}
                      />
                      <TelemetryMetricCard
                        label="Water Temperature" value={currentReading?.water_temperature_c} unit="°C" color="#8b5cf6" icon={<Thermometer size={17} />}
                        {...readingMetricStatus(currentReading?.water_temperature_c,18,22,{low:"Too cool",high:"Too warm",good:"In range"})}
                        reference="18–22 °C" range={{min:18,max:22}} points={readingTrendPoints("water_temperature_c")}
                      />
                      <TelemetryMetricCard
                        label="Light Level" value={currentReading?.light_lux} unit="lux" color="#6366f1" icon={<Sun size={17} />}
                        {...readingMetricStatus(currentReading?.light_lux,0,5,{low:"Check sensor",high:"Light detected",good:"Dark"},{maxInclusive:false})}
                        reference="Near 0 lux" range={{min:0,max:5}} points={readingTrendPoints("light_lux")}
                      />
                      <TelemetryMetricCard
                        label="Wastewater Tank" value={currentReading?.wastewater_level_percent} unit="%" color="#06b6d4" icon={<Droplets size={17} />}
                        {...readingMetricStatus(currentReading?.wastewater_level_percent,0,85,{low:"Check sensor",high:"Near full",good:"Room available"},{maxInclusive:false})}
                        reference="Below 85%" range={{min:0,max:85}} points={readingTrendPoints("wastewater_level_percent")}
                      />
                    </div>

                    <div className="reading-current-banner">
                      <span className={`reading-live-indicator ${!currentReading ? "reading-live-empty" : readingStale ? "reading-live-stale" : "reading-live-fresh"}`} aria-hidden="true" />
                      <div className="reading-current-copy">
                        <strong>{!currentReading ? "Waiting for sensor data" : readingStale ? "Last known packet" : "Live sensor packet"}</strong>
                        <span>{currentReading ? `${deviceName(currentReading.device_id)} · ${date(currentReading.received_at ?? currentReading.recorded_at)}` : "Connect a chamber to see live measurements."}</span>
                      </div>
                    </div>
                    {/* Historical Telemetry Log */}
                    <SectionTitle
                      title="Historical Sensor Telemetry"
                      subtitle="Raw sensor packets and saved averages. Expand an average row to inspect its sample range."
                      action={
                        <div className="telemetry-export-actions">
                        <Btn
                          variant="outline"
                          size="sm"
                          disabled={!deviceReadings.length}
                          onClick={() => {
                            exportCsv(
                              "sproutsync-sensor-readings.csv",
                              telemetryExportHeaders,
                              telemetryExportRows,
                            );
                            setToast(
                              `Downloaded ${deviceReadings.length} sensor ${deviceReadings.length === 1 ? "reading" : "readings"} as CSV.`,
                            );
                          }}
                        >
                          <Download size={15} />
                          Download CSV
                        </Btn>
                        <Btn
                          variant="outline"
                          size="sm"
                          disabled={!deviceReadings.length}
                          onClick={() => {
                            const opened = printBrandedReport(
                              "Historical Sensor Telemetry",
                              selectedDevice === "all"
                                ? "Readings from all chambers"
                                : `Chamber: ${deviceName(Number(selectedDevice))}`,
                              telemetryExportHeaders,
                              telemetryExportRows,
                            );
                            setToast(
                              opened
                                ? "Branded report opened. Choose Save as PDF in the print dialog to download it."
                                : "The report could not open. Allow pop-ups for SproutSync and try again.",
                            );
                          }}
                        >
                          <Printer size={15} />
                          Branded report
                        </Btn>
                        </div>
                      }
                    />
                    {table(
                      [
                        "Chamber",
                        "Aggregation",
                        "Samples",
                        "Air °C",
                        "Humidity %",
                        "Fresh water %",
                        "Water °C",
                        "Light lux",
                        "Wastewater %",
                        "Recorded",
                      ],
                      [...live.minutePreviews.filter((r) => selectedDevice === "all" || r.device_id === Number(selectedDevice)),...deviceReadings].map((r) => [
                        deviceName(r.device_id),
                        <ReadingSummary reading={r}/>,
                        r.sample_count ?? 1,
                        measurement(r.temperature_c,"°C"),
                        measurement(r.humidity_percent,"%"),
                        measurement(r.water_level_percent,"%"),
                        measurement(r.water_temperature_c,"°C"),
                        measurement(r.light_lux,"lux"),
                        measurement(r.wastewater_level_percent,"%"),
                        date(r.recorded_at),
                      ]),
                      "No sensor readings recorded for this chamber.",
                    )}
                    <p className="telemetry-storage-note">The current-minute row is a live preview, not another saved record. Completed windows retain per-sensor sample counts and minimum/maximum values. Missing measurements do not count as zero.</p>
                  </section>

                  {/* 7-Day Water Consumption Chart */}
                  <section className="surface">
                    <SectionTitle
                      title="Water use this week"
                      subtitle="Recorded water consumption over the last seven days."
                    />
                    <WaterUseChart
                      data={Array.from({ length: 7 }, (_, index) => {
                        const day = new Date();
                        day.setHours(0, 0, 0, 0);
                        day.setDate(day.getDate() - 6 + index);
                        const end = new Date(day);
                        end.setDate(end.getDate() + 1);
                        const litres =
                          data.watering
                            .filter(
                              (record) =>
                                new Date(record.occurred_at) >= day &&
                                new Date(record.occurred_at) < end,
                            )
                            .reduce(
                              (sum, record) => sum + record.volume_ml,
                              0,
                            ) / 1000;
                        return {
                          day: day.toLocaleDateString([], {
                            weekday: "short",
                          }),
                          L: Number(litres.toFixed(2)),
                        };
                      })}
                    />
                  </section>
                </div>
              )}
              {page === "irrigation" && (
                <div className="space-y-6">
                  <section className="surface">
                    <SectionTitle
                      title="Live water telemetry"
                      subtitle="Fresh-water supply and wastewater capacity reported by each physical chamber."
                    />
                    {live.error && <p className="telemetry-storage-note" role="status">Live updates are unavailable. Saved readings remain visible until the connection recovers.</p>}
                    {irrigationTelemetry.length ? <div className="irrigation-telemetry-devices">
                      {irrigationTelemetry.map(({device,latest,lastPacketAt,stale,pointsFor,statusFor}) => (
                        <article className="irrigation-telemetry-device" key={device.id}>
                          <header className="irrigation-telemetry-heading">
                            <div><h3>{device.name}</h3><span>{latest ? `Last packet ${date(lastPacketAt!)}` : "Waiting for its first sensor packet"}</span></div>
                            <span className={`irrigation-telemetry-state ${!latest ? "empty" : stale ? "stale" : device.status === "fault" ? "attention" : "live"}`}>
                              {!latest ? "No readings" : stale ? "Last known" : device.status === "fault" ? "Connected · needs attention" : "Live"}
                            </span>
                          </header>
                          {operator && <IrrigationActuatorControls
                            device={device}
                            reading={latest}
                            stale={stale}
                            pending={actuatorPendingDevice === device.id}
                            onAction={requestActuatorControl}
                          />}
                          <div className="irrigation-telemetry-grid">
                            <TelemetryMetricCard
                              label="Fresh-Water Tank" value={latest?.water_level_percent} unit="%" color="#f59e0b" icon={<Droplets size={17} />}
                              {...statusFor(latest?.water_level_percent,40,100,{low:"Getting low",high:"Check sensor",good:"Healthy"},{minInclusive:false})}
                              reference="Above 40%" range={{min:40,max:100}} points={pointsFor("water_level_percent")}
                            />
                            <TelemetryMetricCard
                              label="Wastewater Tank" value={latest?.wastewater_level_percent} unit="%" color="#06b6d4" icon={<Droplets size={17} />}
                              {...statusFor(latest?.wastewater_level_percent,0,85,{low:"Check sensor",high:"Near full",good:"Room available"},{maxInclusive:false})}
                              reference="Below 85%" range={{min:0,max:85}} points={pointsFor("wastewater_level_percent")}
                            />
                          </div>
                        </article>
                      ))}
                    </div> : <p className="irrigation-telemetry-empty">No physical chamber is connected yet. Connect one to see its tank sensors here.</p>}
                    <p className="irrigation-telemetry-note"><span className="irrigation-help-tooltip" tabIndex={0} title="Current device firmware supports manual relay commands but does not report relay state or water flow." aria-label="About relay status"><HelpCircle size={15} aria-hidden="true" /></span> Tank levels are read from sensors. Manual pump and valve commands switch relays only; schedules do not run them.</p>
                  </section>
                  <section className="surface">
                    <SectionTitle
                      title="Irrigation schedule"
                      subtitle="Saved rinse plans. Execution requires validated controller integration."
                      action={
                        operator && (
                          <Btn
                            disabled={!data.devices.length}
                            onClick={() => open({ kind: "schedule" })}
                          >
                            <Plus size={16} />
                            Add schedule
                          </Btn>
                        )
                      }
                    />
                    {table(
                      ["Device", "Next run", "Duration", "Status"],
                      data.schedules.map((s) => [
                        deviceName(s.device_id),
                        date(s.next_run_at),
                        `${s.duration_seconds}s`,
                        s.enabled ? "Enabled" : "Paused",
                      ]),
                      "No irrigation schedules yet.",
                    )}
                  </section>
                  <section className="surface">
                    <SectionTitle
                      title="Watering history"
                      subtitle="Logged irrigation events and delivered volume."
                    />
                    {table(
                      ["Device", "Batch", "Water", "Duration", "Time"],
                      data.watering.map((w) => [
                        deviceName(w.device_id),
                        batchName(w.batch_id),
                        `${(w.volume_ml / 1000).toFixed(2)} L`,
                        `${w.duration_seconds}s`,
                        date(w.occurred_at),
                      ]),
                      "No watering events have been received.",
                    )}
                  </section>
                  <section className="surface">
                    <SectionTitle
                      title="Water use by batch"
                      action={
                        <Btn
                          variant="outline"
                          disabled={!data.batches.length}
                          onClick={() => {
                            const waterUseRows = data.batches.map((batch) => {
                              const events = data.watering.filter(
                                (watering) => watering.batch_id === batch.id,
                              );
                              return [
                                batch.code,
                                `${(events.reduce((sum, watering) => sum + watering.volume_ml, 0) / 1000).toFixed(2)} L`,
                                events.length,
                              ];
                            });
                            const opened = printBrandedReport(
                              "Water use by batch",
                              "Recorded irrigation totals for each production batch.",
                              ["Batch", "Water used", "Irrigation events"],
                              waterUseRows,
                              {
                                largeWatermark: true,
                                footer:
                                  "Water totals are calculated from recorded irrigation events. Batches with no recorded events show 0.00 L.",
                              },
                            );
                            setToast(
                              opened
                                ? "Water-use report opened. Choose Save as PDF in the print dialog to download it."
                                : "The report could not open. Allow pop-ups for SproutSync and try again.",
                            );
                          }}
                        >
                          <Printer size={16} />
                          Print report
                        </Btn>
                      }
                    />
                    <div className="report-goal">
                      <strong>Report goal</strong>
                      <p>
                        Trace water use back to each production batch so an
                        operator or evaluator can review exceptions with source
                        records intact.
                      </p>
                    </div>
                    {table(
                      ["Batch", "Water used", "Events"],
                      data.batches.map((b) => {
                        const events = data.watering.filter(
                          (w) => w.batch_id === b.id,
                        );
                        return [
                          b.code,
                          `${(events.reduce((sum, w) => sum + w.volume_ml, 0) / 1000).toFixed(2)} L`,
                          events.length,
                        ];
                      }),
                      "No batch data to report.",
                    )}
                  </section>
                </div>
              )}
              {page === "evidence" && (
                <div className="space-y-6">
                  <section className="surface">
                    <SectionTitle
                      title="Evaluation evidence & machine checks"
                      subtitle="Independent sensor proofs and acceptance testing records."
                      action={
                        operator && (
                          <Btn onClick={() => open({ kind: "evidence" })}>
                            <Plus size={16} />
                            Record evidence
                          </Btn>
                        )
                      }
                    />
                    {table(
                      [
                        "Test",
                        "Category",
                        "Batch",
                        "Result",
                        "Notes",
                        "Recorded",
                      ],
                      data.evidence.map((e) => [
                        e.title,
                        e.category.replaceAll("_", " "),
                        batchName(e.batch_id),
                        <Status key="res" value={e.result} />,
                        e.notes,
                        date(e.recorded_at),
                      ]),
                      "No evidence has been recorded yet.",
                    )}
                  </section>
                  <section className="surface">
                    <SectionTitle
                      title={
                        operator ? "Submitted evaluations" : "Your evaluations"
                      }
                      subtitle="Human quality ratings, tasting notes, and visual sprout inspection."
                      action={
                        evaluator && (
                          <Btn
                            disabled={!data.batches.length}
                            onClick={() => open({ kind: "evaluation" })}
                          >
                            <Plus size={16} />
                            Evaluate a batch
                          </Btn>
                        )
                      }
                    />
                    <details className="evaluation-rating-help">
                      <summary>Rating guide</summary>
                      <p>Use the standard five-point rubric for every batch: 1 Poor ? 2 Fair ? 3 Good ? 4 Very good ? 5 Excellent. Add comments to explain your observations.</p>
                    </details>
                    <div className="table-toolbar">
                      <label className="search-field">
                        <Search size={17} />
                        <input
                          aria-label="Search evaluations"
                          placeholder="Search batch or observation…"
                          value={evaluationQuery}
                          onChange={(event) =>
                            setEvaluationQuery(event.target.value)
                          }
                        />
                      </label>
                      <select
                        className="filter-select"
                        aria-label="Evaluation batch filter"
                        value={evaluationBatch}
                        onChange={(event) =>
                          setEvaluationBatch(event.target.value)
                        }
                      >
                        <option value="all">All operators & batches</option>
                        {data.batches.map((batch) => (
                          <option key={batch.id} value={batch.id}>
                            Operator #{batch.owner_id} · {batch.code}
                          </option>
                        ))}
                      </select>
                    </div>
                    {table(
                      [
                        "Owner",
                        "Batch",
                        "Rating",
                        "Comments",
                        "Submitted",
                        "Details",
                      ],
                      evaluationRows.map((evaluation) => {
                        const batch = data.batches.find(
                          (item) => item.id === evaluation.batch_id,
                        );
                        return [
                          batch
                            ? `Operator #${batch.owner_id}`
                            : "Unknown operator",
                          <button
                            key="batch"
                            className="table-link"
                            onClick={() =>
                              batch && open({ kind: "batch-details", batch })
                            }
                          >
                            {batchName(evaluation.batch_id)}
                          </button>,
                          <Rating key="rating" value={evaluation.rating} />,
                          evaluation.comments,
                          date(evaluation.created_at),
                          <button
                            key="view"
                            className="table-link"
                            onClick={() =>
                              open({
                                kind: "evaluation-details",
                                evaluation,
                              })
                            }
                          >
                            View <ChevronRight size={14} />
                          </button>,
                        ];
                      }),
                      "No evaluations submitted yet.",
                    )}
                  </section>
                </div>
              )}
              {(page === "accounts" || page === "approvals") && superadmin && (() => {
                const query = accountSearchQuery.toLowerCase().trim();
                const filteredAccounts = accounts.filter((acc) => {
                  if (page === "approvals" && acc.role !== "pending") return false;
                  if (accountRoleFilter !== "all") {
                    if (accountRoleFilter === "superadmin") {
                      if (acc.role !== "superadmin" && acc.role !== "admin") return false;
                    } else if (acc.role !== accountRoleFilter) {
                      return false;
                    }
                  }
                  if (query) {
                    const name = (acc.display_name || `${acc.first_name} ${acc.last_name}`).toLowerCase();
                    const email = (acc.email || "").toLowerCase();
                    const org = (acc.organization || "").toLowerCase();
                    const role = (acc.role || "").toLowerCase();
                    const idStr = String(acc.id);

                    const serials = Array.from(
                      new Set([
                        ...(acc.serial_numbers || []),
                        ...data.devices
                          .filter((d) => d.owner_id === acc.id && d.serial_number)
                          .map((d) => d.serial_number!),
                      ]),
                    ).map((s) => s.toLowerCase());

                    const matchesText =
                      name.includes(query) ||
                      email.includes(query) ||
                      org.includes(query) ||
                      role.includes(query) ||
                      idStr.includes(query) ||
                      serials.some((s) => s.includes(query));

                    if (!matchesText) return false;
                  }
                  return true;
                });

                return (
                  <div className="space-y-6">
                    <section className="surface accounts-directory-table">
                      {accountsError && <div className="feedback-error mb-4" role="alert">{accountsError} Use Refresh to retry.</div>}
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-border">
                        <div>
                          <h3 className="text-base font-bold tracking-tight">Accounts Directory & Governance</h3>
                          <p className="text-xs text-muted-foreground mt-0.5">
                            Manage fleet credentials, chamber assignments, and user roles across all tiers.
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <Btn
                            variant="outline"
                            size="sm"
                            onClick={async () => {
                              try {
                                const res = await fetchAccounts();
                                setAccounts(res);
                                setAccountsError("");
                                setToast("Accounts refreshed.");
                              } catch (e) {
                                setAccountsError(errorMessage(e));
                              }
                            }}
                          >
                            <RefreshCw size={14} /> Refresh
                          </Btn>
                        </div>
                      </div>

                      {/* TOOLBAR: Search with Intellisense & Role Filter */}
                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-4 pb-2">
                        {/* Search bar with intellisense popup */}
                        <div className="relative flex-1 max-w-md">
                          <div className="relative flex items-center">
                            <Search size={15} className="absolute left-3 text-muted-foreground pointer-events-none" />
                            <input
                              type="text"
                              placeholder="Search accounts by name, email, serial..."
                              value={accountSearchQuery}
                              onChange={(e) => {
                                setAccountSearchQuery(e.target.value);
                                setShowSearchSuggestions(true);
                              }}
                              onFocus={() => setShowSearchSuggestions(true)}
                              className="w-full pl-9 pr-8 py-2 text-xs rounded-lg border border-border bg-background focus:outline-none focus:ring-1 focus:ring-primary"
                            />
                            {accountSearchQuery && (
                              <button
                                type="button"
                                onClick={() => {
                                  setAccountSearchQuery("");
                                  setShowSearchSuggestions(false);
                                }}
                                className="absolute right-2.5 text-muted-foreground hover:text-foreground"
                              >
                                <X size={14} />
                              </button>
                            )}
                          </div>

                          {/* Intellisense Overlay & Dropdown Popup */}
                          {showSearchSuggestions && query.length > 0 && (
                            <>
                              <div
                                className="fixed inset-0 z-10"
                                onClick={() => setShowSearchSuggestions(false)}
                              />
                              <div className="absolute z-20 left-0 right-0 mt-1 bg-popover border border-border rounded-lg shadow-lg overflow-hidden max-h-60 overflow-y-auto">
                                {(() => {
                                  const suggestions: {
                                    key: string;
                                    label: string;
                                    subtext: string;
                                    value: string;
                                    badge: string;
                                  }[] = [];

                                  accounts.forEach((acc) => {
                                    const name = acc.display_name || `${acc.first_name} ${acc.last_name}`.trim();
                                    if (name.toLowerCase().includes(query) || acc.email.toLowerCase().includes(query)) {
                                      suggestions.push({
                                        key: `user-${acc.id}`,
                                        label: name,
                                        subtext: `${acc.email} · ID #${acc.id}`,
                                        value: name,
                                        badge: acc.role,
                                      });
                                    }
                                    const serials = Array.from(
                                      new Set([
                                        ...(acc.serial_numbers || []),
                                        ...data.devices
                                          .filter((d) => d.owner_id === acc.id && d.serial_number)
                                          .map((d) => d.serial_number!),
                                      ]),
                                    );
                                    serials.forEach((s) => {
                                      if (s.toLowerCase().includes(query)) {
                                        suggestions.push({
                                          key: `serial-${acc.id}-${s}`,
                                          label: s,
                                          subtext: `Assigned to ${name}`,
                                          value: s,
                                          badge: "serial",
                                        });
                                      }
                                    });
                                  });

                                  if (suggestions.length === 0) {
                                    return (
                                      <div className="p-3 text-xs text-muted-foreground italic text-center">
                                        No matching accounts or serial numbers
                                      </div>
                                    );
                                  }

                                  return suggestions.slice(0, 6).map((item) => (
                                    <button
                                      key={item.key}
                                      type="button"
                                      className="w-full px-3 py-2 text-left hover:bg-secondary flex items-center justify-between text-xs transition-colors border-b last:border-b-0 border-border/50"
                                      onClick={() => {
                                        setAccountSearchQuery(item.value);
                                        setShowSearchSuggestions(false);
                                      }}
                                    >
                                      <div>
                                        <span className="font-semibold text-foreground">{item.label}</span>
                                        <span className="block text-[11px] text-muted-foreground">{item.subtext}</span>
                                      </div>
                                      <span className="px-1.5 py-0.5 rounded text-[10px] uppercase font-mono font-medium bg-secondary text-muted-foreground">
                                        {item.badge}
                                      </span>
                                    </button>
                                  ));
                                })()}
                              </div>
                            </>
                          )}
                        </div>

                        {/* Role Filter */}
                        <div className="flex items-center gap-2">
                          <label htmlFor="account-role-filter" className="text-xs text-muted-foreground whitespace-nowrap">
                            Filter Role:
                          </label>
                          <select
                            id="account-role-filter"
                            value={accountRoleFilter}
                            onChange={(e) => setAccountRoleFilter(e.target.value)}
                            className="text-xs rounded-lg border border-border bg-background px-2.5 py-2 focus:outline-none focus:ring-1 focus:ring-primary"
                          >
                            <option value="all">All Roles ({accounts.length})</option>
                            <option value="operator">Operators ({accounts.filter((a) => a.role === "operator").length})</option>
                            <option value="evaluator">Evaluators ({accounts.filter((a) => a.role === "evaluator").length})</option>
                            <option value="superadmin">
                              Superadmins ({accounts.filter((a) => a.role === "superadmin" || a.role === "admin").length})
                            </option>
                            <option value="pending">Pending ({accounts.filter((a) => a.role === "pending").length})</option>
                          </select>
                        </div>
                      </div>

                      {/* UNIFIED TABLE */}
                      {table(
                        ["User", "Email", "Role", "Assigned Serials / Scope", "Status", "Actions"],
                        filteredAccounts.map((acc) => {
                          const isOp = acc.role === "operator";
                          const liveSerials = Array.from(
                            new Set([
                              ...(acc.serial_numbers || []),
                              ...data.devices
                                .filter((d) => d.owner_id === acc.id && d.serial_number)
                                .map((d) => d.serial_number!),
                            ]),
                          );
                          const evalCount =
                            (acc.evaluators && acc.evaluators.length) ||
                            data.access.filter((a) => a.owner_id === acc.id).length ||
                            acc.evaluator_grant_count ||
                            0;

                          const roleBadge = (() => {
                            if (acc.role === "superadmin" || acc.role === "admin") {
                              return (
                                <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20">
                                  Superadmin
                                </span>
                              );
                            }
                            if (acc.role === "operator") {
                              return (
                                <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                                  Operator
                                </span>
                              );
                            }
                            if (acc.role === "evaluator") {
                              return (
                                <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20">
                                  Evaluator
                                </span>
                              );
                            }
                            return (
                              <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                                Pending
                              </span>
                            );
                          })();

                          const scopeCell = (() => {
                            if (isOp) {
                              return liveSerials.length > 0 ? (
                                <div className="flex flex-wrap gap-1">
                                  {liveSerials.map((s) => (
                                    <span
                                      key={s}
                                      className="px-2 py-0.5 rounded-md bg-primary/10 text-primary font-mono text-xs font-semibold"
                                    >
                                      {s}
                                    </span>
                                  ))}
                                </div>
                              ) : (
                                <span className="text-muted-foreground text-xs italic">No serials assigned</span>
                              );
                            }
                            if (acc.role === "evaluator") {
                              return (
                                <span className="text-xs text-muted-foreground flex items-center gap-1">
                                  <ClipboardCheck size={13} className="text-blue-500" /> Linked Evaluator
                                </span>
                              );
                            }
                            if (acc.role === "superadmin" || acc.role === "admin") {
                              return (
                                <span className="text-xs text-muted-foreground flex items-center gap-1">
                                  <ShieldCheck size={13} className="text-purple-500" /> Fleet Governance
                                </span>
                              );
                            }
                            return (
                              <span className="text-xs text-amber-600 dark:text-amber-400 italic flex items-center gap-1">
                                <Clock size={13} /> Awaiting Verification
                              </span>
                            );
                          })();

                          return [
                            <div key="name">
                              <strong>
                                {acc.display_name || `${acc.first_name} ${acc.last_name}`.trim() || "Unnamed"}
                              </strong>
                              <small className="block text-muted-foreground text-xs">
                                ID #{acc.id} {acc.organization ? `· ${acc.organization}` : ""}
                              </small>
                            </div>,
                            acc.email,
                            roleBadge,
                            scopeCell,
                            <Status key="status" value={acc.is_active ? "active" : "offline"} />,
                            <div key="actions" className="flex items-center gap-1.5">
                              {isOp && (
                                <>
                                  <Btn
                                    variant="outline"
                                    size="sm"
                                    className="text-xs px-2 py-1 h-7 text-primary border-primary/30 hover:bg-primary/10"
                                    onClick={() => open({ kind: "superadmin-grant-serial", operator_id: acc.id })}
                                    title="Grant Serial Number"
                                  >
                                    <Plus size={12} className="mr-0.5" /> Serial
                                  </Btn>
                                  <button
                                    type="button"
                                    title={`Linked Evaluators (${evalCount})`}
                                    className={`p-1.5 rounded-md border text-xs flex items-center gap-1 transition-colors ${expandedOperatorId === acc.id
                                        ? "bg-primary text-primary-foreground border-primary"
                                        : "border-border hover:bg-secondary text-muted-foreground hover:text-foreground"
                                      }`}
                                    onClick={() =>
                                      setExpandedOperatorId(expandedOperatorId === acc.id ? null : acc.id)
                                    }
                                  >
                                    <Users size={14} />
                                    <span className="font-semibold text-xs">{evalCount}</span>
                                  </button>
                                </>
                              )}
                              <button
                                type="button"
                                title="Edit Account"
                                className="p-1.5 rounded-md border border-border hover:bg-secondary text-muted-foreground hover:text-foreground transition-colors"
                                onClick={() => open({ kind: "superadmin-account-edit", account: acc })}
                              >
                                <Pencil size={14} />
                              </button>
                              <button
                                type="button"
                                title={acc.id === profile.id ? "Cannot delete own account" : "Delete Account"}
                                disabled={acc.id === profile.id}
                                className="p-1.5 rounded-md border border-destructive/20 hover:bg-destructive/10 text-destructive disabled:opacity-30 disabled:hover:bg-transparent transition-colors"
                                onClick={() => open({ kind: "superadmin-account-delete", account: acc })}
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>,
                          ];
                        }),
                        "No accounts match the current search query or filter.",
                      )}

                      {/* EXPANDABLE EVALUATORS DRAWER */}
                      {expandedOperatorId !== null && (() => {
                        const op = accounts.find((a) => a.id === expandedOperatorId);
                        if (!op) return null;
                        return (
                          <div className="mt-4 p-4 rounded-xl bg-secondary/40 border border-border">
                            <div className="flex items-center justify-between mb-3">
                              <div className="flex items-center gap-2">
                                <Users size={16} className="text-primary" />
                                <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                                  Evaluators Linked to {op.display_name || op.email} (ID #{op.id})
                                </h4>
                              </div>
                              <Btn
                                size="sm"
                                variant="outline"
                                onClick={() =>
                                  open({
                                    kind: "superadmin-assign-evaluator",
                                    operator_id: op.id,
                                  })
                                }
                              >
                                <UserPlus size={14} /> Assign Evaluator
                              </Btn>
                            </div>
                            {table(
                              ["Evaluator Name", "Email", "Granted At", "Actions"],
                              (op.evaluators || []).map((ev) => [
                                ev.display_name || ev.email,
                                ev.email,
                                date(ev.granted_at),
                                <div key="actions" className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    title="Edit Evaluator"
                                    className="p-1.5 rounded-md border border-border hover:bg-secondary text-muted-foreground hover:text-foreground"
                                    onClick={() => open({ kind: "operator-evaluator-edit", evaluator: ev })}
                                  >
                                    <Pencil size={13} />
                                  </button>
                                  <Btn
                                    key="reassign"
                                    size="sm"
                                    variant="outline"
                                    className="text-xs px-2 py-1 h-7"
                                    onClick={() =>
                                      open({
                                        kind: "superadmin-assign-evaluator",
                                        evaluator_id: ev.id,
                                        operator_id: op.id,
                                      })
                                    }
                                  >
                                    Reassign
                                  </Btn>
                                </div>,
                              ]),
                              "No evaluators linked to this operator yet.",
                            )}
                          </div>
                        );
                      })()}
                    </section>
                  </div>
                );
              })()}
              {page === "audit" && superadmin && (
                (() => {
                  const search = auditQuery.trim().toLowerCase();
                  const events = data.activity.filter((event) =>
                    `${event.action} ${event.resource} ${event.created_at}`
                      .toLowerCase()
                      .includes(search),
                  );
                  return (
                    <section className="surface audit-log">
                      <SectionTitle
                        title="System Audit Log"
                        subtitle="Review administrative changes and access activity. Newest events appear first."
                      />
                      <div className="audit-toolbar">
                        <label className="audit-search">
                          <Search size={16} aria-hidden="true" />
                          <span className="sr-only">Search audit events</span>
                          <input
                            type="search"
                            aria-label="Search audit events"
                            value={auditQuery}
                            onChange={(event) => setAuditQuery(event.target.value)}
                            placeholder="Search by action, target, or date"
                          />
                          {auditQuery && (
                            <button
                              type="button"
                              aria-label="Clear audit search"
                              onClick={() => setAuditQuery("")}
                            >
                              <X size={15} />
                            </button>
                          )}
                        </label>
                        <span className="audit-result-count" aria-live="polite">
                          {events.length} {events.length === 1 ? "event" : "events"}
                          {search ? " found" : " recorded"}
                        </span>
                      </div>
                      {table(
                        ["Action", "Resource / Target", "Time"],
                        events.map((event) => [
                          <span key="action" className="audit-action">
                            {event.action.replace(/[_-]+/g, " ")}
                          </span>,
                          <span key="resource" className="audit-resource">
                            {event.resource}
                          </span>,
                          <time
                            key="time"
                            className="audit-time"
                            dateTime={event.created_at}
                          >
                            {date(event.created_at)}
                          </time>,
                        ]),
                        search
                          ? "No audit events match your search. Try another action, target, or date."
                          : "No administrative activity recorded yet.",
                      )}
                    </section>
                  );
                })()
              )}
              {page === "alerts" && (
                <section className="surface">
                  <SectionTitle
                    title="Alerts & history"
                    subtitle={`${activeAlerts.length} active alerts`}
                    action={
                      operator && (
                        <Btn onClick={() => open({ kind: "incident-report" })}>
                          <Plus size={16} />
                          Report current situation
                        </Btn>
                      )
                    }
                  />
                  {data.alerts.length ? (
                    <div className="space-y-3">
                      {data.alerts.map((alert) => (
                        <button
                          key={alert.id}
                          className="alert-row"
                          onClick={() => open({ kind: "alert", alert })}
                        >
                          <span className={`alert-symbol ${alert.severity}`}>
                            <Bell size={20} />
                          </span>
                          <span className="min-w-0 flex-1 text-left">
                            <strong>{alert.title}</strong>
                            <small>
                              {alert.batch_id
                                ? `Batch ${batchName(alert.batch_id)} · `
                                : "No batch linked · "}
                              {date(alert.created_at)}
                            </small>
                          </span>
                          <Status value={alert.status} />
                          <ChevronRight size={16} />
                        </button>
                      ))}
                    </div>
                  ) : (
                    <Empty text="No alerts have been recorded." />
                  )}
                  <details className="mt-6 border-t border-border pt-5"><summary className="cursor-pointer text-sm font-semibold">Issue reporting guide</summary>
                    <SectionTitle
                      title="Risk & incident categories"
                      subtitle="Use the alert message to state the current problem, location, and recommended response."
                    />
                    <div className="sensor-scope-grid">
                      {[
                        [
                          "Pests or external contamination",
                          "Record the affected room or tray",
                        ],
                        [
                          "Water contamination",
                          "Identify the batch and water source",
                        ],
                        [
                          "Compliance risk",
                          "State the failed check or missing evidence",
                        ],
                        [
                          "Light leak",
                          "Specify the chamber, door, or seal location",
                        ],
                      ].map(([name, purpose]) => (
                        <div key={name}>
                          <span className="summary-icon">
                            <Bell size={18} />
                          </span>
                          <strong>{name}</strong>
                          <small>{purpose}</small>
                        </div>
                      ))}
                    </div>
                  </details>
                </section>
              )}
              {page === "system" && operator && (
                <div className="space-y-6">
                  <section className="surface">
                    <SectionTitle
                      title="Sensors & chamber equipment"
                      subtitle="Identify every chamber by its printed serial number and latest heartbeat."
                      action={<Btn onClick={() => open({ kind: "device" })}><Plus size={16} /> Add device</Btn>}
                    />
                    {table(
                      ["Equipment", "Serial number", "Connection", "Last seen", "MQTT topic"],
                      data.devices.map((d) => [
                        d.name,
                        d.serial_number,
                        <Status
                          key="conn"
                          value={
                            d.is_demo ? "Demo" : deviceIsConnected(d,live.staleSeconds) ? d.status : d.status === "pending" ? "pending" : live.error ? "unavailable" : "offline"
                          }
                        />,
                        date(d.last_seen_at),
                        d.mqtt_topic_prefix ? `${d.mqtt_topic_prefix}/telemetry` : "Not connected",
                      ]),
                      "No equipment linked yet.",
                    )}
                  </section>
                  <section className="surface">
                    <SectionTitle
                      title="Monitoring coverage"
                      subtitle="A value appears only after the matching sensor reports it."
                    />
                    <div className="sensor-scope-grid">
                      {[
                        ["Water level", "Reservoir availability"],
                        ["Light", "Unexpected chamber light"],
                        ["Temperature & humidity", "Growing conditions"],
                        ["Water flow", "Irrigation delivery"],
                        ["Pump", "Pump operating state"],
                        ["Room", "Ambient environment"],
                        ["Trays", "Tray position and condition"],
                        ["Local display", "On-device status and warning message"],
                      ].map(([name, purpose]) => (
                        <div key={name}>
                          <span className="summary-icon">
                            <Cpu size={18} />
                          </span>
                          <strong>{name}</strong>
                          <small>{purpose}</small>
                        </div>
                      ))}
                    </div>
                  </section>
                  <section className="surface">
                    <SectionTitle
                      title="Maintenance records"
                      action={
                        <Btn
                          disabled={!data.devices.length}
                          onClick={() => open({ kind: "maintenance" })}
                        >
                          <Plus size={16} />
                          Record maintenance
                        </Btn>
                      }
                    />
                    {table(
                      ["Device", "Notes", "Performed"],
                      data.maintenance.map((m) => [
                        deviceName(m.device_id),
                        m.notes,
                        date(m.performed_at),
                      ]),
                      "No maintenance records yet.",
                    )}
                  </section>
                  {/* PENDING REQUESTS SECTION FOR OPERATOR */}
                  <section className="surface">
                    <SectionTitle
                      title="Pending Evaluator Requests"
                      subtitle="Users who requested evaluator access to inspect your chamber batches."
                      action={
                        <Btn
                          variant="outline"
                          onClick={() => {
                            fetchAccessRequests()
                              .then(setAccessRequests)
                              .catch((e) => setError(errorMessage(e)));
                          }}
                        >
                          <RefreshCw size={14} /> Refresh
                        </Btn>
                      }
                    />
                    {table(
                      ["Requester", "Email", "Requested At", "Actions"],
                      accessRequests.map((req) => [
                        req.evaluator_name || "New Evaluator",
                        req.evaluator_email || "—",
                        date(req.created_at),
                        <div key="actions" className="flex items-center gap-2">
                          <Btn
                            size="sm"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              try {
                                await approveAccessRequest(req.id);
                                setToast(
                                  "Access request approved. Evaluator can now inspect your batches.",
                                );
                                const updatedReqs = await fetchAccessRequests();
                                setAccessRequests(updatedReqs);
                                const updatedEvals =
                                  await fetchOperatorEvaluators();
                                setOperatorEvaluators(updatedEvals);
                              } catch (e) {
                                setToast(errorMessage(e));
                              } finally {
                                setBusy(false);
                              }
                            }}
                          >
                            <CheckCircle2 size={14} /> Approve
                          </Btn>
                          <Btn
                            variant="outline"
                            size="sm"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              try {
                                await declineAccessRequest(req.id);
                                setToast("Access request declined.");
                                const updatedReqs = await fetchAccessRequests();
                                setAccessRequests(updatedReqs);
                              } catch (e) {
                                setToast(errorMessage(e));
                              } finally {
                                setBusy(false);
                              }
                            }}
                          >
                            <X size={14} /> Decline
                          </Btn>
                        </div>,
                      ]),
                      "No pending evaluator access requests.",
                    )}
                  </section>

                  {/* MY EVALUATORS SECTION */}
                  <section className="surface">
                    <SectionTitle
                      title="My Evaluators"
                      subtitle="Independent evaluators authorized to inspect your chamber batches."
                      action={
                        <Btn onClick={() => open({ kind: "access" })}>
                          <Plus size={16} />
                          Grant by Email
                        </Btn>
                      }
                    />
                    {table(
                      [
                        "Evaluator Name",
                        "Email",
                        "Status",
                        "Granted At",
                        "Actions",
                      ],
                      operatorEvaluators.map((ev) => [
                        ev.display_name || "Unnamed",
                        ev.email,
                        <Status
                          key="status"
                          value={ev.is_active ? "active" : "offline"}
                        />,
                        date(ev.granted_at),
                        <Btn
                          key="edit"
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            open({
                              kind: "operator-evaluator-edit",
                              evaluator: ev,
                            })
                          }
                        >
                          Edit Name/Email
                        </Btn>,
                      ]),
                      "No evaluators linked to your chambers yet.",
                    )}
                  </section>
                </div>
              )}
              {page === "settings" && (
                <div className="grid gap-5 xl:grid-cols-2">
                  <section className="surface">
                    <PersonalDetails
                      editing
                      identityLocked
                      profile={profile}
                      onRequestSupport={() => open({ kind: "support" })}
                      onSaved={(next) => {
                        onProfile(next);
                        setToast("Contact details saved.");
                      }}
                    />
                  </section>
                  <section className="surface">
                    <SectionTitle title="Notifications & account" />
                    <Preferences
                      userId={profile.id}
                      onChange={setPreferences}
                    />
                    <div className="my-6 border-t border-border" />
                    <p className="mb-4 text-sm text-muted-foreground">
                      Signed in as {profile.email}
                    </p>
                    <Btn
                      variant="outline"
                      onClick={() => open({ kind: "signout" })}
                    >
                      <LogOut size={16} />
                      Sign out
                    </Btn>
                  </section>
                  <section className="surface">
                    <SectionTitle
                      title="Help & support"
                      subtitle="Share the affected screen and what you were trying to do."
                    />
                    <Btn variant="outline" onClick={() => open({ kind: "support" })}>
                      <LifeBuoy size={16} />
                      Request support
                    </Btn>
                  </section>
                </div>
              )}
              </>}
            </motion.div>
          )}
        </main>
      </div>
      <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
        {nav.slice(0, 4).map((item) => (
          <button
            key={item.key}
            aria-current={page === item.key ? "page" : undefined}
            onClick={() => navigate(item.key)}
          >
            {page === item.key && <motion.span className="mobile-nav-highlight" aria-hidden="true" layoutId="workspace-mobile-active" transition={{ duration: reduceMotion ? 0 : 0.2 }} />}
            <item.icon size={20} />
            <span>{item.title === "Overview" ? "Home" : item.title}</span>
          </button>
        ))}
        {nav.length > 4 && (
          <button aria-expanded={menu} onClick={() => setMenu(true)}>
            <MoreHorizontal size={21} />
            <span>More</span>
          </button>
        )}
      </nav>
      <Modal
        open={menu}
        onClose={() => setMenu(false)}
        title="Explore SproutSync"
      >
        <div className="mobile-workspace-navigation">
          <WorkspaceNavigation items={nav} page={page} alertCount={activeAlerts.length} onNavigate={navigate} surface="mobile" />
          <button
            className="more-nav-item"
            onClick={() => {
              setMenu(false);
              open({ kind: "help" });
            }}
          >
            <HelpCircle size={19} />
            Help & role guide
          </button>
        </div>
      </Modal>
      <Modal
        open={!!dialog}
        onClose={close}
        className={dialog?.kind === "help" ? "sm:max-w-2xl" : ""}
        title={
          dialog?.kind === "signout"
            ? "Are you sure you want to sign out?"
            : dialog?.kind === "search-record" ? dialog.searchResult!.title
            : dialog?.kind === "batch-details"
              ? `Inspect Batch · ${dialog.batch!.code}`
              : dialog?.kind === "evaluation-details"
                ? `Evaluation · ${batchName(dialog.evaluation!.batch_id)}`
                : dialog?.kind === "alert"
                  ? dialog.alert!.title
                  : dialog?.kind === "superadmin-account-edit"
                    ? `Edit User Account · ${dialog.account?.display_name || dialog.account?.email}`
                    : dialog?.kind === "superadmin-account-delete"
                      ? `Delete User Account · ${dialog.account?.display_name || dialog.account?.email}`
                      : dialog?.kind === "superadmin-grant-serial"
                        ? "Grant Hardware Chamber Serial ID to Operator"
                        : dialog?.kind === "superadmin-assign-evaluator"
                          ? "Assign Evaluator to Operator"
                          : dialog?.kind === "operator-evaluator-edit"
                            ? `Edit Evaluator Details · ${dialog.evaluator?.display_name || dialog.evaluator?.email}`
                            : ({
                              "batch-create": "Create batch",
                              device: "Add device",
                              schedule: "Add irrigation schedule",
                              evidence: "Record evidence",
                              evaluation: "Evaluate batch",
                              maintenance: "Record maintenance",
                              access: "Grant evaluator access",
                              notifications: "Notifications",
                              help: "Help & FAQ",
                              support: "Request support",
                              "incident-report": "Report current situation",
                              readings: "Sensor history",
                            }[dialog?.kind ?? ""] ?? "")
        }
      >
        {dialog?.kind === "search-record" && <SearchRecordDetails result={dialog.searchResult!} chamber={dialog.searchResult!.payload.device_id ? deviceName(Number(dialog.searchResult!.payload.device_id)) : undefined} batch={dialog.searchResult!.payload.batch_id ? data.batches.find((item) => item.id === Number(dialog.searchResult!.payload.batch_id))?.code ?? `Batch #${dialog.searchResult!.payload.batch_id}` : undefined} />}
        {dialogError && (
          <p ref={dialogErrorRef} tabIndex={-1} role="alert" className="feedback-error mb-4">
            {dialogError}
          </p>
        )}
        {dialog?.kind === "notifications" && live.notificationError && <div className="reading-notice" role="alert"><span>{live.notificationError}</span><button onClick={live.retry}>Retry</button></div>}
        {dialog?.kind === "device" && operator && <DeviceConnectionForm
          devices={data.devices} mqtt={live.mqtt} liveError={live.error}
          onSaved={(device) => setData((current) => ({ ...current, devices: current.devices.some((d) => d.id === device.id) ? current.devices.map((d) => d.id === device.id ? { ...d, ...device } : d) : [device, ...current.devices] }))}
          onDone={(deviceId) => { close(); if (deviceId !== undefined) { setSelectedDevice(String(deviceId)); navigate("readings"); } }}
        />}
        {dialog?.kind === "signout" && (
          <div className="mt-6 flex justify-end gap-3">
            <Btn disabled={busy} variant="outline" onClick={close}>
              No
            </Btn>
            <Btn
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await onSignOut();
                } catch (e) {
                  setDialogError(errorMessage(e));
                  setBusy(false);
                }
              }}
            >
              {busy ? "Signing out…" : "Yes"}
            </Btn>
          </div>
        )}
        {dialog?.kind === "readings" &&
          table(
            [
              "Device",
              "Air °C",
              "Humidity %",
              "Fresh water %",
              "Water °C",
              "Light lux",
              "Wastewater %",
              "Recorded",
            ],
            data.readings
              .filter(
                (reading) =>
                  selectedDevice === "all" ||
                  reading.device_id === Number(selectedDevice),
              )
              .map((reading) => [
                deviceName(reading.device_id),
                reading.temperature_c ?? "—",
                reading.humidity_percent ?? "—",
                reading.water_level_percent ?? "—",
                reading.water_temperature_c ?? "—",
                reading.light_lux ?? "—",
                reading.wastewater_level_percent ?? "—",
                date(reading.recorded_at),
              ]),
            "No sensor readings yet.",
          )}
        {dialog?.kind === "help" && (
            <div className="help-guide space-y-6">
              <section className="help-hero relative overflow-hidden rounded-2xl border border-emerald-100 p-5 sm:p-6">
                <div className="relative z-10 max-w-lg">
                  <span className="text-xs font-bold uppercase tracking-[0.16em] text-emerald-800">
                    SproutSync workspace guide
                  </span>
                  <h2 className="mt-2 text-xl font-bold tracking-tight text-emerald-950 sm:text-2xl">
                    Grow with confidence.
                  </h2>
                  <p className="mt-2 max-w-md text-sm leading-relaxed text-emerald-900/80">
                    Find your way around the workspace, understand who can do what,
                    and know where readings and records come from.
                  </p>
                </div>
                <span className="help-hero-mark" aria-hidden="true">
                  <Logo className="h-36 w-36" />
                </span>
              </section>

              <section aria-labelledby="help-areas-title">
                <h3 id="help-areas-title" className="text-sm font-bold text-foreground">
                  Find what you need
                </h3>
                <div className="help-area-grid mt-3">
                  {[
                    ["Overview", "Check today’s conditions, priorities, and active batches."],
                    ["Production", "Review batches, watering activity, and production records."],
                    ["Alerts", "Read alerts and document a current situation."],
                    ["Review", "Check evidence and independent batch evaluations."],
                    ["System", "Manage equipment, access, and workspace administration."],
                  ].map(([title, description], index) => (
                    <div className="help-area-card" key={title}>
                      <span className="help-area-number">0{index + 1}</span>
                      <div>
                        <strong>{title}</strong>
                        <p>{description}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              <section aria-labelledby="help-faq-title">
                <h3 id="help-faq-title" className="text-sm font-bold text-foreground">
                  Frequently asked questions
                </h3>
                <div className="help-faq-list mt-3">
                  <details>
                    <summary>Who can change production records?</summary>
                    <p>
                      Operators manage production records and evaluator access.
                      Evaluators can review only batches shared with them and submit
                      an assessment; they cannot change machine readings.
                    </p>
                  </details>
                  <details>
                    <summary>Where do chamber readings come from?</summary>
                    <p>
                      Readings are shown when a connected chamber reports them.
                      The workspace does not let users rewrite machine telemetry.
                    </p>
                  </details>
                  <details>
                    <summary>Are sample records real production data?</summary>
                    <p>
                      Sample records are labelled and saved in this workspace.
                      Check the record labels before using information for
                      operational decisions.
                    </p>
                  </details>
                  <details>
                    <summary>How do I get help with account or device access?</summary>
                    <p>
                      Contact your system operator. The in-app support request
                      isn’t connected yet, so it won’t send a message.
                    </p>
                  </details>
                </div>
              </section>
            </div>
          )}
        {dialog?.kind === "support" && (
          <div className="space-y-4">
            <div className="unavailable-action">
              <LifeBuoy size={22} />
              <span>
                <strong>Support submission is not connected yet</strong>
                <small>
                  The request form will be enabled after an Admin IT support
                  destination and response process are configured.
                </small>
              </span>
            </div>
            <label className="field">
              Affected area
              <select disabled defaultValue="">
                <option value="">Select an area…</option>
                <option>Production</option>
                <option>Alerts</option>
                <option>Review</option>
                <option>Sensors & equipment</option>
                <option>Account access</option>
              </select>
            </label>
            <label className="field">
              What happened?
              <textarea disabled rows={4} placeholder="Describe the problem and expected result" />
            </label>
            <Btn disabled className="w-full">Send support request</Btn>
          </div>
        )}
        {dialog?.kind === "incident-report" && <IncidentForm data={data} busy={busy} onCancel={close} onSave={async (values) => {
          await mutate(async () => {
            const response = await apiFetch(`/api/v1/devices/${values.device_id}/issues`, {
              method: "POST", headers: {"Content-Type": "application/json"},
              body: JSON.stringify({...values, device_id: undefined, batch_id: values.batch_id ? Number(values.batch_id) : null}), signal: AbortSignal.timeout(15000),
            });
            const result = await response.json();
            if (!response.ok) throw new Error(typeof result.detail === "string" ? result.detail : "Issue could not be saved. Check the fields and try again.");
            return {error: null};
          }, "Issue saved in Alerts.");
        }} />}
        {dialog?.kind === "notifications" &&
          (notificationAlerts.length ? (
            <div className="space-y-3">
              <div className="notification-toolbar"><p>{unreadAlerts.length} unread. Reading a notification does not resolve the issue.</p><Btn variant="ghost" disabled={busy || !unreadAlerts.length} onClick={() => void markNotificationsRead()}>Mark all as read</Btn></div>
              {notificationAlerts.map((a) => (
                <button
                  key={a.id}
                  className={`alert-row notification-alert ${a.severity}`}
                  onClick={() => open({ kind: "alert", alert: a })}
                >
                  <span className={`alert-symbol ${a.severity}`} aria-hidden="true">
                    <Bell size={18} />
                  </span>
                  <span className="min-w-0 flex-1 text-left">
                    <strong>{a.title}</strong>
                    {a.message && (
                      <span className="notification-message">{a.message}</span>
                    )}
                    <span className="notification-meta">
                      <small>{date(a.created_at)}</small>
                      <span className={`notification-severity ${a.severity}`}>
                        {a.severity === "critical"
                          ? "Critical"
                          : a.severity === "warning"
                            ? "Warning"
                            : "Info"}
                      </span>
                    </span>
                  </span>
                  <ChevronRight size={16} />
                </button>
              ))}
            </div>
          ) : (
            <Empty text="You’re all caught up. No new notifications." />
          ))}
        {dialog?.kind === "alert" && (
          <div className="space-y-4">
            <Status value={dialog.alert!.status} />
            <p className="text-sm font-semibold">
              {dialog.alert!.batch_id
                ? `Batch ${batchName(dialog.alert!.batch_id)}`
                : "No batch is linked to this alert"}
            </p>
            <dl className="detail-grid">
              <div>
                <dt>Category</dt>
                <dd>{dialog.alert!.category.replaceAll("_", " ")}</dd>
              </div>
              <div>
                <dt>Severity</dt>
                <dd>{dialog.alert!.severity}</dd>
              </div>
            </dl>
            <p className="whitespace-pre-line">{dialog.alert!.message}</p>
            <section className="rounded-xl bg-secondary p-4">
              <h3 className="font-semibold">Recommended action</h3>
              <p className="mt-1 text-sm">
                {dialog.alert!.recommended_action ||
                  "Inspect the device and review its latest readings."}
              </p>
            </section>
            <p className="text-xs text-muted-foreground">
              {date(dialog.alert!.created_at)}
            </p>
            {operator && dialog.alert!.status !== "resolved" && (
              <div className="flex gap-3">
                <Btn
                  disabled={busy || dialog.alert!.status === "acknowledged"}
                  variant="outline"
                  onClick={() =>
                    void mutate(
                      () =>
                        supabase
                          .from("alerts")
                          .update({ status: "acknowledged" })
                          .eq("id", dialog.alert!.id)
                          .select()
                          .single(),
                      "Alert acknowledged.",
                    )
                  }
                >
                  Acknowledge
                </Btn>
                <Btn
                  disabled={busy}
                  onClick={() =>
                    void mutate(
                      () =>
                        supabase
                          .from("alerts")
                          .update({ status: "resolved" })
                          .eq("id", dialog.alert!.id)
                          .select()
                          .single(),
                      "Alert resolved.",
                    )
                  }
                >
                  Resolve
                </Btn>
              </div>
            )}
          </div>
        )}
        {dialog?.kind === "evaluation-details" && (
          <div className="space-y-5">
            <dl className="detail-grid">
              <div>
                <dt>Batch</dt>
                <dd>{batchName(dialog.evaluation!.batch_id)}</dd>
              </div>
              <div>
                <dt>Human assessment</dt>
                <dd><Rating value={dialog.evaluation!.rating} /></dd>
              </div>
              <div>
                <dt>Submitted</dt>
                <dd>{date(dialog.evaluation!.created_at)}</dd>
              </div>
              <div>
                <dt>Evaluator qualification</dt>
                <dd>Not yet verified</dd>
              </div>
            </dl>
            <section className="rounded-xl bg-secondary p-4">
              <h3 className="font-semibold">Observations</h3>
              <p className="mt-1 text-sm">
                {dialog.evaluation!.comments || "No observations provided."}
              </p>
            </section>
            <div className="unavailable-action">
              <span>
                <strong>Edit or delete evaluation</strong>
                <small>
                  These actions remain unavailable until audit-history and
                  correction rules are implemented.
                </small>
              </span>
              <div className="flex gap-2">
                <Btn variant="outline" disabled>Edit</Btn>
                <Btn variant="outline" disabled>Delete</Btn>
              </div>
            </div>
          </div>
        )}
        {dialog?.kind === "batch-details" && (
          <div className="space-y-6">
            {/* 1. Header Summary */}
            <div className="rounded-2xl border border-border/80 bg-secondary/30 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                <div className="flex items-center gap-3">
                  <span className="text-xl font-bold text-foreground">
                    {dialog.batch!.code}
                  </span>
                  <Status value={dialog.batch!.stage} />
                  <Status value={dialog.batch!.status} />
                </div>
                <div className="text-xs text-muted-foreground">
                  Owner: <strong>Operator #{dialog.batch!.owner_id}</strong>
                </div>
              </div>
              <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div>
                  <dt className="text-muted-foreground">Crop / Seed</dt>
                  <dd className="font-semibold text-foreground">
                    {dialog.batch!.seed_type}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Started</dt>
                  <dd className="font-semibold text-foreground">
                    {date(dialog.batch!.started_at)}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Target Harvest</dt>
                  <dd className="font-semibold text-foreground">
                    {date(dialog.batch!.target_harvest_at)}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Average Rating</dt>
                  <dd className="font-semibold text-foreground">
                    {(() => {
                      const bEvals = data.evaluations.filter(
                        (e) => e.batch_id === dialog.batch!.id,
                      );
                      if (!bEvals.length) return "Unrated";
                      const avg = Math.round(
                        bEvals.reduce((s, e) => s + e.rating, 0) / bEvals.length,
                      );
                      return `${avg}/5 ★ (${bEvals.length})`;
                    })()}
                  </dd>
                </div>
              </dl>
              {dialog.batch!.notes && (
                <p className="mt-3 text-xs text-muted-foreground bg-card/60 p-2.5 rounded-xl border border-border/40">
                  <strong>Notes:</strong> {dialog.batch!.notes}
                </p>
              )}
            </div>

            {/* 2. Latest Chamber Telemetry Snapshot */}
            <div>
              <h3 className="text-sm font-bold text-foreground mb-2 flex items-center gap-2">
                <Activity size={16} className="text-primary" />
                Current Chamber Environment
              </h3>
              {currentReading ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-center">
                  <div className="p-2.5 rounded-xl bg-card border border-border/80">
                    <span className="block text-xs text-muted-foreground">
                      Air Temp
                    </span>
                    <strong className="text-sm text-foreground">
                      {currentReading.temperature_c ?? "—"} °C
                    </strong>
                  </div>
                  <div className="p-2.5 rounded-xl bg-card border border-border/80">
                    <span className="block text-xs text-muted-foreground">
                      Humidity
                    </span>
                    <strong className="text-sm text-foreground">
                      {currentReading.humidity_percent ?? "—"} %
                    </strong>
                  </div>
                  <div className="p-2.5 rounded-xl bg-card border border-border/80">
                    <span className="block text-xs text-muted-foreground">
                      Fresh Water
                    </span>
                    <strong className="text-sm text-foreground">
                      {currentReading.water_level_percent ?? "—"} %
                    </strong>
                  </div>
                  <div className="p-2.5 rounded-xl bg-card border border-border/80">
                    <span className="block text-xs text-muted-foreground">
                      Water Temp
                    </span>
                    <strong className="text-sm text-foreground">
                      {currentReading.water_temperature_c ?? "—"} °C
                    </strong>
                  </div>
                  <div className="p-2.5 rounded-xl bg-card border border-border/80">
                    <span className="block text-xs text-muted-foreground">
                      Light Level
                    </span>
                    <strong className="text-sm text-foreground">
                      {currentReading.light_lux ?? "—"} lux
                    </strong>
                  </div>
                  <div className="p-2.5 rounded-xl bg-card border border-border/80">
                    <span className="block text-xs text-muted-foreground">
                      Wastewater
                    </span>
                    <strong className="text-sm text-foreground">
                      {currentReading.wastewater_level_percent ?? "—"} %
                    </strong>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">
                  No telemetry recorded for this batch's chamber yet.
                </p>
              )}
            </div>

            {/* 3. Watering History for this Batch */}
            <div>
              <h3 className="text-sm font-bold text-foreground mb-2 flex items-center gap-2">
                <Droplets size={16} className="text-blue-500" />
                Irrigation Delivered to {dialog.batch!.code}
              </h3>
              {(() => {
                const batchWatering = data.watering.filter(
                  (w) => w.batch_id === dialog.batch!.id,
                );
                if (!batchWatering.length) {
                  return (
                    <p className="text-xs text-muted-foreground">
                      No watering events logged for this batch.
                    </p>
                  );
                }
                return (
                  <div className="rounded-xl border border-border/80 overflow-hidden">
                    <table className="record-table text-xs">
                      <thead>
                        <tr>
                          <th>Volume</th>
                          <th>Duration</th>
                          <th>Time</th>
                        </tr>
                      </thead>
                      <tbody>
                        {batchWatering.slice(0, 5).map((w) => (
                          <tr key={w.id}>
                            <td>{(w.volume_ml / 1000).toFixed(2)} L</td>
                            <td>{w.duration_seconds}s</td>
                            <td>{date(w.occurred_at)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                );
              })()}
            </div>

            {/* 4. Acceptance Evidence for this Batch */}
            <div>
              <h3 className="text-sm font-bold text-foreground mb-2 flex items-center gap-2">
                <CheckCircle2 size={16} className="text-emerald-500" />
                Evidence & Verification Checks
              </h3>
              {(() => {
                const batchEvidence = data.evidence.filter(
                  (e) => e.batch_id === dialog.batch!.id,
                );
                if (!batchEvidence.length) {
                  return (
                    <p className="text-xs text-muted-foreground">
                      No evidence records logged for this batch.
                    </p>
                  );
                }
                return (
                  <div className="rounded-xl border border-border/80 overflow-hidden">
                    <table className="record-table text-xs">
                      <thead>
                        <tr>
                          <th>Test</th>
                          <th>Category</th>
                          <th>Result</th>
                          <th>Notes</th>
                        </tr>
                      </thead>
                      <tbody>
                        {batchEvidence.map((e) => (
                          <tr key={e.id}>
                            <td>
                              <strong>{e.title}</strong>
                            </td>
                            <td>{e.category.replaceAll("_", " ")}</td>
                            <td>
                              <Status value={e.result} />
                            </td>
                            <td>{e.notes}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                );
              })()}
            </div>

            {/* 5. Evaluations & Quality Ratings */}
            <div>
              <h3 className="text-sm font-bold text-foreground mb-2 flex items-center gap-2">
                <Star size={16} className="text-amber-500" />
                Human Quality Evaluations
              </h3>
              {(() => {
                const batchEvals = data.evaluations.filter(
                  (e) => e.batch_id === dialog.batch!.id,
                );
                return (
                  <div className="space-y-3">
                    {batchEvals.length > 0 ? (
                      batchEvals.map((ev) => (
                        <div
                          key={ev.id}
                          className="p-3 rounded-xl bg-card border border-border/80 text-xs space-y-1"
                        >
                          <div className="flex items-center justify-between">
                            <Rating value={ev.rating} />
                            <span className="text-muted-foreground">
                              {date(ev.created_at)}
                            </span>
                          </div>
                          <p className="text-foreground">{ev.comments}</p>
                        </div>
                      ))
                    ) : (
                      <p className="text-xs text-muted-foreground">
                        No evaluations have been submitted for this batch yet.
                      </p>
                    )}

                    {evaluator && (
                      <div className="pt-3 border-t border-border/60">
                        <Btn
                          variant="outline"
                          className="w-full text-xs"
                          onClick={() =>
                            open({
                              kind: "evaluation",
                              batch_id: dialog.batch!.id,
                            })
                          }
                        >
                          <Star size={14} className="text-amber-500" />
                          Submit New Evaluation for {dialog.batch!.code}
                        </Btn>
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>

            {/* If Operator: stage / status update form */}
            {operator && dialog.batch!.status === "active" && (
              <div className="pt-4 border-t border-border/80">
                <h4 className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-3">
                  Update Batch Lifecycle
                </h4>
                <RecordForm onCancel={close}
                  busy={busy}
                  submitLabel="Save batch changes"
                  fields={[
                    {
                      name: "stage",
                      label: "Growth stage",
                      options: stages.map((s) => [s, s]),
                      value: dialog.batch!.stage,
                    },
                    {
                      name: "notes",
                      label: "Notes",
                      type: "textarea",
                      required: false,
                      value: dialog.batch!.notes ?? "",
                    },
                    {
                      name: "status",
                      label: "Status",
                      options: [
                        ["active", "Active"],
                        ["archived", "Archived"],
                      ],
                      value: dialog.batch!.status,
                    },
                  ]}
                  onSubmit={(values) =>
                    mutate(
                      () =>
                        supabase
                          .from("batches")
                          .update(values)
                          .eq("id", dialog.batch!.id)
                          .select()
                          .single(),
                      "Batch updated.",
                    )
                  }
                />
              </div>
            )}
          </div>
        )}
        {dialog?.kind === "superadmin-account-edit" && dialog.account && (
          <RecordForm onCancel={close}
            busy={busy}
            submitLabel="Update Account"
            fields={[
              {
                name: "first_name",
                label: "First Name",
                value: dialog.account.first_name || "",
              },
              {
                name: "last_name",
                label: "Last Name",
                value: dialog.account.last_name || "",
              },
              {
                name: "email",
                label: "Email Address",
                value: dialog.account.email,
              },
              {
                name: "role",
                label: "User Role",
                options: [
                  ["pending", "Pending"],
                  ["operator", "Operator"],
                  ["evaluator", "Evaluator"],
                  ["superadmin", "Superadmin"],
                ],
                value: dialog.account.role,
              },
              {
                name: "organization",
                label: "Organization / Facility",
                required: false,
                value: dialog.account.organization || "",
              },
              {
                name: "phone",
                label: "Phone Number",
                required: false,
                value: dialog.account.phone || "",
              },
            ]}
            onSubmit={async (values) => {
              setBusy(true);
              try {
                const savedAccount = await updateAccount(dialog.account!.id, {
                  first_name: values.first_name,
                  last_name: values.last_name,
                  email: values.email,
                  role: values.role,
                  organization: values.organization,
                  phone: values.phone,
                });
                setAccounts((current) => current.map((account) => account.id === savedAccount.id ? savedAccount : account));
                setToast("Account updated successfully.");
                setDialog(null);
                void reload();
              } catch (e) {
                setDialogError(errorMessage(e));
              } finally {
                setBusy(false);
              }
            }}
          />
        )}
        {dialog?.kind === "superadmin-account-delete" && dialog.account && (() => {
          const isSelf = dialog.account.id === profile.id;
          const isLastSuperadmin =
            (dialog.account.role === "superadmin" || dialog.account.role === "admin") &&
            accounts.filter((a) => a.role === "superadmin" || a.role === "admin").length <= 1;
          const cannotDelete = isSelf || isLastSuperadmin;

          return (
            <div className="space-y-4 pt-2">
              <div className="p-4 rounded-xl bg-destructive/10 border border-destructive/20 text-destructive flex items-start gap-3">
                <AlertTriangle size={20} className="shrink-0 mt-0.5" />
                <div className="text-sm">
                  <p className="font-semibold">
                    Are you sure you want to delete {dialog.account.display_name || dialog.account.email}?
                  </p>
                  <p className="mt-1 text-xs opacity-90 leading-relaxed">
                    This removes application profile #{dialog.account.id} ({dialog.account.role}) and
                    its access-request links. It does not disable the hosted sign-in identity.
                    Accounts with production or linked history cannot be removed. This action is audited.
                  </p>
                </div>
              </div>

              {isSelf && (
                <div className="p-3 rounded-lg bg-secondary text-xs text-muted-foreground flex items-center gap-2">
                  <span className="font-semibold text-amber-500">Notice:</span> You cannot delete your own active superadmin account.
                </div>
              )}

              {!isSelf && isLastSuperadmin && (
                <div className="p-3 rounded-lg bg-secondary text-xs text-muted-foreground flex items-center gap-2">
                  <span className="font-semibold text-amber-500">Notice:</span> Cannot delete the sole remaining superadmin account in the system.
                </div>
              )}

              <div className="flex justify-end gap-3 pt-3 border-t border-border/60">
                <Btn disabled={busy} variant="outline" onClick={close}>
                  Cancel
                </Btn>
                <button
                  type="button"
                  disabled={busy || cannotDelete}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      await deleteAccount(dialog.account!.id);
                      setAccounts((prev) => prev.filter((a) => a.id !== dialog.account!.id));
                      setToast("Account deleted successfully.");
                      setDialog(null);
                      void reload();
                    } catch (e) {
                      setDialogError(errorMessage(e));
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="px-4 py-2 rounded-lg text-xs font-semibold bg-destructive text-destructive-foreground hover:bg-destructive/90 disabled:opacity-40 transition-colors"
                >
                  {busy ? "Deleting..." : "Delete Account"}
                </button>
              </div>
            </div>
          );
        })()}
        {dialog?.kind === "superadmin-grant-serial" && (
          <RecordForm onCancel={close}
            busy={busy}
            submitLabel="Grant Serial ID"
            fields={[
              {
                name: "operator_id",
                label: "Assign to Operator",
                options: accounts
                  .filter((a) => a.role === "operator")
                  .map((a) => [
                    String(a.id),
                    `${a.display_name || a.email} (ID #${a.id})`,
                  ]),
                value: dialog.operator_id ? String(dialog.operator_id) : undefined,
              },
              {
                name: "serial_number",
                label: "Printed Hardware Serial Number",
                placeholder: "e.g. SS-CHAMBER-0001",
              },
              {
                name: "name",
                label: "Chamber Name / Equipment Label",
                placeholder: "e.g. Primary Production Chamber",
              },
            ]}
            onSubmit={async (values) => {
              setBusy(true);
              try {
                await grantDeviceSerial({
                  operator_id: Number(values.operator_id),
                  serial_number: values.serial_number.trim().toUpperCase(),
                  name: values.name.trim(),
                });
                setToast("Chamber serial ID granted to operator.");
                setDialog(null);
                void reload();
              } catch (e) {
                setDialogError(errorMessage(e));
              } finally {
                setBusy(false);
              }
            }}
          />
        )}
        {dialog?.kind === "superadmin-assign-evaluator" && (
          <RecordForm onCancel={close}
            busy={busy}
            submitLabel="Assign Evaluator"
            fields={[
              {
                name: "evaluator_id",
                label: "Evaluator Account",
                options: accounts
                  .filter((a) => a.role === "evaluator" || a.role === "pending")
                  .map((a) => [
                    String(a.id),
                    `${a.display_name || a.email} (ID #${a.id} · ${a.role})`,
                  ]),
                value: dialog.evaluator_id ? String(dialog.evaluator_id) : undefined,
              },
              {
                name: "operator_id",
                label: "Target Operator",
                options: accounts
                  .filter((a) => a.role === "operator")
                  .map((a) => [
                    String(a.id),
                    `${a.display_name || a.email} (ID #${a.id})`,
                  ]),
                value: dialog.operator_id ? String(dialog.operator_id) : undefined,
              },
            ]}
            onSubmit={async (values) => {
              setBusy(true);
              try {
                await assignEvaluator({
                  evaluator_id: Number(values.evaluator_id),
                  operator_id: Number(values.operator_id),
                });
                setToast("Evaluator assigned to operator successfully.");
                setDialog(null);
                void reload();
              } catch (e) {
                setDialogError(errorMessage(e));
              } finally {
                setBusy(false);
              }
            }}
          />
        )}
        {dialog?.kind === "operator-evaluator-edit" && dialog.evaluator && (
          <RecordForm onCancel={close}
            busy={busy}
            submitLabel="Update Evaluator"
            fields={[
              {
                name: "first_name",
                label: "First Name",
                value: dialog.evaluator.first_name || "",
              },
              {
                name: "last_name",
                label: "Last Name",
                value: dialog.evaluator.last_name || "",
              },
              {
                name: "email",
                label: "Email Address",
                value: dialog.evaluator.email,
              },
            ]}
            onSubmit={async (values) => {
              setBusy(true);
              try {
                const savedEvaluator = await updateOperatorEvaluator(dialog.evaluator!.id, {
                  first_name: values.first_name,
                  last_name: values.last_name,
                  email: values.email,
                });
                setOperatorEvaluators((current) => current.map((item) => item.id === savedEvaluator.id ? savedEvaluator : item));
                setToast("Evaluator details updated successfully.");
                setDialog(null);
                void reload();
              } catch (e) {
                setDialogError(errorMessage(e));
              } finally {
                setBusy(false);
              }
            }}
          />
        )}
        {dialog &&
          [
            "batch-create",
            "schedule",
            "evidence",
            "evaluation",
            "maintenance",
            "access",
          ].includes(dialog.kind) && (
            <RecordForm
              key={`${dialog.kind}-${dialog.batch_id ?? "all"}-${dialog.initial_rating ?? 0}`}
              busy={busy}
              fields={formFields(dialog.kind, data, dialog.batch_id, dialog.initial_rating)}
              onCancel={close}
              submitLabel={dialog.kind === "batch-create" ? "Create batch" : dialog.kind === "schedule" ? "Save irrigation plan" : dialog.kind === "maintenance" ? "Save maintenance record" : dialog.kind === "evaluation" ? "Save assessment" : dialog.kind === "evidence" ? "Save check" : "Grant access"}
              onSubmit={async (values) => {
                const payload: Record<string, unknown> = {
                  ...values,
                  owner_id: profile.id,
                };
                let table = "";
                if (dialog.kind === "batch-create") {
                  const normalizedCode = values.code.trim().toLowerCase();
                  if (
                    data.batches.some(
                      (batch) => batch.code.trim().toLowerCase() === normalizedCode,
                    )
                  ) {
                    setDialogError(
                      "That batch code already exists. Use a unique code before saving.",
                    );
                    return;
                  }
                  table = "batches";
                  payload.started_at = new Date(
                    values.started_at,
                  ).toISOString();
                  payload.target_harvest_at = values.target_harvest_at
                    ? new Date(values.target_harvest_at).toISOString()
                    : null;
                  if (
                    payload.target_harvest_at &&
                    String(payload.target_harvest_at) <
                    String(payload.started_at)
                  ) {
                    setDialogError(
                      "Harvest date must be after the start date.",
                    );
                    return;
                  }
                }
                if (dialog.kind === "access") {
                  let alreadyGranted = false;
                  await mutate(async () => {
                    const result = await supabase.rpc("grant_evaluator_access", {target_email: values.evaluator_email.trim().toLowerCase()});
                    alreadyGranted = Boolean(result.data?.already_granted);
                    return result;
                  }, () => alreadyGranted ? "This evaluator already has access." : "Evaluator access granted.");
                  return;
                }
                if (dialog.kind === "maintenance") {
                  table = "maintenance_records";
                  payload.device_id = Number(values.device_id);
                }
                if (dialog.kind === "schedule") {
                  table = "irrigation_schedules";
                  payload.device_id = Number(values.device_id);
                  payload.duration_seconds = Number(values.duration_seconds);
                  payload.next_run_at = new Date(
                    values.next_run_at,
                  ).toISOString();
                }
                if (dialog.kind === "evidence") {
                  table = "evidence_records";
                  payload.batch_id = values.batch_id
                    ? Number(values.batch_id)
                    : null;
                }
                if (dialog.kind === "evaluation") {
                  table = "evaluations";
                  delete payload.owner_id;
                  payload.evaluator_id = profile.id;
                  payload.batch_id = Number(values.batch_id);
                  payload.rating = Number(values.rating);
                }
                await mutate(
                  () => supabase.from(table).insert(payload).select().single(),
                  "Record saved.",
                );
              }}
            />
          )}
      </Modal>
      <AnimatePresence>
        {toast && (
          <motion.div
            className="app-toast"
            role="status"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
          >
            <CheckCircle2 size={19} />
            <span>{toast}</span>
            <button
              onClick={() => setToast("")}
              aria-label="Dismiss notification"
            >
              <X size={16} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function SectionTitle({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  return (
    <div className="section-title">
      <div>
        <h2>{title}</h2>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}
function Metric({
  icon,
  label,
  value,
  detail,
  onClick,
  targetLabel,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  detail: string;
  onClick?: () => void;
  targetLabel?: string;
}) {
  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="summary-card summary-card-interactive group relative"
        aria-label={`${label}: ${value}. ${detail}${targetLabel ? `. Click to open ${targetLabel}` : ""}`}
      >
        <div className="flex items-start justify-between">
          <span className="summary-icon">{icon}</span>
          <ChevronRight
            size={16}
            className="text-muted-foreground opacity-30 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all mt-1"
            aria-hidden="true"
          />
        </div>
        <p>{label}</p>
        <strong>{value}</strong>
        <small>{detail}</small>
      </button>
    );
  }
  return (
    <section className="summary-card">
      <span className="summary-icon">{icon}</span>
      <p>{label}</p>
      <strong>{value}</strong>
      <small>{detail}</small>
    </section>
  );
}
function Status({ value }: { value: string }) {
  return (
    <span className={`record-status status-${value}`}>
      {value.replaceAll("_", " ")}
    </span>
  );
}
function Rating({ value }: { value: number }) {
  return (
    <span className="rating-display" aria-label={`${value} out of 5`}>
      {Array.from({ length: 5 }, (_, index) => (
        <Star
          key={index}
          size={15}
          fill={index < value ? "currentColor" : "none"}
          aria-hidden="true"
        />
      ))}
      <span>{value}/5</span>
    </span>
  );
}
function Empty({ text }: { text: string }) {
  return (
    <div className="empty-state">
      <Sprout size={30} />
      <p>{text}</p>
    </div>
  );
}
function DataTable({
  headings,
  rows,
  empty,
}: {
  headings: string[];
  rows: ReactNode[][];
  empty: string;
}) {
  const pageSize = 10;
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const [page, setPage] = useState(1);
  useEffect(() => {
    setPage((current) => Math.min(current, pageCount));
  }, [pageCount]);
  if (!rows.length) return <Empty text={empty} />;
  const firstRow = (page - 1) * pageSize;
  const visibleRows = rows.slice(firstRow, page * pageSize);
  const pageNumbers: (number | "start-ellipsis" | "end-ellipsis")[] = [];
  if (pageCount <= 5) {
    pageNumbers.push(...Array.from({length: pageCount}, (_, index) => index + 1));
  } else {
    const start = Math.max(2, page === pageCount ? pageCount - 2 : page - 1);
    const end = Math.min(pageCount - 1, page === 1 ? 3 : page + 1);
    pageNumbers.push(1);
    if (start > 2) pageNumbers.push("start-ellipsis");
    for (let number = start; number <= end; number++) pageNumbers.push(number);
    if (end < pageCount - 1) pageNumbers.push("end-ellipsis");
    pageNumbers.push(pageCount);
  }
  return (
    <>
      <div
        className="record-table-wrap"
        tabIndex={0}
        aria-label="Scrollable records"
      >
        <table className="record-table">
          <thead>
            <tr>
              {headings.map((h) => (
                <th scope="col" key={h}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((row, index) => (
              <tr key={(page - 1) * pageSize + index}>
                {row.map((cell, i) => (
                  <td key={i} data-label={headings[i]}>
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="table-pagination">
        <p className="table-pagination-summary" aria-live="polite">Showing {firstRow + 1}-{Math.min(page * pageSize, rows.length)} of {rows.length} loaded records</p>
        {pageCount > 1 && <nav aria-label="Table pages">
          <span className="sr-only" aria-live="polite">Page {page} of {pageCount}</span>
          <button type="button" disabled={page === 1} onClick={() => setPage(page - 1)}>
            Previous
          </button>
          {pageNumbers.map((item) => typeof item === "string"
            ? <span key={item} className="table-pagination-ellipsis" aria-hidden="true">…</span>
            : <button key={item} type="button" aria-label={`Go to page ${item}`} aria-current={page === item ? "page" : undefined} onClick={() => setPage(item)}>{item}</button>)}
          <button
            type="button"
            disabled={page === pageCount}
            onClick={() => setPage(page + 1)}
          >
            Next
          </button>
        </nav>}
      </div>
    </>
  );
}
function nextBatchCode(data: WorkspaceData) {
  const used = new Set(data.batches.map((batch) => batch.code.toLowerCase()));
  let number = 1;
  while (used.has(`mb-${String(number).padStart(3, "0")}`)) number++;
  return `MB-${String(number).padStart(3, "0")}`;
}

function IncidentForm({data, busy, onCancel, onSave}: {data: WorkspaceData; busy: boolean; onCancel: () => void; onSave: (values: Record<string, string>) => Promise<void>}) {
  const [requestId] = useState(() => crypto.randomUUID());
  const [deviceId, setDeviceId] = useState(data.devices.length === 1 ? String(data.devices[0].id) : "");
  const device = data.devices.find((item) => item.id === Number(deviceId));
  // Keep the batch list scoped to the chosen chamber's owner for admin workspaces.
  return <div onChange={(event) => {if (event.target instanceof HTMLSelectElement && event.target.name === "device_id") setDeviceId(event.target.value);}}>
    <RecordForm busy={busy} onCancel={onCancel} onSubmit={onSave} submitLabel="Save issue" description="Save an issue in Alerts so your team can follow up. This does not stop equipment or contact emergency services." fields={[
      {name: "request_id", label: "Report identifier", type: "hidden", value: requestId},
      {name: "device_id", label: "Chamber", value: deviceId, options: data.devices.filter((d) => !d.is_demo).map((d) => [String(d.id), d.name])},
      {name: "batch_id", label: "Affected batch", required: false, options: data.batches.filter((batch) => device && batch.owner_id === device.owner_id).map((batch) => [String(batch.id), batch.code])},
      {name: "situation", label: "What is happening?", type: "textarea", minLength: 10, maxLength: 1000, help: "Describe what you observed, using at least 10 characters."},
      {name: "component", label: "Affected part or location", placeholder: "For example, chamber door or water reservoir", minLength: 2, maxLength: 120},
      {name: "risk", label: "Type of issue", options: [["equipment", "Equipment problem"], ["water", "Water contamination"], ["pests", "Pests or contamination"], ["light", "Light leak"], ["compliance", "Procedure or compliance"]]},
      {name: "display_message", label: "Message on the device display", required: false, maxLength: 200},
      {name: "safe_action", label: "Action already taken", type: "textarea", minLength: 2, maxLength: 400, help: "Record only what was done. Write ‘None yet’ if no action has been taken."},
    ]} />
  </div>;
}

function formFields(
  kind: string,
  data: WorkspaceData,
  defaultBatchId?: number,
  initialRating?: number,
): Field[] {
  const device: Field = {
    name: "device_id",
    label: "Chamber",
    value: data.devices.length === 1 ? String(data.devices[0].id) : undefined,
    options: data.devices.map((d) => [String(d.id), d.name]),
  };
  const batch: Field = {
    name: "batch_id",
    label: "Batch",
    options: data.batches.map((b) => [String(b.id), b.code]),
    value: defaultBatchId ? String(defaultBatchId) : data.batches.length === 1 ? String(data.batches[0].id) : undefined,
  };
  const notes: Field = { name: "notes", label: "Notes", type: "textarea" };
  return (
    (
      {
        "batch-create": [
          { name: "code", label: "Batch code", value: nextBatchCode(data), help: "A unique code for this growing cycle. You can change the suggested code." },
          { name: "seed_type", label: "Crop", value: "Mung beans" },
          { name: "started_at", label: "Start date", type: "datetime-local", value: localDateTime(), help: "Dates and times use your local time zone." },
          {
            name: "target_harvest_at",
            label: "Target harvest (optional)",
            type: "datetime-local",
            required: false,
          },
          { ...notes, required: false },
        ],
        access: [
          {
            name: "evaluator_email",
            label: "Evaluator’s account email",
            type: "email",
          },
        ],
        maintenance: [device, notes],
        schedule: [
          device,
          { name: "next_run_at", label: "Planned time", type: "datetime-local", value: localDateTime(new Date(Date.now() + 3600000)), help: "Save a plan for the operator. This does not send a pump command." },
          {
            name: "duration_seconds",
            label: "Duration (seconds)",
            type: "number",
            min: 1,
            max: 600,
            help: "Enter 1 to 600 seconds. Confirm the duration using your approved irrigation procedure.",
          },
        ],
        evidence: [
          { ...batch, required: false },
          { name: "title", label: "Test title" },
          {
            name: "category",
            label: "Category",
            options: [
              ["calibration", "Calibration"],
              ["irrigation", "Irrigation"],
              ["safety", "Safety"],
              ["offline_sync", "Offline sync"],
            ],
          },
          {
            name: "result",
            label: "Result",
            options: [
              ["passed", "Passed"],
              ["failed", "Failed"],
              ["pending", "Pending"],
            ],
          },
          notes,
        ],
        evaluation: [
          batch,
          {
            name: "rating",
            label: "Human assessment",
            type: "rating",
            value: initialRating ? String(initialRating) : undefined,
          },
          {
            name: "comments",
            label: "Observations or disagreement with machine data",
            type: "textarea",
          },
        ],
      } as Record<string, Field[]>
    )[kind] ?? []
  );
}
function Preferences({
  userId,
  onChange,
}: {
  userId: number;
  onChange: (values: {
    alerts_enabled: boolean;
    harvest_enabled: boolean;
  }) => void;
}) {
  const [values, setValues] = useState<{
    alerts_enabled: boolean;
    harvest_enabled: boolean;
  } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    supabase
      .from("notification_preferences")
      .select("alerts_enabled,harvest_enabled")
      .eq("user_id", userId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) setError(error.message);
        else setValues(data ?? { alerts_enabled: true, harvest_enabled: true });
      });
    return () => {
      active = false;
    };
  }, [userId]);
  async function toggle(key: "alerts_enabled" | "harvest_enabled") {
    if (!values) return;
    setBusy(true);
    setError("");
    const next = { ...values, [key]: !values[key] };
    const { error } = await supabase
      .from("notification_preferences")
      .upsert({ user_id: userId, ...next });
    if (error) setError(error.message);
    else {
      setValues(next);
      onChange(next);
    }
    setBusy(false);
  }
  return (
    <div className="space-y-4">
      {error && (
        <p role="alert" className="feedback-error">
          {error}
        </p>
      )}
      {values
        ? (["alerts_enabled", "harvest_enabled"] as const).map((key) => (
          <label
            key={key}
            className="flex items-center justify-between gap-3 text-sm"
          >
            <span>
              {key === "alerts_enabled"
                ? "In-app alert notifications"
                : "Harvest notifications"}
            </span>
            <input
              type="checkbox"
              checked={values[key]}
              disabled={busy}
              onChange={() => void toggle(key)}
              className="h-5 w-5 accent-emerald-600"
            />
          </label>
        ))
        : !error && <p>Loading preferences…</p>}
      <p className="text-xs text-muted-foreground">
        Preferences are saved to your account. Alert history is always
        available.
      </p>
    </div>
  );
}
