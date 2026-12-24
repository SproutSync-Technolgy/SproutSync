import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  BadgeCheck,
  Bell,
  Boxes,
  Clock,
  CornerDownLeft,
  Cpu,
  DatabaseBackup,
  FileBarChart,
  Flag,
  KeyRound,
  LifeBuoy,
  Microscope,
  Network,
  ScrollText,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import {
  ADMIN_ROUTE_ALIASES,
  ROLE_LABEL,
  can,
  navItems,
  type Role,
} from "../lib/core";
import { useHotkey } from "../lib/hooks";
import { usePersistedState } from "../lib/query";
import { chamberFor, scopeBatches, useStore, userById } from "../lib/store";
import { useTelemetry } from "../lib/telemetry";
import { EmptyState, IconButton, Kbd, cn } from "../components/kit";
import { useWorkspace } from "./Workspace";

interface PaletteItem {
  id: string;
  group: string;
  label: string;
  sub: string;
  icon: LucideIcon;
  keywords?: string;
  onPick: () => void;
}

interface RecentEntry {
  id: string;
  label: string;
  sub: string;
  route: string;
  query?: string;
}

function Highlight({ text, needle }: { text: string; needle: string }) {
  const clean = needle.trim();
  if (!clean) return <>{text}</>;
  const idx = text.toLowerCase().indexOf(clean.toLowerCase());
  if (idx === -1) return <>{text}</>;
  return (
    <>
      {text.slice(0, idx)}
      <span className="rounded bg-sprout-200 px-0.5 text-forest-900">
        {text.slice(idx, idx + clean.length)}
      </span>
      {text.slice(idx + clean.length)}
    </>
  );
}

const ADMIN_SUBPAGES: { key: string; label: string; sub: string; route: string; query?: string; icon: LucideIcon; keywords: string }[] = [
  { key: "sub-growers-dir", label: "Growers directory", sub: "Accounts & access · Growers tab", route: "accounts", query: "?tab=growers", icon: Users, keywords: "growers operators accounts list" },
  { key: "sub-evals-dir", label: "Evaluators directory", sub: "Accounts & access · Evaluators tab", route: "accounts", query: "?tab=evaluators", icon: Microscope, keywords: "evaluators accounts list" },
  { key: "sub-admins-dir", label: "Admins & Superadmins", sub: "Accounts & access · Admins tab", route: "accounts", query: "?tab=admins", icon: ShieldCheck, keywords: "superadmin administrators 2fa invite" },
  { key: "sub-roles", label: "Roles, permissions & controller grants", sub: "Accounts & access · Roles tab", route: "accounts", query: "?tab=roles", icon: KeyRound, keywords: "assign controller evaluator grant" },
  { key: "sub-support", label: "Support inbox & appeals", sub: "Trust & support · Support tab", route: "trust", query: "?tab=support", icon: LifeBuoy, keywords: "tickets help appeals" },
  { key: "sub-listings", label: "Listings & buyer reports", sub: "Trust & support · Moderation tab", route: "trust", query: "?tab=reports", icon: Flag, keywords: "moderation store warn hide" },
  { key: "sub-readings", label: "Live sensor readings", sub: "Batches & readings · Readings tab", route: "operations", query: "?tab=readings", icon: Activity, keywords: "telemetry temperature humidity tank" },
  { key: "sub-reports", label: "Export CSV reports", sub: "Audit & reports · Reports tab", route: "audit", query: "?tab=reports", icon: FileBarChart, keywords: "download spreadsheet csv" },
  { key: "sub-services", label: "Backups & services health", sub: "System · Services tab", route: "system", query: "?tab=services", icon: DatabaseBackup, keywords: "snapshot backup uptime" },
  { key: "sub-evidence", label: "Acceptance evidence checklist", sub: "System · Evidence tab", route: "system", query: "?tab=evidence", icon: BadgeCheck, keywords: "hardware tests verification" },
];

export function CommandPalette() {
  const { role, go } = useWorkspace();
  const { db, me, adminRoster } = useStore();
  const tel = useTelemetry();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [activeIdx, setActiveIdx] = useState(0);
  const [recents, setRecents] = usePersistedState<RecentEntry[]>(`sproutsync:cmd-recents:${role}`, []);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const close = useCallback(() => {
    setOpen(false);
    setQ("");
    setActiveIdx(0);
  }, []);

  useHotkey("k", (e) => {
    e.preventDefault();
    setOpen((prev) => !prev);
  });

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    requestAnimationFrame(() => inputRef.current?.focus());
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, close]);

  const recordRecent = useCallback(
    (entry: RecentEntry) => {
      setRecents((prev) => [entry, ...prev.filter((r) => r.id !== entry.id)].slice(0, 5));
    },
    [setRecents],
  );

  const goAndSave = useCallback(
    (id: string, label: string, sub: string, route: string, query = "") => {
      recordRecent({ id, label, sub, route, query });
      go(route, query);
      close();
    },
    [go, recordRecent, close],
  );

  const raw = q.trim();
  const prefix = raw.startsWith(">") || raw.startsWith("@") || raw.startsWith("#") || raw.startsWith("!") ? raw[0] : "";
  const needle = (prefix ? raw.slice(1) : raw).trim().toLowerCase();

  const results = useMemo<PaletteItem[]>(() => {
    const out: PaletteItem[] = [];
    const matches = (...fields: (string | undefined | null)[]) => {
      if (!needle) return true;
      const hay = fields.filter(Boolean).join(" ").toLowerCase();
      return needle.split(/\s+/).every((part) => hay.includes(part));
    };

    /* Quick actions (always available via > or general search) */
    if (!prefix || prefix === ">") {
      const actions: PaletteItem[] = role === "admin"
        ? [
            {
              id: "act-invite-admin",
              group: "Quick actions",
              label: "Invite administrator",
              sub: "Open Admins & Superadmins to invite a new admin",
              icon: ShieldCheck,
              keywords: "add admin superadmin invite",
              onPick: () => goAndSave("act-invite-admin", "Invite administrator", "Admins & Superadmins", "accounts", "?tab=admins&invite=1"),
            },
            {
              id: "act-assign-ctrl",
              group: "Quick actions",
              label: "Assign controller serial to grower",
              sub: "Open Roles & access grants",
              icon: Cpu,
              keywords: "esp32 serial grant device chamber",
              onPick: () => goAndSave("act-assign-ctrl", "Assign controller serial", "Roles & access", "accounts", "?tab=roles"),
            },
            {
              id: "act-pending-approvals",
              group: "Quick actions",
              label: "Review pending grower approvals",
              sub: `${db.applications.filter((a) => a.role === "operator" && a.status === "pending").length} grower applications waiting`,
              icon: BadgeCheck,
              keywords: "approve grower queue",
              onPick: () => goAndSave("act-pending-approvals", "Grower approvals", "Grower approvals", "verification"),
            },
            {
              id: "act-pending-evaluators",
              group: "Quick actions",
              label: "Review pending evaluator approvals",
              sub: `${db.applications.filter((a) => a.role === "evaluator" && a.status === "pending").length} evaluator applications waiting`,
              icon: Microscope,
              keywords: "approve evaluator accreditation queue",
              onPick: () => goAndSave("act-pending-evaluators", "Evaluator approvals", "Evaluator approvals", "accreditation"),
            },
            {
              id: "act-offline-chambers",
              group: "Quick actions",
              label: "Filter offline chambers",
              sub: "Jump directly to unhealthy IoT controllers",
              icon: Network,
              keywords: "offline delayed disconnected chamber fleet",
              onPick: () => goAndSave("act-offline-chambers", "Offline chambers", "Chambers & devices", "chambers", "?q=status:offline"),
            },
          ]
        : [];
      actions
        .filter((a) => matches(a.label, a.sub, a.keywords))
        .forEach((a) => out.push(a));
    }

    if (!raw) {
      if (recents.length > 0) {
        const recentItems: PaletteItem[] = recents.map((r) => ({
          id: `recent-${r.id}`,
          group: "Recent",
          label: r.label,
          sub: r.sub,
          icon: Clock,
          onPick: () => {
            go(r.route, r.query ?? "");
            close();
          },
        }));
        return [...recentItems, ...out].slice(0, 10);
      }
      return out.slice(0, 8);
    }

    /* Pages & sub-tabs */
    if (!prefix) {
      navItems(role)
        .filter((n) => !n.perm || can(role, n.perm))
        .filter((n) => matches(n.label, n.key))
        .forEach((n) =>
          out.push({
            id: `page-${n.key}`,
            group: "Pages",
            label: n.label,
            sub: "Open section",
            icon: n.icon,
            onPick: () => goAndSave(`page-${n.key}`, n.label, "Open section", n.key),
          }),
        );

      if (role === "admin") {
        ADMIN_SUBPAGES.filter((s) => matches(s.label, s.sub, s.keywords)).forEach((s) =>
          out.push({
            id: s.key,
            group: "Pages",
            label: s.label,
            sub: s.sub,
            icon: s.icon,
            onPick: () => goAndSave(s.key, s.label, s.sub, s.route, s.query),
          }),
        );
      }
    }

    /* People: Accounts & Admins (@) */
    if (!prefix || prefix === "@") {
      if (can(role, "accounts.manage")) {
        db.users
          .filter((u) => u.role !== "admin" && matches(u.name, u.email, u.serialId, u.org, u.city, u.phone, u.role))
          .slice(0, 6)
          .forEach((u) =>
            out.push({
              id: `user-${u.id}`,
              group: u.role === "operator" ? "Operators (Growers)" : "Evaluators",
              label: u.name,
              sub: `${u.serialId} · ${ROLE_LABEL[u.role]} · ${u.org || u.email}`,
              icon: Users,
              onPick: () => goAndSave(`user-${u.id}`, u.name, `${ROLE_LABEL[u.role]} · ${u.serialId}`, "accounts", `?tab=${u.role === "operator" ? "growers" : "evaluators"}&id=${u.id}`),
            }),
          );

        adminRoster
          .filter((a) => matches(a.display_name, a.email, a.admin_level, "admin", "superadmin"))
          .slice(0, 4)
          .forEach((a) =>
            out.push({
              id: `admin-${a.id}`,
              group: "Admins & Superadmins",
              label: a.display_name || a.email,
              sub: `${a.admin_level} · ${a.email}`,
              icon: ShieldCheck,
              onPick: () => goAndSave(`admin-${a.id}`, a.display_name || a.email, a.admin_level, "accounts", `?tab=admins&adminId=${a.id}`),
            }),
          );
      }

      if (can(role, "verification.review")) {
        db.applications
          .filter((a) => {
            const u = userById(db, a.userId);
            return matches(u?.name, u?.email, a.org, a.city, a.proof, a.status, a.role);
          })
          .slice(0, 4)
          .forEach((a) => {
            const u = userById(db, a.userId);
            out.push({
              id: `app-${a.id}`,
              group: "Applications",
              label: `${u?.name ?? a.org} (${a.status})`,
              sub: `${a.role === "operator" ? "Grower" : "Evaluator"} · ${a.proof}`,
              icon: BadgeCheck,
              onPick: () =>
                goAndSave(
                  `app-${a.id}`,
                  u?.name ?? a.org,
                  `Application · ${a.proof}`,
                  a.role === "operator" ? "verification" : "accreditation",
                ),
            });
          });
      }

      if (can(role, "producers.view") && role !== "admin") {
        db.users
          .filter((u) => u.role === "operator" && u.status === "active" && matches(u.org, u.serialId, u.city, u.name))
          .slice(0, 4)
          .forEach((u) =>
            out.push({
              id: `grower-${u.id}`,
              group: "Growers",
              label: u.org || u.name,
              sub: u.city,
              icon: Users,
              onPick: () => goAndSave(`grower-${u.id}`, u.org || u.name, u.city, "producers"),
            }),
          );
      }
    }

    /* Chambers, Serials & Batches (#) */
    if (!prefix || prefix === "#") {
      if (can(role, "devices.registry")) {
        db.chambers
          .filter((c) => {
            const op = userById(db, c.operatorId);
            const snap = tel.snapshotFor(c.id);
            return matches(c.name, c.id, c.esp32Serial, c.gateway, c.location, op?.name, op?.org, snap.state);
          })
          .slice(0, 5)
          .forEach((c) => {
            const op = userById(db, c.operatorId);
            const snap = tel.snapshotFor(c.id);
            out.push({
              id: `chamber-${c.id}`,
              group: "Chambers & devices",
              label: c.name,
              sub: `${c.esp32Serial || c.id} · ${op?.org || op?.name || "Unassigned"} · ${!c.paired ? "Not paired" : snap.state}`,
              icon: Cpu,
              onPick: () => goAndSave(`chamber-${c.id}`, c.name, c.esp32Serial || c.id, "chambers", `?q=${encodeURIComponent(c.esp32Serial || c.name)}`),
            });
          });
      }

      if (can(role, "batch.view")) {
        scopeBatches(db, me)
          .filter((b) => matches(b.code, b.id, `tray ${b.tray}`, userById(db, b.operatorId)?.org))
          .slice(0, 5)
          .forEach((b) =>
            out.push({
              id: `batch-${b.id}`,
              group: "Batches",
              label: `${b.code ?? b.id} · ${b.tray ? `Tray ${b.tray}` : "Tray unassigned"}`,
              sub: userById(db, b.operatorId)?.org ?? "",
              icon: Boxes,
              onPick: () => goAndSave(`batch-${b.id}`, b.code ?? b.id, "Batch detail", `batches/${b.id}`),
            }),
          );
      }
    }

    /* Alerts, Reports & Support Tickets (!) */
    if (!prefix || prefix === "!") {
      if (can(role, "alert.view")) {
        db.alerts
          .filter((a) => (role !== "operator" || a.chamberId === chamberFor(db, me?.id)?.id) && matches(a.id, a.title, a.severity, a.state))
          .slice(0, 4)
          .forEach((a) =>
            out.push({
              id: `alert-${a.id}`,
              group: "Alerts",
              label: a.title,
              sub: `${a.severity} · ${a.state === "active" ? "Needs action" : a.state === "acknowledged" ? "Being handled" : "Resolved"}`,
              icon: Bell,
              onPick: () => goAndSave(`alert-${a.id}`, a.title, "Alerts", "alerts"),
            }),
          );
      }

      if (can(role, "support.manage")) {
        db.tickets
          .filter((t) => {
            const u = userById(db, t.userId);
            return matches(t.id, t.subject, t.message, t.status, t.kind, u?.name, u?.org);
          })
          .slice(0, 4)
          .forEach((t) =>
            out.push({
              id: `ticket-${t.id}`,
              group: "Support & reports",
              label: t.subject,
              sub: `${t.id} · ${t.kind === "appeal" ? "Appeal" : "Support"} · ${t.status}`,
              icon: LifeBuoy,
              onPick: () => goAndSave(`ticket-${t.id}`, t.subject, `Support · ${t.id}`, "trust", `?tab=support&id=${t.id}`),
            }),
          );
      }

      if (can(role, "moderation.manage")) {
        db.reports
          .filter((r) => matches(r.id, r.reason, r.details, r.status, userById(db, r.operatorId)?.org))
          .slice(0, 4)
          .forEach((r) =>
            out.push({
              id: `report-${r.id}`,
              group: "Support & reports",
              label: r.reason,
              sub: `Buyer report ${r.id} · ${r.status}`,
              icon: Flag,
              onPick: () => goAndSave(`report-${r.id}`, r.reason, `Report · ${r.id}`, "trust", `?tab=reports`),
            }),
          );
      }
    }

    return out.slice(0, 18);
  }, [raw, prefix, needle, role, db, me, adminRoster, tel, recents, go, close, goAndSave]);

  useEffect(() => {
    setActiveIdx(0);
  }, [q, open]);

  useEffect(() => {
    const activeEl = listRef.current?.querySelector<HTMLElement>(`[data-palette-idx="${activeIdx}"]`);
    activeEl?.scrollIntoView({ block: "nearest" });
  }, [activeIdx]);

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIdx((i) => (results.length ? (i + 1) % results.length : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIdx((i) => (results.length ? (i - 1 + results.length) % results.length : 0));
    } else if (e.key === "Enter" && results[activeIdx]) {
      e.preventDefault();
      results[activeIdx].onPick();
    }
  };

  const grouped = useMemo(() => {
    const map: [string, { item: PaletteItem; flatIndex: number }[]][] = [];
    const lookup = new Map<string, { item: PaletteItem; flatIndex: number }[]>();
    results.forEach((item, flatIndex) => {
      let arr = lookup.get(item.group);
      if (!arr) {
        arr = [];
        lookup.set(item.group, arr);
        map.push([item.group, arr]);
      }
      arr.push({ item, flatIndex });
    });
    return map;
  }, [results]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Open command palette (Ctrl+K)"
        className="mx-auto hidden h-10 w-full max-w-md items-center gap-2.5 rounded-full border border-line bg-white pl-3.5 pr-3 text-left text-sm text-stone-500 transition hover:border-emerald-300 hover:text-forest-900 md:flex"
      >
        <Search className="h-4 w-4 shrink-0 text-stone-400" />
        <span className="flex-1 truncate text-xs">
          {role === "admin" ? "Search pages, accounts, serials, tickets…" : "Search pages, batches, alerts…"}
        </span>
        <Kbd>Ctrl K</Kbd>
      </button>

      <IconButton icon={Search} label="Search (Ctrl+K)" onClick={() => setOpen(true)} className="md:hidden" />

      {open && (
        <div className="fixed inset-0 z-[80] flex items-start justify-center p-3 pt-[10vh] sm:p-6 sm:pt-[12vh]">
          <div className="fixed inset-0 bg-forest-950/55 backdrop-blur-xs" onClick={close} aria-hidden="true" />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Command palette"
            className="relative z-10 flex w-full max-w-xl flex-col overflow-hidden rounded-3xl border border-line bg-white shadow-2xl"
          >
            <div className="flex items-center gap-2.5 border-b border-line px-4 py-3">
              <Search className="h-4 w-4 shrink-0 text-emerald-700" />
              <input
                ref={inputRef}
                role="combobox"
                aria-expanded="true"
                aria-controls="cmd-palette-list"
                aria-autocomplete="list"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={onKeyDown}
                placeholder={
                  role === "admin"
                    ? "Jump to page, @person, #chamber/batch, !alert/ticket, or >action…"
                    : "Search pages, batches, alerts…"
                }
                className="min-w-0 flex-1 bg-transparent text-sm text-forest-900 outline-none placeholder:text-stone-400"
              />
              {q && (
                <button
                  type="button"
                  onClick={() => setQ("")}
                  aria-label="Clear query"
                  className="grid h-7 w-7 place-items-center rounded-full text-stone-400 hover:bg-stone-100 hover:text-stone-700"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={close}
                className="rounded-lg border border-line px-2 py-0.5 font-mono text-[10px] text-stone-500 hover:bg-canvas"
              >
                Esc
              </button>
            </div>

            {role === "admin" && (
              <div className="flex flex-wrap items-center gap-1.5 border-b border-line bg-canvas/50 px-4 py-2 text-[11px] text-stone-500">
                <span className="font-semibold text-stone-500">Scope:</span>
                {[
                  { p: "@", label: "@ People" },
                  { p: "#", label: "# Chambers & batches" },
                  { p: "!", label: "! Alerts & support" },
                  { p: ">", label: "> Actions" },
                ].map((chip) => (
                  <button
                    key={chip.p}
                    type="button"
                    onClick={() => {
                      setQ(prefix === chip.p ? "" : `${chip.p} `);
                      inputRef.current?.focus();
                    }}
                    className={cn(
                      "rounded-full border px-2 py-0.5 font-medium transition",
                      prefix === chip.p
                        ? "border-forest-900 bg-forest-900 text-white"
                        : "border-line bg-white text-stone-600 hover:border-emerald-300",
                    )}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
            )}

            <div id="cmd-palette-list" ref={listRef} role="listbox" className="max-h-[55vh] overflow-y-auto p-2">
              {grouped.length ? (
                grouped.map(([group, entries]) => (
                  <div key={group} className="mb-1.5 last:mb-0">
                    <p className="px-3 pb-1 pt-1.5 text-[10px] font-bold uppercase tracking-[0.08em] text-stone-500">
                      {group}
                    </p>
                    {entries.map(({ item, flatIndex }) => {
                      const active = flatIndex === activeIdx;
                      const I = item.icon;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          role="option"
                          aria-selected={active}
                          data-palette-idx={flatIndex}
                          onMouseEnter={() => setActiveIdx(flatIndex)}
                          onClick={item.onPick}
                          className={cn(
                            "flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition",
                            active ? "bg-emerald-50 text-forest-900" : "text-forest-900 hover:bg-canvas",
                          )}
                        >
                          <span
                            className={cn(
                              "grid h-8 w-8 shrink-0 place-items-center rounded-xl",
                              active ? "bg-forest-900 text-sprout-300" : "bg-canvas text-stone-500",
                            )}
                          >
                            <I className="h-4 w-4" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[13px] font-semibold">
                              <Highlight text={item.label} needle={needle} />
                            </span>
                            <span className="block truncate text-[11px] text-stone-500">
                              <Highlight text={item.sub} needle={needle} />
                            </span>
                          </span>
                          {active && <CornerDownLeft className="h-3.5 w-3.5 shrink-0 text-emerald-700" />}
                        </button>
                      );
                    })}
                  </div>
                ))
              ) : (
                <EmptyState
                  compact
                  icon={Search}
                  title="Nothing matches your query"
                  description="Try a grower name, ESP32 serial, ticket ID, or prefix like @, #, !, or >."
                />
              )}
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-line bg-canvas/40 px-4 py-2 text-[11px] text-stone-500">
              <span className="inline-flex items-center gap-2">
                <span><Kbd>↑</Kbd> <Kbd>↓</Kbd> navigate</span>
                <span><Kbd>↵</Kbd> open</span>
                <span><Kbd>Esc</Kbd> close</span>
              </span>
              {role === "admin" && (
                <span className="hidden items-center gap-1 sm:inline-flex">
                  <Sparkles className="h-3 w-3 text-emerald-600" />
                  All {Object.keys(ADMIN_ROUTE_ALIASES).length + 9} admin views indexed
                </span>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
