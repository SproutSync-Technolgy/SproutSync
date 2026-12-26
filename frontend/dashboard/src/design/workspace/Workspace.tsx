import { AccessManagement } from "./AccessManagement";
import { RecordedEvidence } from "./RecordedEvidence";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Bell, Boxes, CheckCheck, ChevronDown, ChevronRight, CloudOff, Cpu, HardDrive, KeyRound, LifeBuoy, Lock, LogOut, Menu, PanelLeftClose, PanelLeftOpen, RefreshCw, Settings, ShieldCheck, Timer, Users, Wifi, X, type LucideIcon, } from "lucide-react";
import { NAV, PAGE_GUIDES, ROLE_INFO, ROLE_LABEL, ROLE_TONE, can, canonicalNavKey, navItems, pageAllowed, pageLabel, passwordStrength, timeAgo, v, type PageGuide, type Role } from "../lib/core";
import { navigate, useHotkey, useIdleTimer, useNow, useOutside } from "../lib/hooks";
import { usePersistedState } from "../lib/query";
import { chamberFor, isRead, noticesFor, scopeBatches, useStore } from "../lib/store";
import { LIVE_CHAMBER, useTelemetry } from "../lib/telemetry";
import { Avatar, Badge, Button, Callout, EmptyState, Field, IconButton, Logo, Modal, PageSkeleton, PasswordInput, Progress, StatusDot, ToneIcon, cn, useConfirm, useToast } from "../components/kit";
import { CommandPalette } from "./CommandPalette";
import { EvaluatorOverview, OperatorOverview } from "./pages/Overview";
import { AlertsPage, DevicesPage, IrrigationPage, ReadingsPage } from "./pages/Monitoring";
import { BatchesPage, EvaluationsPage, ListingPage, ProducersPage } from "./pages/Production";
import { EvidencePage, LogsPage, ReportsPage } from "./pages/Records";
import { HelpPage, ProfilePage } from "./pages/Account";
import { BatchDetailPage } from "./pages/BatchDetail";
import { MyEvaluationsPage } from "./pages/Quality";
/* ---------------- Workspace context ---------------- */
interface WorkspaceValue {
    role: Role;
    page: string;
    sub?: string;
    go: (page: string, query?: string, opts?: {
        replace?: boolean;
    }) => void;
    guide?: PageGuide;
}
export const WorkspaceCtx = createContext<WorkspaceValue | null>(null);
export const useWorkspace = () => {
    const v = useContext(WorkspaceCtx);
    if (!v)
        throw new Error("useWorkspace must be used inside Workspace");
    return v;
};
export const WORKSPACE_NAME: Record<Role, string> = { operator: "Grower workspace", evaluator: "Evaluator workspace", admin: "Admin console" };
function renderPage(role: Role, page: string, sub?: string) {
    switch (page) {
        case "overview": return role === "operator" ? <OperatorOverview /> : <EvaluatorOverview />;
        case "readings": return <ReadingsPage />;
        case "batches": return sub ? <BatchDetailPage id={sub}/> : <BatchesPage />;
        case "irrigation": return <IrrigationPage />;
        case "alerts": return <AlertsPage />;
        case "devices": return <DevicesPage />;
        case "listing": return <ListingPage />;
        case "reports": return <ReportsPage />;
        case "logs": return <LogsPage />;
        case "evaluations": return role === "operator" ? <MyEvaluationsPage /> : <EvaluationsPage />;
        case "producers": return <ProducersPage />;
        case "evidence": return <div className="space-y-6"><EvidencePage /><RecordedEvidence/></div>;
        case "profile": return <div className="space-y-6"><ProfilePage />{role === "operator" && <AccessManagement />}</div>;
        case "help": return <HelpPage />;
        default: return null;
    }
}
export function AccessDenied({ onBack }: {
    onBack: () => void;
}) {
    return (<div className="mx-auto max-w-md rounded-[28px] border border-line bg-white p-8 text-center">
      <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-stone-100 text-stone-500"><Lock className="h-6 w-6"/></span>
      <h1 className="mt-4 text-lg font-bold text-forest-900">This page isn't part of your role</h1>
      <p className="mt-1 text-sm text-stone-500">Ask the administrator if you think you need access. Changing the web address never unlocks a page.</p>
      <Button className="mt-5" onClick={onBack}>Go to overview</Button>
    </div>);
}
export function Workspace({ page, sub, renderCustomPage }: {
    page: string;
    sub?: string;
    renderCustomPage?: (role: Role, page: string, sub?: string) => ReactNode;
}) {
    const { me, db, actions,loading:dataLoading } = useStore();
    const toast = useToast();
    const role = me!.role;
    const base = role === "admin" ? "/admin" : "/workspace";
    const go = useCallback((p: string, q = "", opts?: {
        replace?: boolean;
    }) => navigate(`${base}/${p}${q}`, opts), [base]);
    useEffect(() => { window.scrollTo({top:0}); }, [page, sub]);
    useEffect(()=>{if(dataLoading)return;const frame=requestAnimationFrame(()=>{const heading=document.querySelector<HTMLElement>("main h1");if(heading){heading.tabIndex=-1;heading.focus({preventScroll:true});}});return()=>cancelAnimationFrame(frame);},[dataLoading,page,sub]);
    const idle = useIdleTimer({
        timeoutMs: db.settings.sessionTimeoutMin * 60000,
        warnMs: 60000,
        enabled: true,
        onTimeout: async () => { await actions.signOut("idle"); navigate(role === "admin" ? "/" : "/"); },
    });
    const value = useMemo(() => ({ role, page, sub, go, guide: sub ? undefined : PAGE_GUIDES[role]?.[page] }), [role, page, sub, go]);
    const allowed = pageAllowed(role, page);
    return (<WorkspaceCtx.Provider value={value}>
      <Shell>
        {dataLoading ? <PageSkeleton /> : (<motion.div key={`${page}/${sub ?? ""}`} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}>
            {allowed ? (renderCustomPage ? renderCustomPage(role, page, sub) : renderPage(role, page, sub)) : <AccessDenied onBack={() => go("overview")}/>}
          </motion.div>)}
      </Shell>
      <Modal open={idle.warning} onClose={idle.stay} size="sm" icon={Timer} iconTone="amber" title="Are you still there?" footer={<><Button variant="outline" size="sm" onClick={async () => { await actions.signOut("user"); navigate("/"); }}>Sign out now</Button><Button size="sm" onClick={() => { idle.stay(); toast({ title: "You're still signed in", tone: "info" }); }}>Keep me signed in</Button></>}>
        <p className="text-sm text-stone-600">To protect your account, we'll sign you out in <span className="font-bold text-forest-900">{idle.secondsLeft} seconds</span> because nothing has happened for a while.</p>
        <Progress value={(idle.secondsLeft / 60) * 100} tone="amber" className="mt-4"/>
      </Modal>
    </WorkspaceCtx.Provider>);
}
/* ---------------- Shell ---------------- */
function useBadges() {
    const { role } = useWorkspace();
    const { me, db } = useStore();
    const chId = chamberFor(db, me?.id)?.id;
    const badges: Record<string, number> = { alerts: db.alerts.filter((a) => a.state === "active" && (role !== "operator" || a.chamberId === chId)).length };
    if (role === "admin") {
        const growerPending = db.applications.filter((a) => a.status === "pending" && a.role === "operator").length;
        const evalPending = db.applications.filter((a) => a.status === "pending" && a.role === "evaluator").length;
        const namePending = db.nameRequests.filter((n) => n.status === "pending").length;
        const openReports = db.reports.filter((r) => r.status === "open").length;
        const openTickets = db.tickets.filter((t) => t.status === "open").length;
        badges.approvals = growerPending + evalPending + namePending;
        badges.trust = openReports + openTickets;
        badges.verification = growerPending;
        badges.accreditation = evalPending;
        badges.moderation = openReports;
        badges.support = openTickets;
    }
    if (role === "evaluator")
        badges.evaluations = db.evaluations.filter((e) => (e.status === "pending" && (!e.evaluatorId || e.evaluatorId === me?.id)) || (e.status === "in_progress" && e.evaluatorId === me?.id)).length;
    return badges;
}
const MOBILE_TABS: Record<Role, { key: string; short: string }[]> = {
    operator: [
        { key: "overview", short: "Home" },
        { key: "batches", short: "Trays" },
        { key: "readings", short: "Monitor" },
        { key: "listing", short: "Store" },
    ],
    evaluator: [
        { key: "overview", short: "Home" },
        { key: "evaluations", short: "Checks" },
        { key: "producers", short: "Growers" },
        { key: "readings", short: "Readings" },
    ],
    admin: [
        { key: "overview", short: "Home" },
        { key: "verification", short: "Approvals" },
        { key: "accounts", short: "Accounts" },
        { key: "chambers", short: "Chambers" },
    ],
};
function MobileBottomNav({ onMore }: { onMore: () => void }) {
    const { role, page, go } = useWorkspace();
    const badges = useBadges();
    const items = navItems(role);
    const tabs = MOBILE_TABS[role]
        .map((t) => {
            const match = items.find((i) => i.key === t.key);
            return match ? { ...t, icon: match.icon } : null;
        })
        .filter((x): x is { key: string; short: string; icon: LucideIcon } => Boolean(x));
    const activeHub = canonicalNavKey(role, page);
    const tabKeys = new Set(tabs.map((t) => t.key));
    const moreActive = !tabKeys.has(activeHub);
    return (
      <nav
        aria-label="Primary mobile navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-line/90 bg-white/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_30px_-18px_rgba(14,42,32,0.28)] backdrop-blur-md lg:hidden"
      >
        <div className="mx-auto grid max-w-lg grid-cols-5 px-1 py-1">
          {tabs.map((t) => {
            const active = activeHub === t.key || (t.key === "verification" && activeHub === "accreditation");
            const count = t.key === "verification" && role === "admin"
                ? (badges.verification ?? 0) + (badges.accreditation ?? 0)
                : (badges[t.key] ?? 0);
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => go(t.key)}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-2xl px-1 transition",
                  active ? "text-emerald-800" : "text-stone-500 active:bg-canvas",
                )}
              >
                <span className={cn("relative grid h-7 w-11 place-items-center rounded-full transition", active && "bg-emerald-50")}>
                  <t.icon className={cn("h-[19px] w-[19px]", active ? "text-emerald-700" : "text-stone-500")} />
                  {count > 0 && (
                    <span className="absolute -right-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-amber-500 px-1 text-[9px] font-bold text-white">
                      {count > 9 ? "9+" : count}
                    </span>
                  )}
                </span>
                <span className={cn("text-[10px] leading-tight", active ? "font-bold text-forest-900" : "font-medium")}>
                  {t.short}
                </span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={onMore}
            className={cn(
              "relative flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-2xl px-1 transition",
              moreActive ? "text-emerald-800" : "text-stone-500 active:bg-canvas",
            )}
          >
            <span className={cn("grid h-7 w-11 place-items-center rounded-full transition", moreActive && "bg-emerald-50")}>
              <Menu className={cn("h-[19px] w-[19px]", moreActive ? "text-emerald-700" : "text-stone-500")} />
            </span>
            <span className={cn("text-[10px] leading-tight", moreActive ? "font-bold text-forest-900" : "font-medium")}>
              More
            </span>
          </button>
        </div>
      </nav>
    );
}
function Shell({ children }: {
    children: ReactNode;
}) {
    const { role, page, sub, go } = useWorkspace();
    const { workflowError, error, refresh } = useStore();
    const [drawer, setDrawer] = useState(false);
    const [collapsed, setCollapsed] = usePersistedState("sproutsync:sidebar-collapsed", false);
    const sidebar = useRef<HTMLElement>(null);
    const menuToggle = useRef<HTMLButtonElement>(null);
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key !== "[" || e.metaKey || e.ctrlKey || e.altKey) return;
            const tag = (document.activeElement?.tagName ?? "").toLowerCase();
            if (tag === "input" || tag === "textarea" || tag === "select" || (document.activeElement as HTMLElement | null)?.isContentEditable) return;
            e.preventDefault();
            setCollapsed((c) => !c);
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [setCollapsed]);
    useEffect(() => {
        if (!drawer) return;
        const previous = document.body.style.overflow;
        const desktop = window.matchMedia("(min-width: 64rem)");
        const close = () => setDrawer(false);
        const escape = (event: KeyboardEvent) => {
            if (event.key === "Escape") close();
        };
        document.body.style.overflow = "hidden";
        sidebar.current?.querySelector<HTMLButtonElement>("button[aria-label='Close navigation']")?.focus({preventScroll: true});
        desktop.addEventListener("change", close);
        document.addEventListener("keydown", escape);
        return () => {
            document.body.style.overflow = previous;
            desktop.removeEventListener("change", close);
            document.removeEventListener("keydown", escape);
            if (!desktop.matches) menuToggle.current?.focus({preventScroll:true});
        };
    }, [drawer]);
    useEffect(() => { setDrawer(false); }, [page]);
    const rail = collapsed && !drawer;
    return (<div className="min-h-screen bg-canvas text-forest-900">
      <AnimatePresence>{drawer && <motion.button aria-hidden="true" tabIndex={-1} className="fixed inset-0 z-40 bg-forest-950/50 lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setDrawer(false)}/>}</AnimatePresence>
      <aside ref={sidebar} id="workspace-menu" className={cn("ss-sidebar fixed inset-y-0 left-0 z-50 flex-col bg-forest-900 ss-grain text-forest-100 transition-[width] duration-200 lg:flex", rail ? "w-[74px]" : "w-[252px]", drawer ? "flex w-[264px]" : "hidden")} aria-label="Workspace navigation">
        <SidebarNav onClose={() => setDrawer(false)} collapsed={rail} onToggleCollapse={() => setCollapsed((c) => !c)}/>
      </aside>

      <div inert={drawer} className={cn("transition-[padding] duration-200", rail ? "lg:pl-[74px]" : "lg:pl-[252px]")}>
        <header className="sticky top-0 z-30 border-b border-line/80 bg-canvas/85 backdrop-blur-md">
          <div className="mx-auto flex h-16 w-full max-w-[1440px] items-center gap-3 px-3 sm:px-6 lg:px-8">
            <button ref={menuToggle} type="button" aria-label="Open navigation" aria-controls="workspace-menu" aria-expanded={drawer} onClick={() => setDrawer(true)} className="grid size-11 shrink-0 place-items-center rounded-full text-forest-900 hover:bg-forest-900/5 lg:hidden"><Menu className="size-5"/></button>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-forest-900 sm:hidden">{pageLabel(role, page)}</p>
              <p className="hidden items-center gap-1 truncate text-[11px] font-semibold text-stone-500 sm:flex">
                {WORKSPACE_NAME[role]}<ChevronRight className="h-3 w-3 shrink-0"/>
                {sub ? <><button onClick={() => go(page)} className="hover:text-emerald-700 hover:underline">{pageLabel(role, page)}</button><ChevronRight className="h-3 w-3 shrink-0"/><span className="text-stone-600">{sub}</span></> : <span className="text-stone-600">{pageLabel(role, page)}</span>}
              </p>
            </div>
            <CommandPalette />
            <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-2">
              {role === "operator" && <SyncStatus />}
              <Notifications />
              <AccountMenu />
            </div>
          </div>
        </header>
        <main className="mx-auto w-full max-w-[1440px] px-4 pb-24 pt-5 sm:px-6 lg:px-8 lg:py-8"><GooglePasswordPrompt />{(workflowError || error) && <Callout className="mb-5" tone="amber" title="Some records could not be loaded" action={<Button size="sm" variant="outline" onClick={refresh}>Try again</Button>}>{workflowError || error}</Callout>}{children}</main>
      </div>
      <MobileBottomNav onMore={() => setDrawer(true)} />
    </div>);
}
function GooglePasswordPrompt() {
    const { me, actions } = useStore();
    const toast = useToast();
    const storageKey = me ? `sproutsync:pw-prompt-dismissed:${me.id}` : "";
    const [open, setOpen] = useState(false);
    const [next, setNext] = useState("");
    const [again, setAgain] = useState("");
    const [err, setErr] = useState("");
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        if (!me || me.role === "admin" || me.hasPassword) {
            setOpen(false);
            return;
        }
        try {
            if (sessionStorage.getItem(storageKey) === "1") return;
        } catch { /* ignore storage errors */ }
        setOpen(true);
    }, [me?.id, me?.role, me?.hasPassword, storageKey]);

    if (!me || me.role === "admin" || me.hasPassword) return null;

    const dismiss = () => {
        try {
            if (storageKey) sessionStorage.setItem(storageKey, "1");
        } catch { /* ignore storage errors */ }
        setOpen(false);
    };

    const strength = passwordStrength(next);
    const save = async () => {
        setErr("");
        const passErr = v.password(next);
        if (passErr) return setErr(passErr);
        if (next !== again) return setErr("The two passwords don't match.");
        setBusy(true);
        const res = await actions.setPassword(next);
        setBusy(false);
        if (!res.ok) return setErr(res.error);
        toast({ title: "Password saved", description: "You can now sign in with either your email & password or Google." });
        setOpen(false);
        setNext("");
        setAgain("");
    };

    return (
      <Modal
        open={open}
        onClose={dismiss}
        icon={KeyRound}
        title="Create a SproutSync password"
        description="You’re signed in with Google. Add a password now so you can also sign in with your email and password after signing out."
        footer={
          <>
            <Button variant="outline" size="sm" onClick={dismiss} disabled={busy}>Skip for now</Button>
            <Button size="sm" loading={busy} onClick={save}>Save password</Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="New password" htmlFor="gp-next" required hint="8+ characters with upper and lower case letters and a number.">
            <PasswordInput id="gp-next" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password"/>
          </Field>
          {next && <div className="flex items-center gap-3"><Progress value={(strength.score / 4) * 100} size="sm" tone={strength.score >= 3 ? "green" : strength.score === 2 ? "amber" : "red"}/><span className="shrink-0 text-xs font-semibold text-stone-600">{strength.label}</span></div>}
          <Field label="Confirm password" htmlFor="gp-again" required>
            <PasswordInput id="gp-again" value={again} onChange={(e) => setAgain(e.target.value)} autoComplete="new-password"/>
          </Field>
          {err && <Callout tone="red">{err}</Callout>}
        </div>
      </Modal>
    );
}
function SidebarNav({ onClose, collapsed, onToggleCollapse }: {
    onClose: () => void;
    collapsed: boolean;
    onToggleCollapse: () => void;
}) {
    const { role, page, go } = useWorkspace();
    const badges = useBadges();
    const activeKey = canonicalNavKey(role, page);
    const [closedGroups, setClosedGroups] = useState<Record<string, boolean>>({});

    const toggleGroup = (section: string) =>
        setClosedGroups((prev) => ({ ...prev, [section]: !prev[section] }));

    return (<>
      <div className={cn("flex h-[68px] shrink-0 items-center gap-2", collapsed ? "justify-center px-2" : "px-4")}>
        <button onClick={() => { onClose(); go("overview"); }} aria-label="Go to overview" title={collapsed ? "SproutSync · Overview" : undefined}>
          <Logo size={34} light withText={!collapsed} subtitle={collapsed ? undefined : WORKSPACE_NAME[role]}/>
        </button>
        {!collapsed && (
          <button
            type="button"
            onClick={onToggleCollapse}
            title="Collapse sidebar ([)"
            aria-label="Collapse sidebar"
            className="ml-auto hidden h-8 w-8 place-items-center rounded-full text-forest-300 transition hover:bg-white/10 hover:text-white lg:grid"
          >
            <PanelLeftClose className="h-4 w-4"/>
          </button>
        )}
        <button onClick={onClose} className="ml-auto grid h-9 w-9 place-items-center rounded-full text-forest-200 hover:bg-white/10 lg:hidden" aria-label="Close navigation"><X className="h-5 w-5"/></button>
      </div>
      <nav className={cn("no-scrollbar overscroll-contain flex-1 overflow-y-auto pb-3 pt-1", collapsed ? "px-2" : "px-3")}>
        {NAV[role].map((g) => {
          const visibleItems = g.items.filter((i) => !i.perm || can(role, i.perm));
          if (!visibleItems.length) return null;
          const hasActive = visibleItems.some((i) => i.key === activeKey);
          const isGroupClosed = Boolean(g.section && closedGroups[g.section] && !hasActive && !collapsed);
          return (<div key={g.section || "top"} className={cn(g.section ? "mb-3" : "mb-2.5")}>
            {g.section && !collapsed && (
              <button
                type="button"
                onClick={() => toggleGroup(g.section)}
                aria-expanded={!isGroupClosed}
                className="mb-1 flex w-full items-center justify-between rounded-lg px-3 py-0.5 text-left text-[10px] font-bold uppercase tracking-[0.1em] text-forest-300/75 transition hover:text-forest-100"
              >
                <span>{g.section}</span>
                <ChevronDown className={cn("h-3 w-3 transition-transform", isGroupClosed && "-rotate-90")}/>
              </button>
            )}
            {g.section && collapsed && <div className="mx-2 my-2 border-t border-white/10" aria-hidden="true"/>}
            {!isGroupClosed && (
              <div className="space-y-0.5">
                {visibleItems.map((i) => {
                  const on = activeKey === i.key;
                  const n = badges[i.key];
                  return (<button
                      key={i.key}
                      onClick={() => { onClose(); go(i.key); }}
                      aria-current={on ? "page" : undefined}
                      title={collapsed ? `${i.label}${n ? ` (${n})` : ""}` : undefined}
                      className={cn(
                        "group relative flex w-full items-center rounded-full text-left text-[13.5px] font-semibold transition",
                        collapsed ? "justify-center px-0 py-2.5" : "gap-3 px-3 py-2",
                        on ? "bg-sprout-300 text-forest-900 shadow-[0_8px_20px_-12px_rgba(212,242,122,0.8)]" : "text-forest-100/85 hover:bg-white/[0.06] hover:text-white",
                      )}
                    >
                      <i.icon className={cn("h-[18px] w-[18px] shrink-0", on ? "text-forest-900" : "text-forest-300 group-hover:text-sprout-300")}/>
                      {!collapsed && <span className="truncate">{i.label}</span>}
                      {n ? (
                        collapsed ? (
                          <span className={cn("absolute right-2 top-1.5 h-2 w-2 rounded-full", i.key === "alerts" ? "bg-red-500" : "bg-sprout-300")} />
                        ) : (
                          <span className={cn("ml-auto grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-[10px] font-bold", on ? "bg-forest-900 text-sprout-300" : i.key === "alerts" ? "bg-red-600 text-white" : "bg-white/15 text-white")}>{n > 99 ? "99+" : n}</span>
                        )
                      ) : null}
                    </button>);
                })}
              </div>
            )}
          </div>);
        })}
      </nav>
      <SidebarFooter collapsed={collapsed} onToggleCollapse={onToggleCollapse}/>
    </>);
}
function SidebarFooter({ collapsed, onToggleCollapse }: { collapsed: boolean; onToggleCollapse: () => void }) {
    const { role, go, page } = useWorkspace();
    const { me, db } = useStore();
    const tel = useTelemetry();
    const card = (children: ReactNode, onClick: () => void) => <button onClick={onClick} className="mx-3 mb-2 block w-[calc(100%-24px)] rounded-[20px] bg-white/[0.06] p-3.5 text-left ring-1 ring-white/10 transition hover:bg-white/10">{children}</button>;

    if (role === "admin") {
      return (
        <div className={cn("shrink-0 border-t border-white/10 py-2.5", collapsed ? "flex flex-col items-center gap-1.5 px-2" : "flex items-center gap-1 px-3")}>
          <button
            type="button"
            onClick={() => go("help")}
            title={collapsed ? "Help & guide" : undefined}
            className={cn(
              "flex items-center rounded-full text-[13px] font-semibold transition",
              collapsed ? "h-9 w-9 justify-center" : "flex-1 gap-2.5 px-3 py-2",
              page === "help" ? "bg-white/10 text-white" : "text-forest-200 hover:bg-white/[0.06] hover:text-white",
            )}
          >
            <LifeBuoy className="h-[17px] w-[17px] shrink-0"/>
            {!collapsed && <span className="truncate">Help &amp; guide</span>}
          </button>
          <button
            type="button"
            onClick={() => go("audit")}
            title="All admin actions are recorded in the audit trail"
            aria-label="Audited console — open audit trail"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-sprout-300/90 transition hover:bg-white/10 hover:text-sprout-300"
          >
            <ShieldCheck className="h-4 w-4"/>
          </button>
          {collapsed && (
            <button
              type="button"
              onClick={onToggleCollapse}
              title="Expand sidebar ([)"
              aria-label="Expand sidebar"
              className="hidden h-9 w-9 place-items-center rounded-full text-forest-200 transition hover:bg-white/10 hover:text-white lg:grid"
            >
              <PanelLeftOpen className="h-4 w-4"/>
            </button>
          )}
        </div>
      );
    }

    let body: ReactNode = null;
    if (!collapsed && role === "operator") {
        const ch = chamberFor(db, me?.id);
        const open = db.alerts.filter((a) => a.chamberId === ch?.id && a.state !== "resolved").length;
        const ok = !!ch?.paired && tel.snapshotFor(ch.id).state === "live";
        body = card(<>
        <span className="flex items-center justify-between text-[11px] font-semibold text-forest-200">My chamber<StatusDot tone={!ch?.paired ? "gray" : ok ? "green" : "amber"} pulse={ok}/></span>
        <span className="mt-1 block truncate text-sm font-bold text-white">{ch?.name ?? "No chamber yet"}</span>
        <span className="mt-0.5 block text-[11px] text-forest-200">{!ch?.paired ? "Not connected yet" : open ? `${open} thing${open === 1 ? "" : "s"} need${open === 1 ? "s" : ""} a look` : ch && tel.snapshotFor(ch.id).state === "offline" ? "Offline · no packet" : !ok ? "Signal delayed" : "Running normally"}</span>
      </>, () => go("devices"));
    }
    else if (!collapsed && role === "evaluator") {
        const pending = db.evaluations.filter((e) => e.status === "pending").length;
        body = card(<><span className="text-[11px] font-semibold text-forest-200">Waiting for you</span><span className="mt-1 block text-sm font-bold text-white">{pending} check request{pending === 1 ? "" : "s"}</span><span className="mt-0.5 block text-[11px] text-forest-200">Your ratings update growers' store pages.</span></>, () => go("evaluations"));
    }
    return (<div className="shrink-0 border-t border-white/10 pt-3">
      {body}
      <div className={cn("mb-3 flex items-center gap-1", collapsed ? "flex-col px-2" : "px-3")}>
        <button onClick={() => go("help")} title={collapsed ? "Help & guide" : undefined} className={cn("flex items-center rounded-full text-[13px] font-semibold transition", collapsed ? "h-9 w-9 justify-center" : "flex-1 gap-3 px-3 py-2.5", page === "help" ? "bg-white/10 text-white" : "text-forest-200 hover:bg-white/[0.06] hover:text-white")}><LifeBuoy className="h-[18px] w-[18px]"/>{!collapsed && "Help & guide"}</button>
        {collapsed && <button type="button" onClick={onToggleCollapse} title="Expand sidebar ([)" aria-label="Expand sidebar" className="hidden h-9 w-9 place-items-center rounded-full text-forest-200 hover:bg-white/10 hover:text-white lg:grid"><PanelLeftOpen className="h-4 w-4"/></button>}
      </div>
    </div>);
}
/* ---------------- Connection status ---------------- */
function SyncStatus() {
    const tel = useTelemetry();
    const now = useNow(1000);
    const [open, setOpen] = useState(false);
    const ref = useOutside<HTMLDivElement>(open, () => setOpen(false));
    const tone = tel.link === "offline" ? "red" : tel.link === "syncing" ? "amber" : tel.stale ? "amber" : "green";
    const label = tel.link === "offline" ? "Offline" : tel.link === "syncing" ? "Catching up" : tel.stale ? "Delayed" : "Connected";
    const rows: [
        LucideIcon,
        string,
        string
    ][] = [
        [Wifi, "Machine ↔ app", tel.link === "offline" ? "Not connected" : "Connected"],
        [Cpu, "Last reading received", tel.lastPacketAt ? timeAgo(new Date(tel.lastPacketAt).toISOString(), now) : "No reading"],
        [HardDrive, "Saved on the machine, waiting to send", tel.queued === null ? "Not reported" : `${tel.queued} reading${tel.queued === 1 ? "" : "s"}`],
        [RefreshCw, "Last time everything was sent", tel.lastSyncAt ? timeAgo(new Date(tel.lastSyncAt).toISOString(), now) : "No sync recorded"],
    ];
    return (<div ref={ref} className="relative">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={`Connection: ${label}`} className="flex h-10 items-center gap-2 rounded-full border border-line bg-white px-3 text-xs font-semibold text-forest-800 hover:border-emerald-200">
        {tel.link === "syncing" ? <RefreshCw className="h-3.5 w-3.5 animate-spin text-amber-600"/> : <StatusDot tone={tone} pulse={tone === "green"}/>}
        <span className="hidden sm:inline">{label}</span>
      </button>
      {open && (<div className="absolute right-0 top-12 z-50 w-80 max-w-[calc(100vw-1.5rem)] rounded-3xl border border-line bg-white p-4 shadow-2xl">
          <p className="text-sm font-bold text-forest-900">Connection</p>
          <p className="mt-0.5 text-xs text-stone-500">Check the most recent controller update before relying on these readings.</p>
          <ul className="mt-3 space-y-2.5 text-xs text-stone-600">{rows.map(([I, k, val]) => <li key={k} className="flex items-center justify-between gap-3"><span className="flex items-center gap-2"><I className="h-3.5 w-3.5 text-stone-500"/>{k}</span><span className="shrink-0 font-semibold text-forest-900">{val}</span></li>)}</ul>
          {tel.link === "offline" && <p className="mt-3 rounded-2xl bg-red-50 px-3 py-2 text-[11px] text-red-700"><CloudOff className="mr-1 inline h-3.5 w-3.5"/>Current conditions are unavailable until a fresh reading arrives.</p>}
        </div>)}
    </div>);
}
/* ---------------- Notifications ---------------- */
function Notifications() {
    const { go } = useWorkspace();
    const { db, me, actions } = useStore();
    const [open, setOpen] = useState(false);
    const [tab, setTab] = useState<"all" | "unread">("all");
    const ref = useOutside<HTMLDivElement>(open, () => setOpen(false));
    const all = noticesFor(db, me);
    const unread = all.filter((n) => !isRead(n, me?.id));
    const list = tab === "all" ? all : unread;
    const kind: Record<string, [
        LucideIcon,
        "red" | "blue" | "green" | "violet" | "gray" | "amber"
    ]> = { alert: [Bell, "red"], batch: [Boxes, "green"], evaluation: [CheckCheck, "blue"], account: [Users, "violet"], system: [Settings, "gray"], report: [ShieldCheck, "amber"] };
    // Batch notices open that batch's own page when it's one the user can see.
    const target = (page: string, text: string) => {
        const id = text.match(/B-\d{3}/)?.[0];
        return page === "batches" && id && scopeBatches(db, me).some((b) => b.id === id) ? `batches/${id}` : page;
    };
    return (<div ref={ref} className="relative">
      <IconButton icon={Bell} label={`Notifications${unread.length ? `, ${unread.length} unread` : ""}`} badge={unread.length} onClick={() => setOpen((o) => !o)} active={open}/>
      {open && (<div className="fixed inset-x-3 top-16 z-50 overflow-hidden rounded-3xl border border-line bg-white shadow-2xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-12 sm:w-[400px]">
          <div className="flex items-center justify-between px-4 pb-2 pt-4">
            <p className="text-sm font-bold text-forest-900">Notifications</p>
            <button onClick={() => actions.markAllNotices()} disabled={!unread.length} className="text-xs font-semibold text-emerald-700 disabled:text-stone-300">Mark all as read</button>
          </div>
          <div className="flex gap-1 px-3">{(["all", "unread"] as const).map((t) => <button key={t} onClick={() => setTab(t)} className={cn("rounded-full px-3 py-1 text-xs font-semibold", tab === t ? "bg-forest-900 text-white" : "text-stone-500 hover:bg-canvas")}>{t === "all" ? "All" : `Unread (${unread.length})`}</button>)}</div>
          <div className="max-h-[60vh] overflow-y-auto p-2">
            {list.length ? list.map((n) => {
                const [I, tone] = kind[n.kind] ?? [Bell, "gray"];
                const read = isRead(n, me?.id);
                return (<button key={n.id} onClick={() => {
                        actions.markNotice(n.id);
                        setOpen(false);
                        if (n.page)
                            go(target(n.page, `${n.title} ${n.body}`));
                    }} className={cn("flex w-full gap-3 rounded-2xl px-3 py-2.5 text-left transition hover:bg-canvas", !read && "bg-emerald-50/50")}>
                  <ToneIcon icon={I} tone={tone} size="sm"/>
                  <span className="min-w-0 flex-1"><span className={cn("block text-sm leading-snug", read ? "text-stone-600" : "font-semibold text-forest-900")}>{n.title}</span><span className="block truncate text-xs text-stone-500">{n.body}</span><span className="text-[11px] text-stone-500">{timeAgo(n.at)}</span></span>
                  {!read && <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-emerald-500" aria-label="Unread"/>}
                </button>);
            }) : <EmptyState compact icon={CheckCheck} title="You're all caught up" description="New alerts, quality checks and account updates show up here."/>}
          </div>
          <p className="border-t border-line px-4 py-2.5 text-[11px] text-stone-500">Opening a notification doesn't handle an alert — use "I'm on it" on the Alerts page.</p>
        </div>)}
    </div>);
}
/* ---------------- Account menu ---------------- */
function AccountMenu() {
    const { role, page, go } = useWorkspace();
    const { me, actions } = useStore();
    const confirm = useConfirm();
    const [open, setOpen] = useState(false);
    const ref = useOutside<HTMLDivElement>(open, () => setOpen(false));
    if (!me)
        return null;
    const signOut = async () => {
        setOpen(false);
        if (await confirm({ title: "Sign out of SproutSync?", description: "You'll need to sign in again to open your workspace.", confirmLabel: "Sign out", tone: "danger", icon: LogOut })) {
            await actions.signOut("user");
            navigate(role === "admin" ? "/admin" : "/");
        }
    };
    const item = (key: string, icon: LucideIcon, label: string) => { const I = icon; return <button role="menuitem" onClick={() => { setOpen(false); go(key); }} className={cn("flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[13px] font-semibold", page === key ? "bg-emerald-50 text-emerald-800" : "text-stone-600 hover:bg-canvas")}><I className="h-4 w-4"/>{label}</button>; };
    return (<div ref={ref} className="relative">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="menu" aria-label="Account menu" className={cn("flex h-11 items-center gap-2 rounded-full p-1 pr-2 transition", open ? "bg-white ring-1 ring-line" : "hover:bg-white")}>
        <Avatar name={me.name} size={34}/>
        <span className="hidden max-w-[9rem] text-left xl:block"><span className="block truncate text-xs font-bold text-forest-900">{me.name}</span><span className="block text-[10px] text-stone-500">{ROLE_INFO[me.role].title}</span></span>
        <ChevronDown className={cn("hidden h-3.5 w-3.5 text-stone-500 transition xl:block", open && "rotate-180")}/>
      </button>
      <AnimatePresence>
        {open && (<motion.div role="menu" initial={{ opacity: 0, y: 6, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 6 }} transition={{ duration: 0.15 }} className="absolute right-0 top-full z-50 mt-2 w-64 rounded-3xl border border-line bg-white p-1.5 shadow-2xl">
            <div className="flex items-center gap-2.5 rounded-2xl bg-canvas px-2.5 py-2.5">
              <Avatar name={me.name} size={40}/>
              <span className="min-w-0"><span className="block truncate text-xs font-bold text-forest-900">{me.name}</span><span className="block text-[11px] text-stone-500">{ROLE_LABEL[me.role]} account</span><Badge tone={ROLE_TONE[me.role]} className="mt-1">{me.serialId}</Badge></span>
            </div>
            <div className="py-1">{item("profile", Settings, "Profile & settings")}{item("help", LifeBuoy, "Help & guide")}</div>
            <div className="border-t border-line pt-1"><button role="menuitem" onClick={signOut} className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[13px] font-semibold text-red-600 hover:bg-red-50"><LogOut className="h-4 w-4"/> Sign out</button></div>
          </motion.div>)}
      </AnimatePresence>
    </div>);
}
