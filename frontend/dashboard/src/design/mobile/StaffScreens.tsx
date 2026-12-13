import { ConnectedWateringControl } from "../workspace/ConnectedMachine";
import { BeginGrowingButton,MarkReadyButton } from "../workspace/BatchTransitions";
import { useState, type ReactNode } from "react";
import { AlertOctagon, AlertTriangle, ArrowLeft, ArrowRight, Ban, BadgeCheck, Bell, BellOff, Boxes, Camera, CheckCircle2, ChevronDown, ChevronRight, ClipboardCheck, Cpu, Droplet, Droplets, Flag, Gauge, HardDrive, HelpCircle, Image as ImageIcon, Info, KeyRound, Lock, LogOut, Pencil, Plus, Scale, Search, Server, Sparkles, Sprout, UserRound, Wrench, X, XCircle, type LucideIcon, } from "lucide-react";
import { ACTIVE_STAGES, FAQ, PLAIN, RATING_CRITERIA, READING_KEYS, ROLE_INFO, ROLE_LABEL, SENSOR_META, STAGE_META, batchProgress, can, fmtDate, fmtDateTime, fmtNum, fmtShort, fmtTime, initials, passwordStrength, plainRange, plainStatus, rangeFor, rangeText, readingStatus, timeAgo, v, type Level, type Alert, type Batch, type Component, type DB, type Evaluation, type IrrigationCycle, type Notice, type Permission, type SensorKey, type StaffRole, type Tray, type User, } from "../lib/core";
import { useNow, wait } from "../lib/hooks";
import { approvedProfile, batchWater, chamberFor, dailyWater, isRead, noticesFor, operatorRating, profileById, traysOf, useStore, userById, type TrayState } from "../lib/store";
import { LIVE_CHAMBER, nextRinseAt, useTelemetry, type Phase, type Point } from "../lib/telemetry";
import { Badge, Button, CHAMBER_IMG, Callout, EmptyState, PHOTOS, SproutIcon, SproutRating, StatusDot, Switch, cn, levelTone, toneDot, type Tone } from "../components/kit";
import { phaseText, plainReason } from "../workspace/parts";
import { MAccordion, MActions, MBell, MCard, MField, MItem, MOption, MRows, MScore, MSection, MSegment, MTop, M_TONE, RatingBreakdown, checkInput, mInput, mTextarea, useMobile, type Screen, type SproutTab, } from "./ui";
/* Operator and evaluator mobile screens. Every action goes through the shared store, so the web portal sees the same records. */
const PERM_FOR: Partial<Record<Screen["id"], Permission>> = { "s-harvest": "batch.run", "s-request-eval": "evaluation.request", "s-maintenance": "maintenance.record", "s-evaluate": "evaluation.submit" };
export function StaffScreen() {
    const m = useMobile();
    const { me } = useStore();
    if (!me || me.role === "admin")
        return null;
    const s = m.screen;
    const need = PERM_FOR[s.id];
    if (need && !can(me.role, need))
        return <Denied />;
    switch (s.id) {
        case "s-home": return me.role === "operator" ? <OperatorHome /> : <EvaluatorHome />;
        case "s-sprout": return me.role === "operator" ? <OperatorSprout initial={s.tab}/> : <EvaluatorSprout />;
        case "s-machine": return <MachineScreen />;
        case "s-account": return <AccountScreen />;
        case "s-batch": return <BatchScreen batchId={s.batch}/>;
        case "s-request-eval": return <RequestEvalScreen batchId={s.batch}/>;
        case "s-harvest": return <HarvestScreen batchId={s.batch}/>;
        case "s-maintenance": return <MaintenanceScreen comp={s.comp}/>;
        case "s-notifications": return <NotificationsScreen />;
        case "s-edit-profile": return <EditProfileScreen />;
        case "s-reset-password": return <ResetPasswordScreen />;
        case "s-ratings": return <RatingsScreen />;
        case "s-evaluate": return <EvaluateScreen evalId={s.evalId}/>;
        default: return null;
    }
}
/* ---------------- Helpers ---------------- */
const iso = (t: number) => Number.isFinite(t) ? new Date(t).toISOString() : "";
const greeting = (now: number) => { const h = (new Date(now).getUTCHours() + 8) % 24; return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening"; };
const firstName = (name: string) => name.replace(/^(Dr\.|Engr\.)\s+/i, "").split(/\s+/)[0];
const stageOf = (db: DB, b: Batch) => batchProgress(b, profileById(db, b.profileId)).stage;
const canRequestEval = (db: DB, b: Batch) => {
    const st = stageOf(db, b);
    return (st === "ready" || b.stage === "harvested" || b.stage === "closed") && b.evaluation !== "completed" && !db.evaluations.some((e) => e.batchId === b.id && e.status !== "completed");
};
const openQueue = (db: DB, me: User) => db.evaluations.filter((e) => e.status !== "completed" && (!e.evaluatorId || e.evaluatorId === me.id)).sort((a, b) => a.requestedAt.localeCompare(b.requestedAt));
const latestEval = (db: DB, batchId: string) => db.evaluations.filter((e) => e.batchId === batchId).sort((a, b) => b.requestedAt.localeCompare(a.requestedAt))[0] as Evaluation | undefined;
const DOT: Record<"green" | "amber" | "red" | "gray", string> = { green: "bg-emerald-500", amber: "bg-amber-500", red: "bg-red-500", gray: "bg-stone-400" };
function useUnread() {
    const { db, me } = useStore();
    return me ? noticesFor(db, me).filter((n) => !isRead(n, me.id)).length : 0;
}
type LinkState = "live" | "stale" | "offline" | "syncing";
function useLink(chamberId: string) {
    const tel = useTelemetry();
    const snap = tel.snapshotFor(chamberId);
    const live = chamberId === LIVE_CHAMBER;
    const state: LinkState = live ? (tel.link === "offline" ? "offline" : tel.link === "syncing" ? "syncing" : tel.stale ? "stale" : "live") : snap.state;
    return { tel, snap, live, state };
}
function linkInfo(state: LinkState, lastAt: number, queued: number, live: boolean, now: number): {
    tone: Tone;
    text: string;
    short: string;
} {
    const ago = lastAt ? timeAgo(iso(lastAt), now) : "never";
    if (state === "live")
        return { tone: "green", text: `Live · updated ${ago}`, short: "Live" };
    if (state === "syncing")
        return { tone: "blue", text: `Catching up · ${queued} reading${queued === 1 ? "" : "s"} to send…`, short: "Syncing" };
    if (state === "stale")
        return { tone: "gray", text: `Delayed · last reading ${ago}`, short: "Delayed" };
    return { tone: "red", text: live ? `Offline · ${queued} reading${queued === 1 ? "" : "s"} saved on the machine` : `Offline · last seen ${ago}`, short: "Offline" };
}
function Ring({ pct, center, dark, size = 64 }: {
    pct: number;
    center: ReactNode;
    dark?: boolean;
    size?: number;
}) {
    const r = 26, c = 2 * Math.PI * r;
    const stroke = pct >= 0.9 ? "stroke-emerald-400" : pct >= 0.7 ? "stroke-amber-400" : "stroke-red-400";
    return (<span className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }}>
      <svg viewBox="0 0 64 64" className="absolute inset-0 h-full w-full -rotate-90" aria-hidden="true">
        <circle cx="32" cy="32" r={r} fill="none" strokeWidth="6" className={dark ? "stroke-white/15" : "stroke-stone-100"}/>
        <circle cx="32" cy="32" r={r} fill="none" strokeWidth="6" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - Math.max(0, Math.min(1, pct)))} className={stroke} style={{ transition: "stroke-dashoffset .7s ease" }}/>
      </svg>
      <span className={cn("relative text-center text-[13px] font-extrabold leading-none", dark ? "text-white" : "text-forest-900")}>{center}</span>
    </span>);
}
function WeekBars({ data, className }: {
    data: {
        label: string;
        liters: number;
    }[];
    className?: string;
}) {
    const max = Math.max(0.01, ...data.map((d) => d.liters));
    return (<div className={cn("flex h-14 gap-1", className)} role="img" aria-label={`Rinse water by day: ${data.map((d) => `${d.label} ${d.liters} L`).join(", ")}`}>
      {data.map((d, i) => (<div key={`${d.label}${i}`} className="flex flex-1 flex-col items-center gap-1">
          <div className="flex w-full flex-1 items-end"><div className={cn("w-full rounded-t-[4px]", d.liters === 0 ? "bg-stone-200" : i === data.length - 1 ? "bg-emerald-500" : "bg-emerald-200")} style={{ height: d.liters === 0 ? 2 : `${Math.max(8, (d.liters / max) * 100)}%` }}/></div>
          <span className="text-[9px] font-semibold text-stone-500">{d.label.slice(0, 1)}</span>
        </div>))}
    </div>);
}
function AvatarButton({ name }: {
    name: string;
}) {
    const m = useMobile();
    return <button onClick={() => m.reset({ id: "s-account" })} aria-label="Open account" className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-sprout-300 text-sm font-extrabold text-forest-900">{initials(name)}</button>;
}
function DarkHeader({ kicker, title, children }: {
    kicker: string;
    title: string;
    children?: ReactNode;
}) {
    const { me } = useStore();
    const unread = useUnread();
    return (<header className="relative overflow-hidden rounded-b-[32px] bg-forest-900 px-4 pb-5 pt-4 text-white ss-grain">
      <div aria-hidden="true" className="pointer-events-none absolute -right-10 -top-16 h-44 w-44 rounded-full bg-emerald-500/25 blur-3xl"/>
      <div className="relative flex items-center justify-between gap-3">
        <div className="min-w-0"><p className="truncate text-xs font-semibold text-sprout-300">{kicker}</p><h1 className="truncate font-display text-[26px] font-semibold leading-tight">{title}</h1></div>
        <div className="flex shrink-0 items-center gap-2"><MBell count={unread} dark/>{me && <AvatarButton name={me.name}/>}</div>
      </div>
      {children && <div className="relative">{children}</div>}
    </header>);
}
function NotFound() {
    return <div><MTop back title="Not found"/><EmptyState icon={Info} title="Record not found" description="It may have been removed, or it isn't part of your records."/></div>;
}
function Denied() {
    return <div><MTop back title="Not available"/><EmptyState icon={Lock} title="Not available for your role" description="Your account doesn't have permission for this action. Ask the administrator if you think this is wrong."/></div>;
}
function MPassword({ value, onChange, error, autoComplete }: {
    value: string;
    onChange: (v: string) => void;
    error?: string;
    autoComplete: string;
}) {
    const [show, setShow] = useState(false);
    return (<div className="relative">
      <input type={show ? "text" : "password"} value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} className={cn(mInput(error), "pr-16")}/>
      <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? "Hide password" : "Show password"} className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-emerald-700">{show ? "Hide" : "Show"}</button>
    </div>);
}
function PhotoOptions({ onPick, onCancel }: {
    onPick: () => void;
    onCancel: () => void;
}) {
    return (<div className="space-y-2">
      <MOption icon={Camera} label="Take photo" sub="Upload service not configured" onClick={onCancel}/>
      <MOption icon={ImageIcon} label="Choose from gallery" sub="Upload service not configured" onClick={onCancel}/>
      <Button block variant="ghost" onClick={onCancel}>Cancel</Button>
      <p className="text-center text-[11px] text-stone-500">No attachment is recorded until an upload service is configured.</p>
    </div>);
}
function AttachedPhoto({ src, onRemove }: {
    src: string;
    onRemove: () => void;
}) {
    return (<div className="flex items-center gap-3 rounded-2xl border border-line bg-white p-2.5">
      <img src={src} alt="Attached evidence (sample)" className="h-14 w-14 rounded-xl object-cover"/>
      <div className="min-w-0 flex-1"><p className="text-sm font-semibold text-forest-900">evidence-photo.jpg</p><p className="text-[11px] text-stone-500">Upload service not configured</p></div>
      <button onClick={onRemove} aria-label="Remove photo" className="grid h-8 w-8 place-items-center rounded-full bg-stone-100 text-stone-500"><X className="h-4 w-4"/></button>
    </div>);
}
/* ---------------- Operator home ---------------- */
function OperatorHome() {
    const { me } = useStore();
    const now = useNow(30000);
    const [tab, setTab] = useState<"overview" | "history">("overview");
    if (!me)
        return null;
    return (<div>
      <DarkHeader kicker={`${greeting(now)}, ${firstName(me.name)}`} title="Your chamber today">
        <div className="mt-4"><MSegment dark value={tab} onChange={setTab} items={[{ id: "overview", label: "Today" }, { id: "history", label: "History" }]}/></div>
      </DarkHeader>
      {tab === "overview" ? <OperatorOverview /> : <OperatorHistory />}
    </div>);
}
function TankRow({ label, pct, st, used }: {
    label: string;
    pct: number | null;
    st: {
        word: string;
        level: Level;
    };
    used?: boolean;
}) {
    return (<div className={cn("flex items-center gap-3 rounded-2xl px-3 py-2.5", used ? "bg-stone-100" : "bg-blue-50")}>
      <Droplets className={cn("h-4 w-4 shrink-0", used ? "text-stone-500" : "text-blue-600")}/>
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2 text-xs"><span className="font-semibold text-forest-900">{label}</span><span className="tabular font-bold text-forest-900">{pct === null ? "—" : `${Math.round(pct)}%`}</span></div>
        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white"><div className={cn("h-full rounded-full transition-all duration-700", used ? "bg-stone-400" : "bg-blue-500", st.level === "watch" && "bg-amber-500", st.level === "act" && "bg-red-500")} style={{ width: `${pct ?? 0}%` }}/></div>
      </div>
      <Badge tone={levelTone(st.level)} dot>{st.word}</Badge>
    </div>);
}
function TrayLine({ t }: {
    t: TrayState;
}) {
    const { db } = useStore();
    const pr = t.batch && t.state === "occupied" ? batchProgress(t.batch, profileById(db, t.batch.profileId)) : null;
    const state = t.state === "occupied" ? (pr?.stage === "ready" ? "ready" : "growing") : t.state === "turnaround" ? "cleaning" : "empty";
    const word = state === "ready" ? "Ready to harvest" : state === "growing" && pr ? `Day ${pr.day} of ${pr.totalDays}` : state === "cleaning" ? "Needs cleaning" : "Empty";
    const pct = pr ? pr.pct : state === "cleaning" ? 100 : 0;
    return (<div className="flex items-center gap-3 rounded-2xl border border-line bg-white px-3 py-2.5">
      <span className="w-12 shrink-0 text-xs font-bold text-forest-900">Tray {t.tray}</span>
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-forest-900/[0.06]"><div className={cn("h-full rounded-full transition-all duration-700", state === "ready" ? "bg-amber-500" : state === "cleaning" ? "bg-violet-300" : "bg-emerald-500")} style={{ width: `${pct}%` }}/></div>
      <span className={cn("w-[104px] shrink-0 text-right text-[11px] font-semibold", state === "ready" ? "text-amber-700" : state === "cleaning" ? "text-violet-700" : state === "empty" ? "text-stone-500" : "text-stone-600")}>{word}</span>
    </div>);
}
function OperatorOverview() {
    const m = useMobile();
    const { db, me } = useStore();
    const now = useNow(1000);
    const ch = chamberFor(db, me?.id);
    const link = useLink(ch?.id ?? "");
    if (!me || !ch)
        return <MSection><MCard><EmptyState icon={Cpu} title="No chamber linked yet" description="Your chamber shows up here once the administrator approves it and pairs it with your account."/></MCard></MSection>;
    const p = approvedProfile(db);
    const reading = link.snap.reading;
    const stale = link.state !== "live";
    const comps = db.components.filter((c) => c.chamberId === ch.id);
    const okCount = comps.filter((c) => c.status === "ok").length;
    const attention = comps.length - okCount;
    const trays = traysOf(db, ch.id);
    const growing = trays.filter((t) => t.state === "occupied").length;
    const water = dailyWater(db, ch.id, 7, now);
    const ready = trays.filter((t) => t.state === "occupied").map((t) => t.batch!).find((b) => stageOf(db, b) === "ready");
    const alerts = db.alerts.filter((a) => a.chamberId === ch.id && a.state !== "resolved").sort((a, b) => Number(b.severity === "critical") - Number(a.severity === "critical"));
    const L = linkInfo(link.state, link.snap.lastAt, (link.tel.queued ?? 0), link.live, now);
    return (<div className="space-y-3 px-4 pt-4">
      {alerts[0] && <AlertBanner a={alerts[0]} more={alerts.length - 1}/>}
      {ready && (<button onClick={() => m.push({ id: "s-batch", batch: ready.id })} className="flex w-full items-center gap-3 rounded-[22px] bg-amber-400 p-3.5 text-left text-forest-900 shadow-sm active:scale-[0.99]">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-white/50"><Sparkles className="h-5 w-5"/></span>
          <span className="min-w-0 flex-1"><span className="block text-sm font-bold">Tray {ready.tray} is ready to harvest</span><span className="block truncate text-xs text-forest-900/75">{ready.evaluation === "requested" ? "Quality check asked · weigh the harvest when done" : "Check the sprouts, then weigh the good ones"}</span></span>
          <ChevronRight className="h-4 w-4 shrink-0"/>
        </button>)}

      <MCard onClick={() => m.reset({ id: "s-sprout" })} className="p-0">
        <div className="flex items-center justify-between gap-2 px-4 pt-3.5">
          <p className="text-[15px] font-bold text-forest-900">Your chamber</p>
          <span className="flex items-center gap-1.5 text-[11px] font-medium text-stone-500"><StatusDot tone={L.tone} pulse={link.state === "live"}/>{L.short} · {growing} of 3 growing</span>
        </div>
        <div className="space-y-2 p-3 pt-2.5">
          <TankRow label="Clean water" pct={reading.freshTank} st={plainStatus(p, "freshTank", reading.freshTank)}/>
          {([3, 2, 1] as Tray[]).map((n) => <TrayLine key={n} t={trays.find((x) => x.tray === n)!}/>)}
          <TankRow used label="Used water" pct={reading.wasteTank} st={plainStatus(p, "wasteTank", reading.wasteTank)}/>
        </div>
      </MCard>

      <RinseMobile chamberId={ch.id}/>

      <MCard onClick={() => m.reset({ id: "s-machine" })} className="p-0">
        <div className="flex items-center justify-between px-4 pt-3.5"><p className="text-[15px] font-bold text-forest-900">Conditions inside</p><span className="flex items-center gap-0.5 text-xs font-semibold text-emerald-700">Details<ChevronRight className="h-3.5 w-3.5"/></span></div>
        <ul className="divide-y divide-line px-4 pb-1 pt-1">
          {(["airTemp", "humidity", "waterTemp", "light"] as SensorKey[]).map((k) => {
            const val = reading[k];
            const st = plainStatus(p, k, val);
            const Icon = SENSOR_META[k].icon;
            const late = stale && val !== null;
            return (<li key={k} className="flex items-center gap-3 py-2.5">
                <span className={cn("grid h-8 w-8 shrink-0 place-items-center rounded-[10px]", SENSOR_META[k].tint)}><Icon className="h-4 w-4"/></span>
                <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-forest-900">{PLAIN[k].name}</span>
                <span className="tabular text-xs text-stone-500">{val === null ? "—" : `${fmtNum(val, SENSOR_META[k].decimals)} ${SENSOR_META[k].unit}`}</span>
                <Badge tone={late ? "gray" : levelTone(st.level)} dot>{late ? "Delayed" : st.word}</Badge>
              </li>);
        })}
        </ul>
      </MCard>

      <div className="grid grid-cols-2 gap-3">
        <MCard onClick={() => m.reset({ id: "s-sprout", tab: "irrigation" })} className="p-3.5">
          <p className="text-[11px] font-semibold text-stone-500">Water used · 7 days</p>
          <p className="mt-1 text-2xl font-bold text-forest-900">{fmtNum(water.total, 1)}<span className="ml-0.5 text-sm font-semibold text-stone-500">L</span></p>
          <WeekBars data={water.series} className="mt-2"/>
        </MCard>
        <MCard onClick={() => m.reset({ id: "s-machine" })} className="p-3.5">
          <p className="text-[11px] font-semibold text-stone-500">Machine</p>
          <div className="mt-2 flex items-center gap-2.5">
            <Ring size={52} pct={comps.length ? okCount / comps.length : 0} center={comps.length ? `${okCount}/${comps.length}` : "—"}/>
            <p className="min-w-0 text-[13px] font-bold leading-snug text-forest-900">{!comps.length ? "Parts list coming" : attention === 0 ? "All parts working" : `${attention} part${attention === 1 ? " needs" : "s need"} a look`}</p>
          </div>
        </MCard>
      </div>
    </div>);
}
function AlertBanner({ a, more }: {
    a: Alert;
    more: number;
}) {
    const m = useMobile();
    const crit = a.severity === "critical";
    return (<button onClick={() => m.reset({ id: "s-machine" })} className={cn("flex w-full items-center gap-3 rounded-[22px] border p-3 text-left active:scale-[0.99]", crit ? "border-red-200 bg-red-50" : "border-amber-200 bg-amber-50")}>
      <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-white", crit ? "text-red-600" : "text-amber-600")}>{crit ? <AlertOctagon className="h-5 w-5"/> : <AlertTriangle className="h-5 w-5"/>}</span>
      <span className="min-w-0 flex-1">
        <span className={cn("block text-[10px] font-bold uppercase tracking-wider", crit ? "text-red-700" : "text-amber-700")}>{a.state === "acknowledged" ? "Someone's on it" : crit ? "Act now" : "Take a look"}{more > 0 ? ` · +${more} more` : ""}</span>
        <span className="block truncate text-sm font-semibold text-forest-900">{a.title}</span>
        <span className="block truncate text-xs text-stone-600">{a.recommendation}</span>
      </span>
      <ChevronRight className="h-4 w-4 shrink-0 text-stone-500"/>
    </button>);
}
const PHASES: {
    id: Phase;
    label: string;
}[] = [{ id: "requested", label: "Asked" }, { id: "accepted", label: "Tanks OK" }, { id: "rinsing", label: "Watering" }, { id: "draining", label: "Draining" }, { id: "completed", label: "Done" }];
function RinseMobile({chamberId}: {chamberId:string}) { return <ConnectedWateringControl />; }
const OUTCOME: Record<"ok" | "blocked" | "failed" | "info", {
    icon: LucideIcon;
    tone: "green" | "red" | "amber" | "blue";
}> = {
    ok: { icon: CheckCircle2, tone: "green" }, blocked: { icon: Ban, tone: "red" }, failed: { icon: AlertTriangle, tone: "amber" }, info: { icon: Info, tone: "blue" },
};
function OperatorHistory() {
    const m = useMobile();
    const { db, me } = useStore();
    if (!me)
        return null;
    const ch = chamberFor(db, me.id);
    const mine = new Set(db.batches.filter((b) => b.operatorId === me.id).map((b) => b.id));
    const items = db.logs.filter((l) => (ch && l.chamberId === ch.id) || l.actor === me.name || (l.target && mine.has(l.target))).slice(0, 25);
    const destination = (target: string | undefined, action: string): (() => void) | undefined => {
        if (target && mine.has(target))
            return () => m.push({ id: "s-batch", batch: target });
        if (/rinse/i.test(action))
            return () => m.reset({ id: "s-sprout", tab: "irrigation" });
        if (target?.startsWith("MNT-") || target?.startsWith("ALR-") || /valve|sensor|gateway|refill|tank/i.test(action))
            return () => m.reset({ id: "s-machine" });
        return undefined;
    };
    return (<MSection title="What happened lately" action={<span className="text-[11px] text-stone-500">{items.length} events</span>}>
      {items.length ? (<ol className="space-y-2">
          {items.map((l) => {
                const o = OUTCOME[l.outcome];
                const go = destination(l.target, l.action);
                return (<li key={l.id}>
                <button onClick={go} disabled={!go} className="flex w-full items-start gap-3 rounded-[20px] border border-line bg-white p-3 text-left disabled:cursor-default">
                  <span className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-xl", M_TONE[o.tone])}><o.icon className="h-4 w-4"/></span>
                  <span className="min-w-0 flex-1"><span className="block text-[13px] font-semibold leading-snug text-forest-900">{l.action}</span><span className="mt-0.5 block truncate text-[11px] text-stone-500">{l.actor} · {fmtDateTime(l.at)}</span></span>
                  {go && <ChevronRight className="mt-2 h-4 w-4 shrink-0 text-stone-300"/>}
                </button>
              </li>);
            })}
        </ol>) : <MCard><EmptyState compact icon={Info} title="Nothing yet"/></MCard>}
      <p className="mt-3 text-center text-[11px] text-stone-500">History is permanent — nobody can edit it.</p>
    </MSection>);
}
/* ---------------- Evaluator home ---------------- */
function EvaluatorHome() {
    const m = useMobile();
    const { db, me } = useStore();
    const now = useNow(30000);
    if (!me)
        return null;
    const open = openQueue(db, me);
    const fresh = open.filter((e) => e.status === "pending").length;
    const inProgress = open.filter((e) => e.status === "in_progress").length;
    const done = db.evaluations.filter((e) => e.status === "completed" && e.evaluatorId === me.id).sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? ""));
    const recent = done.filter((e) => e.completedAt && now - new Date(e.completedAt).getTime() < 30 * 864e5).length;
    const next = open[0];
    const nb = next ? db.batches.find((x) => x.id === next.batchId) : undefined;
    const nop = next ? userById(db, next.operatorId) : undefined;
    return (<div>
      <DarkHeader kicker={`${greeting(now)}, ${firstName(me.name)}`} title="Quality checks">
        <div className="mt-4 grid grid-cols-3 gap-2 text-center">
          {([["New", fresh], ["Checking", inProgress], ["Rated · 30 days", recent]] as const).map(([label, n], i) => (<div key={label} className="relative rounded-2xl bg-white/10 px-2 py-2.5">
              <p className="text-xl font-bold">{n}</p><p className="text-[10px] font-medium text-forest-100">{label}</p>
              {i < 2 && <ArrowRight className="absolute -right-2.5 top-1/2 z-10 h-5 w-5 -translate-y-1/2 rounded-full bg-forest-800 p-1 text-sprout-300" aria-hidden="true"/>}
            </div>))}
        </div>
      </DarkHeader>
      {next && (<MSection title="Next up">
          <button onClick={() => m.push({ id: "s-evaluate", evalId: next.id })} className="w-full overflow-hidden rounded-[24px] bg-white text-left ring-1 ring-line shadow-[0_14px_30px_-22px_rgba(14,42,32,0.5)] active:scale-[0.99]">
            <div className="relative h-32">
              <img src={nb ? PHOTOS[nb.photo] : PHOTOS.growing} alt="" className="h-full w-full object-cover"/>
              <div className="absolute inset-0 bg-gradient-to-t from-forest-900/80 via-forest-900/10 to-transparent"/>
              <div className="absolute inset-x-3 bottom-3 flex items-end justify-between gap-2 text-white">
                <div className="min-w-0"><p className="text-[11px] font-semibold text-sprout-300">Oldest request · asked {timeAgo(next.requestedAt)}</p><p className="text-lg font-bold leading-tight">Batch {next.batchId}</p></div>
                <EvalBadge e={next}/>
              </div>
            </div>
            <div className="flex items-center justify-between gap-3 p-3.5">
              <div className="min-w-0"><p className="truncate text-sm font-semibold text-forest-900">{nop?.org ?? "Grower"}</p><p className="truncate text-xs text-stone-500">{nb ? `Tray ${nb.tray}` : ""}{nop?.city ? ` · ${nop.city}` : ""}</p></div>
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-forest-900 px-3.5 py-2 text-xs font-semibold text-sprout-300">{next.status === "in_progress" ? "Continue" : "Start"}<ArrowRight className="h-3.5 w-3.5"/></span>
            </div>
          </button>
        </MSection>)}
      <MSection title={next ? "Also waiting" : "Waiting for you"} action={open.length > 1 ? <button onClick={() => m.reset({ id: "s-sprout" })} className="text-xs font-semibold text-emerald-700">See all</button> : undefined}>
        {open.length > 1 ? <div className="space-y-2.5">{open.slice(1, 4).map((e) => <EvalQueueCard key={e.id} e={e}/>)}</div>
            : next ? <p className="rounded-[20px] border border-dashed border-line bg-white/60 p-3 text-center text-xs text-stone-500">Nothing else waiting right now.</p>
                : <MCard><EmptyState compact icon={ClipboardCheck} title="No requests right now" description="We'll let you know when a grower asks for a quality check."/></MCard>}
      </MSection>
      <MSection title="Recently rated" action={done.length ? <button onClick={() => m.push({ id: "s-ratings" })} className="text-xs font-semibold text-emerald-700">History</button> : undefined}>
        {done.length ? (<div className="space-y-2">{done.slice(0, 3).map((e) => <MItem key={e.id} icon={BadgeCheck} tone="blue" title={`Batch ${e.batchId} · ${userById(db, e.operatorId)?.org ?? ""}`} sub={e.completedAt ? `Rated ${fmtDate(e.completedAt)}` : ""} right={<SproutRating value={e.rating ?? null} size={12} showValue={false}/>} onClick={() => m.push({ id: "s-evaluate", evalId: e.id })}/>)}</div>) : <MCard><p className="text-xs text-stone-500">Ratings you publish show up here.</p></MCard>}
      </MSection>
      <MSection><Callout tone="blue" title="What you can do">Look up batches and conditions, and publish your own ratings. Growers' records and controls are view-only for you.</Callout></MSection>
    </div>);
}
function EvalQueueCard({ e }: {
    e: Evaluation;
}) {
    const m = useMobile();
    const { db, me } = useStore();
    const b = db.batches.find((x) => x.id === e.batchId);
    const op = userById(db, e.operatorId);
    const mine = e.evaluatorId === me?.id;
    return (<button onClick={() => m.push({ id: "s-evaluate", evalId: e.id })} className="flex w-full gap-3 rounded-[20px] border border-line bg-white p-3 text-left active:bg-canvas">
      <img src={b ? PHOTOS[b.photo] : PHOTOS.growing} alt="" className="h-[72px] w-[72px] shrink-0 rounded-2xl object-cover"/>
      <span className="min-w-0 flex-1">
        <span className="flex items-center justify-between gap-2"><span className="text-sm font-bold text-forest-900">Batch {e.batchId}</span><EvalBadge e={e}/></span>
        <span className="mt-0.5 block truncate text-xs font-semibold text-stone-700">{op?.org ?? "Grower"}</span>
        <span className="block truncate text-[11px] text-stone-500">{b ? `Tray ${b.tray}` : ""}{op?.city ? ` · ${op.city}` : ""}</span>
        <span className="mt-1 block truncate text-[11px] text-stone-500">{e.status === "completed" ? `Rated ${e.rating}/5 · ${e.completedAt ? fmtDate(e.completedAt) : ""}` : `Asked ${timeAgo(e.requestedAt)} · ${mine ? "yours" : "open to anyone"}`}</span>
      </span>
    </button>);
}
function EvalBadge({ e }: {
    e: Evaluation;
}) {
    return <Badge tone={e.status === "completed" ? "green" : e.status === "in_progress" ? "blue" : "amber"} dot>{e.status === "pending" ? "New" : e.status === "in_progress" ? "Checking" : "Rated"}</Badge>;
}
/* ---------------- My trays (operator) ---------------- */
function OperatorSprout({ initial }: {
    initial?: SproutTab;
}) {
    const { db, me } = useStore();
    const unread = useUnread();
    const [tab, setTab] = useState<SproutTab>(initial ?? "batches");
    const ch = chamberFor(db, me?.id);
    return (<div>
      <MTop title="My trays" sub={ch ? ch.name : "No chamber linked"} right={<MBell count={unread}/>}/>
      <div className="px-4 pt-3"><MSegment value={tab} onChange={setTab} items={[{ id: "batches", label: "Trays" }, { id: "evaluation", label: "Quality checks" }, { id: "irrigation", label: "Watering" }]}/></div>
      {tab === "batches" && <OpBatches />}
      {tab === "evaluation" && <OpEvaluations />}
      {tab === "irrigation" && <OpIrrigation />}
    </div>);
}
type BatchFilter = "active" | "ready" | "closed" | "all";
function OpBatches() {
    const { db, me } = useStore();
    const [filter, setFilter] = useState<BatchFilter>("active");
    if (!me)
        return null;
    const ch = chamberFor(db, me.id);
    const trays = traysOf(db, ch?.id);
    const mine = db.batches.filter((b) => b.operatorId === me.id);
    const match = (b: Batch, f: BatchFilter) => f === "all" ? true : f === "active" ? ACTIVE_STAGES.includes(b.stage) : f === "ready" ? stageOf(db, b) === "ready" && b.stage !== "harvested" : ["closed", "cancelled", "failed"].includes(b.stage);
    const list = mine.filter((b) => match(b, filter)).sort((a, b) => b.startAt.localeCompare(a.startAt));
    return (<>
      <MSection title="Trays" action={<span className="text-[11px] text-stone-500">One batch per tray</span>}>
        {ch ? <div className="grid grid-cols-3 gap-2">{trays.map((t) => <TrayTile key={t.tray} t={t}/>)}</div> : <MCard><p className="text-xs text-stone-500">No chamber is linked to this account.</p></MCard>}
      </MSection>
      <MSection title="Batches">
        <div className="-mx-4 mb-3 flex gap-2 overflow-x-auto px-4 pb-1">
          {([["active", "Growing"], ["ready", "Ready"], ["closed", "Finished"], ["all", "All"]] as const).map(([id, label]) => {
            const n = mine.filter((b) => match(b, id)).length;
            return <button key={id} onClick={() => setFilter(id)} aria-pressed={filter === id} className={cn("shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition", filter === id ? "border-emerald-700 bg-emerald-700 text-white" : "border-line bg-white text-stone-600")}>{label} <span className="opacity-70">{n}</span></button>;
        })}
        </div>
        <div className="space-y-2.5">{list.map((b) => <BatchCard key={b.id} b={b}/>)}</div>
        {!list.length && <MCard><EmptyState compact icon={Boxes} title="No batches here" description="Start a batch on an empty tray."/></MCard>}
      </MSection>
    </>);
}
function TrayTile({ t }: {
    t: TrayState;
}) {
    const m = useMobile();
    const { db } = useStore();
    if (t.batch && t.state === "occupied") {
        const prog = batchProgress(t.batch, profileById(db, t.batch.profileId));
        const ready = prog.stage === "ready";
        return (<button onClick={() => m.push({ id: "s-batch", batch: t.batch!.id })} className={cn("rounded-[20px] border p-2.5 text-left active:scale-[0.98]", ready ? "border-amber-300 bg-amber-50" : "border-line bg-white")}>
        <p className="text-[11px] font-semibold text-stone-500">Tray {t.tray}</p>
        <p className={cn("mt-0.5 text-[13px] font-bold", ready ? "text-amber-800" : "text-forest-900")}>{ready ? "Ready" : `Day ${prog.day} of ${prog.totalDays}`}</p>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-forest-900/[0.06]"><div className={cn("h-full rounded-full", ready ? "bg-amber-500" : "bg-emerald-500")} style={{ width: `${prog.pct}%` }}/></div>
        <p className="mt-1 truncate font-mono text-[10px] text-stone-500">{t.batch.id}</p>
      </button>);
    }
    if (t.batch && t.state === "turnaround") {
        const b = t.batch;
        return (<button onClick={() => m.sheet(`Cleaning · Tray ${t.tray}`, (close) => <SanitationSheet batch={b} close={close}/>)} className="rounded-[20px] border border-violet-200 bg-violet-50/70 p-2.5 text-left active:scale-[0.98]">
        <p className="text-[11px] font-semibold text-violet-700">Tray {t.tray}</p>
        <p className="mt-0.5 text-[13px] font-bold text-forest-900">Needs cleaning</p>
        <p className="mt-2 text-[10px] font-semibold text-violet-700">Tap for checklist</p>
        <p className="mt-1 truncate font-mono text-[10px] text-stone-500">{b.id}</p>
      </button>);
    }
    return (<button onClick={() => m.sheet(`Start a batch · Tray ${t.tray}`, (close) => <StartBatchSheet tray={t.tray} close={close}/>)} className="rounded-[20px] border-2 border-dashed border-emerald-300 bg-white/70 p-2.5 text-left active:scale-[0.98]">
      <p className="text-[11px] font-semibold text-stone-500">Tray {t.tray}</p>
      <p className="mt-0.5 flex items-center gap-1 text-[13px] font-bold text-emerald-700"><Plus className="h-3.5 w-3.5"/>Start</p>
      <p className="mt-2 text-[10px] text-stone-500">Empty</p>
    </button>);
}
function BatchCard({ b, showOperator }: {
    b: Batch;
    showOperator?: boolean;
}) {
    const m = useMobile();
    const { db } = useStore();
    const prog = batchProgress(b, profileById(db, b.profileId));
    const st = STAGE_META[prog.stage];
    const active = ACTIVE_STAGES.includes(b.stage) && b.stage !== "harvested";
    const evalRec = b.evaluation === "completed" ? latestEval(db, b.id) : undefined;
    return (<button onClick={() => m.push({ id: "s-batch", batch: b.id })} className="flex w-full items-center gap-3 rounded-2xl border border-line bg-white p-3 text-left active:bg-canvas">
      <img src={PHOTOS[b.photo]} alt="" className="h-16 w-16 shrink-0 rounded-xl object-cover"/>
      <span className="min-w-0 flex-1">
        <span className="flex items-center justify-between gap-2"><span className="font-mono text-sm font-bold text-forest-900">{b.id}</span><Badge tone={st.tone} dot>{st.label}</Badge></span>
        <span className="mt-0.5 block truncate text-xs text-stone-500">{showOperator ? `${userById(db, b.operatorId)?.org ?? ""} · ` : ""}Tray {b.tray} · {active ? `Day ${prog.day} of ${prog.totalDays}` : b.harvest ? `${b.harvest.marketableKg} kg good to sell` : b.closedReason ?? fmtDate(b.startAt)}</span>
        {active ? (<span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-stone-100"><span className={cn("block h-full rounded-full", prog.stage === "ready" ? "bg-amber-500" : "bg-emerald-500")} style={{ width: `${prog.pct}%` }}/></span>) : b.evaluation ? (<span className="mt-1.5 flex items-center gap-1.5">{evalRec?.rating ? <SproutRating value={evalRec.rating} size={11}/> : <Badge tone={b.evaluation === "in_progress" ? "blue" : "amber"}>{b.evaluation === "in_progress" ? "Being checked" : "Waiting for a check"}</Badge>}</span>) : null}
      </span>
    </button>);
}
function StartBatchSheet({ tray, close }: {
    tray: Tray;
    close: () => void;
}) {
    const m = useMobile();
    const { db, actions } = useStore();
    const tel = useTelemetry();
    const approved = db.profiles.filter((p) => p.status === "approved");
    const [f, setF] = useState({ seedLot: "", seedKg: "1.5", profileId: approved[0]?.id ?? "", notes: "", cleaned: false });
    const [touched, setTouched] = useState(false);
    const [busy, setBusy] = useState(false);
    const p = approved.find((x) => x.id === f.profileId);
    const e = {
        seedLot: v.required(f.seedLot, "Seed pack code") || (!/^[A-Z0-9-]{4,}$/i.test(f.seedLot.trim()) ? "Use letters, numbers and dashes (e.g. MG-LOT-2615)." : ""),
        seedKg: v.range(parseFloat(f.seedKg), 0.5, 3, "Seed amount"),
        profileId: "",
        cleaned: f.cleaned ? "" : "Tick this once the tray is clean.",
    };
    const submit = async () => {
        setTouched(true);
        if (Object.values(e).some(Boolean))
            return;
        setBusy(true);
        await wait(600);
        setBusy(false);
        const r = await actions.startBatch({ tray, seedKg: parseFloat(f.seedKg), seedLot: f.seedLot.trim().toUpperCase(), profileId: f.profileId, notes: f.notes });
        if (!r.ok)
            return void m.ask({ title: "Batch not started", body: r.error, tone: "error", confirmLabel: "OK", cancelLabel: null });
        close();
        m.toast(r.message ?? "Batch started");
    };
    return (<div className="space-y-4">
      <MField label="Seed pack code" error={touched ? e.seedLot : ""}><input value={f.seedLot} onChange={(x) => setF({ ...f, seedLot: x.target.value })} placeholder="MG-LOT-2615" autoCapitalize="characters" className={cn(mInput(touched ? e.seedLot : ""), "font-mono uppercase")}/></MField>
      <MField label="Seed amount (kg)" error={touched ? e.seedKg : ""} hint="Between 0.5 and 3.0 kg per tray"><input type="number" inputMode="decimal" step="0.1" min="0.5" max="3" value={f.seedKg} onChange={(x) => setF({ ...f, seedKg: x.target.value })} className={mInput(touched ? e.seedKg : "")}/></MField>
      <MField label="Growing recipe" error={touched ? e.profileId : ""} hint={p ? `${p.growDays} days of growing · water every ${p.rinseEveryH} hours` : undefined}>
        <select value={f.profileId} onChange={(x) => setF({ ...f, profileId: x.target.value })} className={mInput(touched ? e.profileId : "")}>
          {!approved.length&&<option value="">No approved recipe · record batch only</option>}{db.profiles.filter((x) => x.status !== "retired").map((x) => <option key={x.id} value={x.id} disabled={x.status !== "approved"}>{x.name} v{x.version}{x.status !== "approved" ? " (draft — not approved yet)" : ""}</option>)}
        </select>
      </MField>
      <MField label="Notes" optional><textarea value={f.notes} maxLength={300} onChange={(x) => setF({ ...f, notes: x.target.value })} placeholder="Soak time, seed condition, anything unusual" className={cn(mTextarea(), "min-h-[80px]")}/></MField>
      <label className="flex items-start gap-2.5 text-[13px] text-stone-700"><input type="checkbox" checked={f.cleaned} onChange={(x) => setF({ ...f, cleaned: x.target.checked })} className="mt-0.5 h-4 w-4 shrink-0 accent-emerald-600"/>I cleaned this tray and its sprayers</label>
      {touched && e.cleaned && <p className="-mt-2 text-xs text-red-600" role="alert">{e.cleaned}</p>}
      <div className="grid grid-cols-2 gap-2 rounded-xl bg-canvas p-3 text-xs text-stone-600">
        <span>Clean water <b className={cn((tel.reading.freshTank ?? 0) < (p?.lowFreshPct ?? 15) ? "text-red-600" : "text-forest-900")}>{tel.reading.freshTank ?? "—"}%</b></span>
        <span>Used water <b className="text-forest-900">{tel.reading.wasteTank ?? "—"}%</b></span>
      </div>
      <Button block size="lg" loading={busy} onClick={submit}>Start batch on Tray {tray}</Button>
    </div>);
}
function SanitationSheet({ batch, close }: {
    batch: Batch;
    close: () => void;
}) {
    const m = useMobile();
    const { actions } = useStore();
    const items = ["Tray washed and rinsed", "Spray nozzles flushed", "Drain line cleared", "Approved sanitizing cycle finished", "Looked clean and smelled fresh"];
    const [checked, setChecked] = useState<string[]>([]);
    const [touched, setTouched] = useState(false);
    const submit = async () => {
        setTouched(true);
        if (checked.length < items.length)
            return;
        const r = await actions.recordSanitation(batch.id, checked);
        if(r.ok) close();
        m.toast(r.ok ? `Tray ${batch.tray} is clean and free` : r.error);
    };
    return (<div className="space-y-3">
      <p className="text-[13px] leading-relaxed text-stone-600">Finishes {batch.id} and frees Tray {batch.tray} for the next batch. This checklist isn't a food-safety certificate.</p>
      {items.map((i) => (<label key={i} className={cn("flex items-center gap-3 rounded-2xl border p-3 text-sm font-medium transition", checked.includes(i) ? "border-emerald-300 bg-emerald-50 text-emerald-900" : "border-line bg-white text-stone-700")}>
          <input type="checkbox" checked={checked.includes(i)} onChange={(x) => setChecked((c) => (x.target.checked ? [...c, i] : c.filter((y) => y !== i)))} className="h-5 w-5 accent-emerald-600"/>{i}
        </label>))}
      {touched && checked.length < items.length && <p className="text-xs text-red-600" role="alert">Tick every item first.</p>}
      <Button block size="lg" onClick={submit}>Done — free the tray</Button>
    </div>);
}
function OpEvaluations() {
    const m = useMobile();
    const { db, me } = useStore();
    if (!me)
        return null;
    const mine = db.evaluations.filter((e) => e.operatorId === me.id).sort((a, b) => b.requestedAt.localeCompare(a.requestedAt));
    const eligible = db.batches.filter((b) => b.operatorId === me.id && canRequestEval(db, b));
    const open = mine.filter((e) => e.status !== "completed");
    const done = mine.filter((e) => e.status === "completed");
    const row = (e: Evaluation) => (<button key={e.id} onClick={() => m.push({ id: "s-batch", batch: e.batchId })} className="w-full rounded-2xl border border-line bg-white p-3.5 text-left active:bg-canvas">
      <div className="flex items-center justify-between gap-2"><span className="text-sm font-bold text-forest-900"><span className="font-mono">{e.batchId}</span> <span className="font-normal text-stone-500">· {e.id}</span></span><EvalBadge e={e}/></div>
      <p className="mt-1 text-xs text-stone-500">{e.status === "completed" ? `Rated by ${userById(db, e.evaluatorId)?.name ?? "evaluator"} · ${e.completedAt ? fmtDate(e.completedAt) : ""}` : `Asked ${timeAgo(e.requestedAt)} · ${e.evaluatorId ? userById(db, e.evaluatorId)?.name : "any evaluator"}`}</p>
      {e.status === "completed" && <SproutRating value={e.rating ?? null} size={12} className="mt-1.5"/>}
    </button>);
    return (<>
      {eligible.length > 0 && (<MSection title="Ready for a quality check">
          <div className="space-y-2">{eligible.map((b) => <MItem key={b.id} icon={ClipboardCheck} tone="blue" title={`Batch ${b.id} · Tray ${b.tray}`} sub={b.harvest ? `Harvested ${fmtDate(b.harvest.at)}` : "Growing time is up"} right={<Button size="xs" onClick={() => m.push({ id: "s-request-eval", batch: b.id })}>Ask</Button>}/>)}</div>
        </MSection>)}
      <MSection title="Waiting for a rating">{open.length ? <div className="space-y-2">{open.map(row)}</div> : <MCard><EmptyState compact icon={ClipboardCheck} title="Nothing waiting" description="Ask for a quality check when a tray finishes growing."/></MCard>}</MSection>
      <MSection title="Rated">{done.length ? <div className="space-y-2">{done.map(row)}</div> : <MCard><p className="text-xs text-stone-500">No ratings yet.</p></MCard>}</MSection>
    </>);
}
function OpIrrigation() {
    const m = useMobile();
    const { db, me } = useStore();
    const now = useNow(15000);
    const [batch, setBatch] = useState("all");
    const [limit, setLimit] = useState(10);
    const ch = chamberFor(db, me?.id);
    const p = approvedProfile(db);
    const all = db.cycles.filter((c) => c.chamberId === ch?.id);
    const cycles = all.filter((c) => batch === "all" || c.trays.some((t) => t.batchId === batch));
    const water = dailyWater(db, ch?.id, 7, now);
    const ids = Array.from(new Set(all.flatMap((c) => c.trays.map((t) => t.batchId).filter((x): x is string => !!x))));
    const pick = () => m.sheet("Filter by batch", (close) => (<div className="space-y-2">
      <MOption label="All batches" sub={`${all.length} waterings`} selected={batch === "all"} onClick={() => { setBatch("all"); setLimit(10); close(); }}/>
      {ids.map((id) => { const b = db.batches.find((x) => x.id === id); return <MOption key={id} label={`Batch ${id}`} sub={b ? `Tray ${b.tray} · ${STAGE_META[stageOf(db, b)].label}` : undefined} selected={batch === id} onClick={() => { setBatch(id); setLimit(10); close(); }}/>; })}
    </div>));
    return (<>
      <MSection>
        <div className="grid grid-cols-3 gap-2">
          {([["Waterings today", String(water.todayCycles)], ["Water today", `${water.today.toFixed(2)} L`], ["Next watering", fmtTime(iso(nextRinseAt(p?.rinseEveryH ?? 4, now)))]] as const).map(([k, val]) => (<div key={k} className="rounded-2xl border border-line bg-white p-3"><p className="text-[10px] font-semibold text-stone-500">{k}</p><p className="mt-1 text-[15px] font-extrabold text-forest-900">{val}</p></div>))}
        </div>
        <MCard className="mt-2.5 p-3.5">
          <div className="flex items-center justify-between"><p className="text-xs font-semibold text-stone-600">Water used · last 7 days</p><p className="text-xs font-bold text-forest-900">{fmtNum(water.total, 1)} L</p></div>
          <WeekBars data={water.series} className="mt-3 h-20"/>
          <p className="mt-2 text-[10px] text-stone-500">Days without watering show as zero.</p>
        </MCard>
      </MSection>
      <MSection title="Watering history" action={<button onClick={pick} className="flex items-center gap-1 rounded-full border border-line bg-white px-3 py-1 text-xs font-semibold text-stone-700">{batch === "all" ? "All batches" : `Batch ${batch}`}<ChevronDown className="h-3.5 w-3.5"/></button>}>
        {cycles.length ? <div className="space-y-2">{cycles.slice(0, limit).map((c) => <CycleRow key={c.id} c={c}/>)}</div> : <MCard><EmptyState compact icon={Droplets} title="No waterings yet"/></MCard>}
        {cycles.length > limit && <Button block variant="ghost" size="sm" className="mt-2" onClick={() => setLimit((l) => l + 10)}>Show more ({cycles.length - limit})</Button>}
      </MSection>
    </>);
}
function CycleRow({ c }: {
    c: IrrigationCycle;
}) {
    const m = useMobile();
    const total = c.trays.reduce((a, t) => a + t.deliveredL, 0);
    const drainIssue = c.trays.some((t) => t.drainage === "failed");
    const tone: "green" | "amber" | "red" = c.state !== "completed" ? "red" : drainIssue ? "amber" : "green";
    return (<button onClick={() => m.sheet("Watering details", () => <CycleDetails c={c}/>)} className="flex w-full items-center gap-3 rounded-2xl border border-line bg-white p-3 text-left active:bg-canvas">
      <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-xl", M_TONE[tone])}>{c.state === "completed" ? <Droplets className="h-[18px] w-[18px]"/> : <Ban className="h-[18px] w-[18px]"/>}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-forest-900">{c.state === "completed" ? `${c.source === "manual" ? "Extra" : "Scheduled"} watering · ${total.toFixed(2)} L` : c.state === "rejected" ? "Watering stopped" : "Watering didn't finish"}</span>
        <span className="block truncate text-xs text-stone-500">{fmtDateTime(c.at)} · {c.state === "completed" ? c.trays.map((t) => `T${t.tray}`).join(" · ") : plainReason(c.reason ?? "")}</span>
      </span>
      <Badge tone={tone}>{c.state === "completed" ? (drainIssue ? "Drain problem" : "Drained OK") : c.state === "rejected" ? "Stopped" : "Didn't finish"}</Badge>
    </button>);
}
function CycleDetails({ c }: {
    c: IrrigationCycle;
}) {
    const rows: [
        ReactNode,
        ReactNode
    ][] = [["Cycle", <span className="font-mono">{c.id}</span>], ["Time", fmtDateTime(c.at)], ["Started by", c.source === "manual" ? `Extra watering${c.by ? ` · ${c.by}` : ""}` : "Schedule (growing recipe)"], ["Result", c.state === "completed" ? "Finished" : c.state === "rejected" ? "Stopped by a safety check" : "Didn't finish"]];
    if (c.reason)
        rows.push(["Why", plainReason(c.reason)]);
    return (<div className="space-y-3">
      <MRows rows={rows}/>
      {c.trays.length > 0 && (<div className="overflow-hidden rounded-2xl border border-line">
          <table className="w-full text-left text-xs">
            <thead className="bg-canvas text-[10px] uppercase tracking-wide text-stone-500"><tr><th className="px-3 py-2 font-semibold">Tray</th><th className="px-3 py-2 font-semibold">Batch</th><th className="px-3 py-2 font-semibold">Water</th><th className="px-3 py-2 font-semibold">Drained?</th></tr></thead>
            <tbody className="divide-y divide-line text-stone-700">
              {c.trays.map((t) => <tr key={t.tray}><td className="px-3 py-2 font-semibold">Tray {t.tray}</td><td className="px-3 py-2 font-mono">{t.batchId ?? "—"}</td><td className="px-3 py-2">{t.deliveredL.toFixed(2)} L · {t.durationS} s</td><td className="px-3 py-2"><Badge tone={t.drainage === "verified" ? "green" : t.drainage === "failed" ? "red" : "gray"}>{t.drainage === "verified" ? "Yes" : t.drainage === "failed" ? "No" : "—"}</Badge></td></tr>)}
            </tbody>
          </table>
        </div>)}
      <p className="text-[11px] leading-relaxed text-stone-500">One water meter measures each tray while its valve is open. Trays are watered one at a time.</p>
    </div>);
}
/* ---------------- Check requests (evaluator) ---------------- */
function EvaluatorSprout() {
    const { db, me } = useStore();
    const unread = useUnread();
    const [tab, setTab] = useState<"requests" | "completed" | "batches">("requests");
    const [q, setQ] = useState("");
    if (!me)
        return null;
    const open = openQueue(db, me);
    const done = db.evaluations.filter((e) => e.status === "completed" && e.evaluatorId === me.id).sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? ""));
    const needle = q.trim().toLowerCase();
    const batches = db.batches.filter((b) => !needle || `${b.id} ${userById(db, b.operatorId)?.org ?? ""} ${b.chamberId}`.toLowerCase().includes(needle)).sort((a, b) => b.startAt.localeCompare(a.startAt));
    return (<div>
      <MTop title="Check requests" sub="From growers · oldest first" right={<MBell count={unread}/>}/>
      <div className="px-4 pt-3"><MSegment value={tab} onChange={setTab} items={[{ id: "requests", label: "To check", count: open.length }, { id: "completed", label: "Rated", count: done.length }, { id: "batches", label: "Batches" }]}/></div>
      {tab === "requests" && <MSection>{open.length ? <div className="space-y-2.5">{open.map((e) => <EvalQueueCard key={e.id} e={e}/>)}</div> : <MCard><EmptyState compact icon={ClipboardCheck} title="No requests right now" description="New requests from growers show up here."/></MCard>}</MSection>}
      {tab === "completed" && <MSection>{done.length ? <div className="space-y-2.5">{done.map((e) => <EvalQueueCard key={e.id} e={e}/>)}</div> : <MCard><EmptyState compact icon={BadgeCheck} title="Nothing rated yet"/></MCard>}</MSection>}
      {tab === "batches" && (<MSection>
          <div className="relative mb-3">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-500"/>
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Batch, grower or chamber" aria-label="Search batches" className={cn(mInput(), "h-11 pl-10")}/>
          </div>
          <div className="space-y-2.5">{batches.map((b) => <BatchCard key={b.id} b={b} showOperator/>)}</div>
          {!batches.length && <EmptyState compact icon={Boxes} title="No batches match"/>}
          <p className="mt-3 text-center text-[11px] text-stone-500">View only — evaluators can't change batch records.</p>
        </MSection>)}
    </div>);
}
/* ---------------- Batch detail ---------------- */
function BatchScreen({ batchId }: {
    batchId: string;
}) {
    const m = useMobile();
    const { db, me, actions } = useStore();
    const tel = useTelemetry();
    const b = db.batches.find((x) => x.id === batchId);
    if (!b || !me)
        return <NotFound />;
    if (me.role === "operator" && b.operatorId !== me.id)
        return <Denied />;
    const p = profileById(db, b.profileId);
    const prog = batchProgress(b, p);
    const st = STAGE_META[prog.stage];
    const op = userById(db, b.operatorId);
    const water = batchWater(db, b.id);
    const evalRec = latestEval(db, b.id);
    const events = db.cycles.filter((c) => c.trays.some((t) => t.batchId === b.id)).slice(0, 4);
    const operator = me.role === "operator";
    const active = ACTIVE_STAGES.includes(b.stage) && b.stage !== "harvested";
    const isReady = prog.stage === "ready" && b.stage !== "harvested";
    const eligible = canRequestEval(db, b);
    const openEval = evalRec && evalRec.status !== "completed" ? evalRec : undefined;
    const canEvaluate = me.role === "evaluator" && !!openEval && (!openEval.evaluatorId || openEval.evaluatorId === me.id);
    const cancellable = ["scheduled", "soaking", "growing"].includes(b.stage) && !isReady;
    const liveMass = b.chamberId === LIVE_CHAMBER && ACTIVE_STAGES.includes(b.stage) ? (tel.mass[b.tray - 1] ?? null) : null;
    const rows: [
        ReactNode,
        ReactNode
    ][] = [["Seed pack", <span className="font-mono">{b.seedLot}</span>], ["Seed used", `${b.seedKg ?? "—"} kg`], ["Growing recipe", p ? `${p.name} v${p.version}` : "—"], ["Watering", p ? `Every ${p.rinseEveryH} hours · ${p.rinseSecondsPerTray} s per tray` : "—"], ["Water used", `${water.toFixed(2)} L`]];
    if (liveMass !== null)
        rows.push(["Tray weight now (wet)", `${liveMass.toFixed(2)} kg`]);
    const cancel = async () => {
        if (!(await m.ask({ title: `Cancel ${b.id}?`, body: "The batch is marked as cancelled and the tray is freed. Its records are kept.", tone: "danger", confirmLabel: "Cancel batch", cancelLabel: "Keep batch", icon: Ban })))
            return;
        const r = await actions.cancelBatch(b.id, "Cancelled by operator (mobile)");
        m.toast(r.ok ? r.message ?? "Batch cancelled" : r.error);
    };
    return (<div>
      <div className="relative h-56 bg-stone-200">
        <img src={PHOTOS[b.photo]} alt={`Batch ${b.id} sprouts`} className="h-full w-full object-cover"/>
        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-black/30"/>
        <button onClick={m.back} aria-label="Back" className="absolute left-3 top-3 grid h-10 w-10 place-items-center rounded-full bg-white/95 text-forest-900 shadow"><ArrowLeft className="h-5 w-5"/></button>
        <div className="absolute inset-x-4 bottom-4 text-white">
          <Badge tone={st.tone} dot className="bg-white/95">{st.label}</Badge>
          <p className="mt-2 text-[11px] font-semibold text-emerald-100">Mung bean sprouts · Tray {b.tray} · {b.chamberId}</p>
          <h1 className="text-[26px] font-extrabold leading-tight tracking-tight">Batch {b.id}</h1>
          <p className="text-xs text-white/80">{op?.org ?? ""} · started {fmtDate(b.startAt)}</p>
        </div>
      </div>

      {(active || b.stage === "cancelled") && (<MSection>
          {active && (<MCard>
              <div className="flex items-end justify-between"><div><p className="text-[11px] font-semibold text-stone-500">Growing progress</p><p className="text-xl font-extrabold text-forest-900">Day {prog.day} of {prog.totalDays}</p></div><p className="text-sm font-bold text-stone-700">{prog.pct}%</p></div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-stone-100"><div className={cn("h-full rounded-full transition-all", isReady ? "bg-amber-500" : "bg-emerald-500")} style={{ width: `${prog.pct}%` }}/></div>
              <p className="mt-1.5 text-[11px] text-stone-500">Expected to be ready {fmtDateTime(prog.estHarvest)}</p>
            </MCard>)}
          {isReady && <Callout tone="amber" className="mt-3" title="Growing time is up">Check the sprouts first — time alone doesn't make them ready to sell. Then weigh and record the harvest.</Callout>}
          {b.stage === "cancelled" && <Callout tone="red" title="Cancelled">{b.closedReason ?? "Cancelled by operator."}</Callout>}
        </MSection>)}

      <MSection title="Batch details"><MRows rows={rows}/></MSection>

      {b.harvest && (<MSection title="Harvest" action={<span className="text-[11px] text-stone-500">weighed by hand</span>}>
          <MRows rows={[["Good to sell", `${b.harvest.marketableKg} kg`], ["Thrown out", `${b.harvest.rejectedKg} kg · ${b.harvest.reason}`], ["Water per kg", b.harvest.marketableKg > 0 ? `${(water / b.harvest.marketableKg).toFixed(2)} L/kg (rinsing only)` : "Not available"], ["Recorded", `${fmtDateTime(b.harvest.at)} · ${b.harvest.by}`]]}/>
          {b.sanitation && <p className="mt-2 text-[11px] leading-relaxed text-stone-500">Cleaned {fmtDateTime(b.sanitation.at)} by {b.sanitation.by}: {b.sanitation.checklist.join(" · ")}</p>}
        </MSection>)}

      <MSection title="Quality check">
        {evalRec ? <EvalStatusCard e={evalRec}/> : <MCard><p className="text-[13px] leading-relaxed text-stone-600">{eligible ? "Not asked yet. Ask an evaluator to check and rate this batch." : b.stage === "cancelled" ? "Cancelled batches can't be rated." : "You can ask once the growing time is up."}</p></MCard>}
      </MSection>

      <MSection title="Waterings" action={operator ? <button onClick={() => m.reset({ id: "s-sprout", tab: "irrigation" })} className="text-xs font-semibold text-emerald-700">See all</button> : undefined}>
        {events.length ? <div className="space-y-2">{events.map((c) => <CycleRow key={c.id} c={c}/>)}</div> : <MCard><p className="text-xs text-stone-500">No waterings recorded for this batch yet.</p></MCard>}
      </MSection>

      {b.notes && <MSection title="Notes"><p className="rounded-2xl border border-line bg-white p-3.5 text-[13px] leading-relaxed text-stone-600">{b.notes}</p></MSection>}

      {operator && (isReady || b.stage === "harvested" || eligible || cancellable) && (<MActions className="space-y-2">
          {isReady && <Button block size="lg" icon={Sparkles} onClick={() => m.push({ id: "s-harvest", batch: b.id })}>Record harvest</Button>}
          {b.stage === "harvested" && <Button block size="lg" icon={CheckCircle2} onClick={() => m.sheet(`Cleaning · Tray ${b.tray}`, (close) => <SanitationSheet batch={b} close={close}/>)}>Cleaning checklist</Button>}
          {eligible && <Button block size="lg" variant={isReady || b.stage === "harvested" ? "outline" : "primary"} icon={ClipboardCheck} iconRight={ArrowRight} onClick={() => m.push({ id: "s-request-eval", batch: b.id })}>Ask for a quality check</Button>}
          {cancellable && <Button block variant="ghost" className="text-red-600 hover:bg-red-50 hover:text-red-700" onClick={cancel}>Cancel batch</Button>}
        </MActions>)}
      {canEvaluate && openEval && <MActions><Button block size="lg" icon={ClipboardCheck} onClick={() => m.push({ id: "s-evaluate", evalId: openEval.id })}>{openEval.status === "pending" ? "Start the quality check" : "Continue the quality check"}</Button></MActions>}
      {me.role === "evaluator" && !canEvaluate && <p className="px-4 pt-4 text-center text-[11px] text-stone-500">View only — evaluators can't change batch records.</p>}
    </div>);
}
function EvalStatusCard({ e }: {
    e: Evaluation;
}) {
    const { db } = useStore();
    const ev = userById(db, e.evaluatorId);
    const steps: {
        label: string;
        sub: string;
        done: boolean;
    }[] = [
        { label: "Asked", sub: `${fmtDateTime(e.requestedAt)} · ${e.evaluatorId ? `for ${ev?.name ?? "evaluator"}` : "any evaluator"}`, done: true },
        { label: "Check started", sub: e.status === "pending" ? "Waiting for an evaluator to take it" : `By ${ev?.name ?? "evaluator"}`, done: e.status !== "pending" },
        { label: "Rated", sub: e.status === "completed" && e.completedAt ? fmtDateTime(e.completedAt) : "Not yet", done: e.status === "completed" },
    ];
    return (<div className="rounded-2xl border border-blue-100 bg-blue-50/50 p-4">
      <div className="flex items-center justify-between gap-2"><p className="font-mono text-sm font-bold text-forest-900">{e.id}</p><EvalBadge e={e}/></div>
      {e.status === "completed" ? (<>
          <SproutRating value={e.rating ?? null} className="mt-2"/>
          {e.observations && <p className="mt-2 text-[13px] leading-relaxed text-stone-700">“{e.observations}”</p>}
          <div className="mt-2.5 grid grid-cols-2 gap-1.5">{RATING_CRITERIA.map((c) => <div key={c} className="rounded-lg bg-white/80 px-2 py-1.5 text-[11px] text-stone-500">{c}<b className="block text-forest-900">{e.criteria?.[c] ?? "—"} / 5</b></div>)}</div>
          <p className="mt-2 text-[11px] text-stone-500">By {ev?.name ?? "evaluator"} · {e.completedAt ? fmtDateTime(e.completedAt) : ""}{e.photoAttached ? " · photo attached" : ""}</p>
        </>) : (<ol className="mt-3 space-y-3">
          {steps.map((s) => (<li key={s.label} className="flex gap-3">
              <span className={cn("mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full", s.done ? "bg-emerald-600 text-white" : "border-2 border-stone-300 bg-white")}>{s.done && <CheckCircle2 className="h-3.5 w-3.5"/>}</span>
              <span><span className={cn("block text-[13px] font-semibold", s.done ? "text-forest-900" : "text-stone-500")}>{s.label}</span><span className="block text-[11px] text-stone-500">{s.sub}</span></span>
            </li>))}
        </ol>)}
      {e.notes && e.status !== "completed" && <p className="mt-3 rounded-xl bg-white/80 p-2.5 text-[11px] text-stone-600">Grower's notes: {e.notes}</p>}
    </div>);
}
/* ---------------- Request evaluation ---------------- */
function RequestEvalScreen({ batchId }: {
    batchId: string;
}) {
    const m = useMobile();
    const { db, actions } = useStore();
    const [who, setWho] = useState("");
    const [handoff, setHandoff] = useState<"" | "pickup" | "deliver">("");
    const [notes, setNotes] = useState("");
    const [touched, setTouched] = useState(false);
    const [busy, setBusy] = useState(false);
    const b = db.batches.find((x) => x.id === batchId);
    if (!b)
        return <NotFound />;
    const evaluators = db.users.filter((u) => u.role === "evaluator" && u.status === "active");
    const chosen = evaluators.find((u) => u.id === who);
    const eligible = canRequestEval(db, b);
    const errs = { handoff: handoff ? "" : "Choose how the evaluator gets the sample.", notes: notes.length > 300 ? "Keep notes under 300 characters." : "" };
    const choose = () => m.sheet("Choose an evaluator", (close) => (<div className="space-y-2">
      <MOption label="Any evaluator" sub="The first approved evaluator to take it" selected={who === ""} onClick={() => { setWho(""); close(); }}/>
      {evaluators.map((u) => <MOption key={u.id} label={u.name} sub={`${u.org} · ${u.serialId}`} selected={who === u.id} onClick={() => { setWho(u.id); close(); }}/>)}
    </div>));
    const submit = async () => {
        setTouched(true);
        const list = Object.values(errs).filter(Boolean);
        if (list.length)
            return void checkInput(m, list);
        if (!(await m.ask({ title: "Send the request?", body: `${b.id} goes to ${chosen ? chosen.name : "any evaluator"}. It shows up on their board straight away.`, confirmLabel: "Send request", icon: ClipboardCheck })))
            return;
        setBusy(true);
        await wait(700);
        setBusy(false);
        const composed = [handoff === "pickup" ? "Sample pickup at the chamber" : "Sample delivered to the evaluator", notes.trim()].filter(Boolean).join(" · ");
        const r = await actions.requestEvaluation(b.id, who || undefined, composed);
        if (!r.ok)
            return void m.ask({ title: "Request not sent", body: r.error, tone: "error", confirmLabel: "OK", cancelLabel: null });
        await m.ask({ title: "Request sent", body: `${b.id} is on the evaluators' board. We'll let you know when it's rated.`, tone: "success", confirmLabel: "Continue", cancelLabel: null });
        m.reset({ id: "s-sprout", tab: "evaluation" });
    };
    return (<div>
      <MTop back title="Ask for a quality check" sub={`Batch ${b.id} · Tray ${b.tray}`}/>
      <MSection>
        <div className="flex items-center gap-3 rounded-2xl border border-line bg-white p-3">
          <img src={PHOTOS[b.photo]} alt="" className="h-14 w-14 shrink-0 rounded-xl object-cover"/>
          <div className="min-w-0 flex-1"><p className="font-mono text-sm font-bold text-forest-900">{b.id}</p><p className="truncate text-xs text-stone-500">{STAGE_META[stageOf(db, b)].label} · {b.seedKg ?? "—"} kg seed · {b.seedLot}</p></div>
        </div>
        {!eligible && <Callout tone="amber" className="mt-3" title="Can't ask right now">This batch already has a request open, was already rated, or hasn't finished growing.</Callout>}
      </MSection>
      <MSection title="Evaluator">
        <button onClick={choose} className="flex w-full items-center gap-3 rounded-2xl border border-line bg-white p-3 text-left">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-blue-50 text-blue-700"><UserRound className="h-[18px] w-[18px]"/></span>
          <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-forest-900">{chosen ? chosen.name : "Any evaluator"}</span><span className="block truncate text-xs text-stone-500">{chosen ? chosen.org : "Shared board · approved evaluators"}</span></span>
          <ChevronDown className="h-4 w-4 shrink-0 text-stone-500"/>
        </button>
      </MSection>
      <MSection title="How they'll get a sample">
        <div className="space-y-2" role="radiogroup" aria-label="Sample handoff">
          <MOption label="Pickup at the chamber" sub="The evaluator collects a sample on site" selected={handoff === "pickup"} onClick={() => setHandoff("pickup")}/>
          <MOption label="Deliver to the evaluator" sub="You bring a bagged sample to the lab" selected={handoff === "deliver"} onClick={() => setHandoff("deliver")}/>
        </div>
        {touched && errs.handoff && <p className="mt-1.5 text-xs text-red-600" role="alert">{errs.handoff}</p>}
      </MSection>
      <MSection>
        <MField label="Notes for the evaluator" optional error={touched ? errs.notes : ""} hint={`${notes.length}/300`}>
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={320} placeholder="Observations, pickup time, anything the evaluator should know" className={mTextarea(touched ? errs.notes : "")}/>
        </MField>
      </MSection>
      <MActions><Button block size="lg" icon={ClipboardCheck} loading={busy} disabled={!eligible} onClick={submit}>Send request</Button></MActions>
    </div>);
}
/* ---------------- Record harvest ---------------- */
function HarvestScreen({ batchId }: {
    batchId: string;
}) {
    const m = useMobile();
    const { db, actions } = useStore();
    const tel = useTelemetry();
    const [f, setF] = useState({ m: "", r: "0", reason: "", measured: false });
    const [touched, setTouched] = useState(false);
    const [busy, setBusy] = useState(false);
    const b = db.batches.find((x) => x.id === batchId);
    if (!b)
        return <NotFound />;
    const mk = parseFloat(f.m), rj = parseFloat(f.r);
    const e = { m: v.range(mk, 0.1, 25, "Good-to-sell weight"), r: v.range(rj, 0, 10, "Thrown-out weight"), reason: rj > 0 && !f.reason.trim() ? "Say why some were thrown out." : "", measured: f.measured ? "" : "Confirm you weighed them after draining." };
    const submit = async () => {
        setTouched(true);
        const list = Object.values(e).filter(Boolean);
        if (list.length)
            return void checkInput(m, list);
        if (!(await m.ask({ title: `Save the harvest for Tray ${b.tray}?`, body: `${mk} kg good to sell and ${rj} kg thrown out. Tray ${b.tray} then needs cleaning before its next batch.`, confirmLabel: "Save harvest", icon: Sparkles })))
            return;
        setBusy(true);
        await wait(600);
        setBusy(false);
        const r = await actions.recordHarvest(b.id, { marketableKg: mk, rejectedKg: rj, reason: f.reason || "None" });
        if (!r.ok)
            return void m.ask({ title: "Harvest not saved", body: r.error, tone: "error", confirmLabel: "OK", cancelLabel: null });
        await m.ask({ title: "Harvest saved", body: r.message, tone: "success", confirmLabel: "Continue", cancelLabel: null });
        m.back();
    };
    const loadCell = b.chamberId === LIVE_CHAMBER ? (tel.mass[b.tray - 1] ?? null) : null;
    return (<div>
      <MTop back title="Record the harvest" sub={`Batch ${b.id} · Tray ${b.tray}`}/>
      <MSection>
        <Callout tone="blue" icon={Scale}>Weigh the drained sprouts on a scale. Don't use the tray weight from the machine — it includes water{loadCell !== null ? ` (now ${loadCell.toFixed(2)} kg)` : ""}.</Callout>
      </MSection>
      <MSection>
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <MField label="Good to sell (kg)" error={touched ? e.m : ""}><input type="number" inputMode="decimal" step="0.1" min="0" value={f.m} onChange={(x) => setF({ ...f, m: x.target.value })} placeholder="6.8" className={mInput(touched ? e.m : "")}/></MField>
            <MField label="Thrown out (kg)" error={touched ? e.r : ""}><input type="number" inputMode="decimal" step="0.1" min="0" value={f.r} onChange={(x) => setF({ ...f, r: x.target.value })} className={mInput(touched ? e.r : "")}/></MField>
          </div>
          <MField label="Why some were thrown out" optional={!(rj > 0)} error={touched ? e.reason : ""}><input value={f.reason} maxLength={120} onChange={(x) => setF({ ...f, reason: x.target.value })} placeholder="e.g. Trimmed brown root tips" className={mInput(touched ? e.reason : "")}/></MField>
          <label className="flex items-start gap-2.5 text-[13px] text-stone-700"><input type="checkbox" checked={f.measured} onChange={(x) => setF({ ...f, measured: x.target.checked })} className="mt-0.5 h-4 w-4 shrink-0 accent-emerald-600"/>I weighed them after draining, on a scale</label>
          {touched && e.measured && <p className="-mt-2 text-xs text-red-600" role="alert">{e.measured}</p>}
        </div>
      </MSection>
      <MActions><Button block size="lg" icon={Sparkles} loading={busy} onClick={submit}>Save harvest</Button></MActions>
    </div>);
}
/* ---------------- Machine ---------------- */
const DOMAIN: Record<SensorKey, [
    number,
    number
]> = { airTemp: [15, 35], humidity: [50, 100], waterTemp: [10, 30], light: [0, 100], freshTank: [0, 100], wasteTank: [0, 100], flow: [0, 2] };
const COMP_ICON: Record<Component["kind"], LucideIcon> = { controller: Cpu, gateway: Server, pump: Droplets, valve: Droplet, sensor: Gauge, storage: HardDrive };
const COMP_STATUS: Record<Component["status"], {
    label: string;
    tone: "green" | "red" | "amber" | "gray";
}> = { ok: { label: "Working", tone: "green" }, fault: { label: "Fault", tone: "red" }, maintenance: { label: "Being fixed", tone: "amber" }, offline: { label: "Offline", tone: "gray" } };
const COMP_GROUPS: {
    label: string;
    kinds: Component["kind"][];
}[] = [
    { label: "Brain & records", kinds: ["controller", "gateway", "storage"] },
    { label: "Water parts", kinds: ["pump", "valve"] },
    { label: "Sensors", kinds: ["sensor"] },
];
const ALERT_COMPONENT: Record<string, string> = {
    "valve-v2": "CMP-05", "fresh-low": "CMP-11", "waste-high": "CMP-12", "air-high": "CMP-08", "sensor-airTemp": "CMP-08", "sensor-humidity": "CMP-08",
    "sensor-waterTemp": "CMP-09", "sensor-light": "CMP-10", "sensor-freshTank": "CMP-11", "sensor-wasteTank": "CMP-12", "sensor-flow": "CMP-07",
};
function MachineScreen() {
    const m = useMobile();
    const { db, me } = useStore();
    const now = useNow(1000);
    const unread = useUnread();
    const operator = me?.role === "operator";
    const ch = operator ? chamberFor(db, me?.id) : db.chambers.find((c) => c.id === LIVE_CHAMBER);
    const link = useLink(ch?.id ?? "");
    if (!ch)
        return <div><MTop title={operator ? "Machine" : "Conditions"} right={<MBell count={unread}/>}/><MSection><MCard><EmptyState icon={Cpu} title="No chamber linked" description="Your chamber appears here once the administrator pairs it with your account."/></MCard></MSection></div>;
    const reading = link.snap.reading;
    const stale = link.state !== "live";
    const comps = db.components.filter((c) => c.chamberId === ch.id);
    const okCount = comps.filter((c) => c.status === "ok").length;
    const alerts = db.alerts.filter((a) => a.chamberId === ch.id && a.state !== "resolved");
    const maint = db.maintenance.filter((x) => x.chamberId === ch.id).slice(0, 5);
    const trays = traysOf(db, ch.id);
    const L = linkInfo(link.state, link.snap.lastAt, (link.tel.queued ?? 0), link.live, now);
    return (<div>
      <MTop title={operator ? "Machine" : "Conditions"} sub={<span className="inline-flex items-center gap-1.5"><StatusDot tone={L.tone} pulse={link.state === "live"}/>{L.short} · {ch.name}{operator ? "" : " · view only"}</span>} right={<MBell count={unread}/>}/>
      <MSection>
        <div className="flex items-center gap-4 rounded-3xl bg-gradient-to-br from-forest-800 to-forest-900 p-4 text-white">
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-200">Machine health</p>
            <p className="mt-1 text-[30px] font-extrabold leading-none">{comps.length ? okCount : "—"}<span className="text-base font-semibold text-emerald-200">{comps.length ? ` / ${comps.length}` : ""}</span></p>
            <p className="mt-1 text-xs text-emerald-50/80">{comps.length ? "parts working" : "Parts list coming soon"}</p>
            <p className="mt-2 truncate text-[11px] text-emerald-50/70">{L.text}</p>
          </div>
          <Ring dark size={72} pct={comps.length ? okCount / comps.length : 0} center={<><span className="block">{comps.length ? Math.round((okCount / comps.length) * 100) : 0}%</span><span className="block text-[9px] font-semibold text-emerald-200">working</span></>}/>
        </div>
        {link.live && <p className="mt-2 px-1 text-[11px] text-stone-500">Last synced {timeAgo(iso(link.tel.lastSyncAt), now)}{link.tel.queued ? ` · ${link.tel.queued} readings waiting to send` : ""}</p>}
      </MSection>

      {alerts.length > 0 && <MSection title="Alerts" action={<span className="text-[11px] text-stone-500">{alerts.length} open</span>}><div className="space-y-2">{alerts.map((a) => <AlertCardM key={a.id} a={a}/>)}</div></MSection>}

      <MSection title="Conditions" action={<span className="text-[11px] text-stone-500">{link.live ? "updates every few seconds" : "last reading"}</span>}>
        <div className="space-y-2">{(["airTemp", "humidity", "waterTemp", "light", "freshTank", "wasteTank", "flow"] as SensorKey[]).map((k) => <ReadingCardM key={k} k={k} value={reading[k]} stale={stale} chamberId={ch.id}/>)}</div>
        <p className="mt-2 text-[11px] text-stone-500">A dash (—) means no reading came in. It's never shown as zero.</p>
      </MSection>

      {link.live && (<MSection title="Tray weights" action={<span className="text-[11px] text-stone-500">includes water</span>}>
          <div className="grid grid-cols-3 gap-2">
            {trays.map((t, i) => (<div key={t.tray} className="rounded-2xl border border-line bg-white p-3">
                <p className="flex items-center gap-1 text-[11px] font-semibold text-stone-500"><Scale className="h-3 w-3"/>Tray {t.tray}</p>
                <p className="mt-1 text-lg font-extrabold text-forest-900">{(link.tel.mass[i]?.toFixed(2) ?? "—")}<span className="ml-0.5 text-[10px] font-semibold text-stone-500">kg</span></p>
                <p className="truncate text-[10px] text-stone-500">{t.batch ? t.batch.id : "Empty tray"}</p>
              </div>))}
          </div>
          <p className="mt-2 text-[11px] text-stone-500">These include water in the tray. Weigh the harvest separately after draining.</p>
        </MSection>)}

      <MSection title="Parts" action={<span className="text-[11px] text-stone-500">{comps.length} parts</span>}>
        {comps.length ? (<div className="space-y-4">
            {COMP_GROUPS.map((g) => {
                const list = comps.filter((c) => g.kinds.includes(c.kind));
                if (!list.length)
                    return null;
                return (<div key={g.label}>
                  <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-stone-500">{g.label}</p>
                  <div className="space-y-2">{list.map((c) => { const s = COMP_STATUS[c.status]; return <MItem key={c.id} icon={COMP_ICON[c.kind]} tone={s.tone} title={c.name} sub={c.note ?? c.detail} right={<Badge tone={s.tone} dot>{s.label}</Badge>} onClick={() => m.sheet("Part details", (close) => <ComponentSheet id={c.id} close={close}/>)}/>; })}</div>
                </div>);
            })}
          </div>) : <MCard><EmptyState compact icon={Cpu} title="Parts list coming soon" description="No equipment parts have been recorded for this chamber."/></MCard>}
      </MSection>

      {operator && (<MSection>
          <button onClick={() => m.push({ id: "s-maintenance" })} className="flex w-full items-center gap-3 rounded-2xl bg-emerald-700 p-4 text-left text-white shadow-sm active:scale-[0.99]">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/15"><Wrench className="h-5 w-5"/></span>
            <span className="min-w-0 flex-1"><span className="block text-[11px] text-emerald-100">Something broken?</span><span className="block text-sm font-bold">Ask for a repair</span></span>
            <ChevronRight className="h-5 w-5 shrink-0"/>
          </button>
        </MSection>)}

      <MSection title="Repairs" action={<span className="text-[11px] text-stone-500">recent</span>}>
        {maint.length ? (<div className="space-y-2">
            {maint.map((x) => {
                const c = db.components.find((k) => k.id === x.componentId);
                const tone = x.status === "closed" ? "green" : x.status === "in_progress" ? "blue" : "amber";
                return <MItem key={x.id} icon={Wrench} tone={tone} title={`${x.id} · ${c?.name ?? x.componentId}`} sub={x.issue} right={<span className="shrink-0 text-right"><Badge tone={tone}>{x.status === "open" ? "Waiting" : x.status === "in_progress" ? "Being fixed" : x.kind === "record" ? "Fixed by grower" : "Done"}</Badge><span className="mt-1 block text-[10px] text-stone-500">{fmtShort(x.at)}</span></span>}/>;
            })}
          </div>) : <MCard><EmptyState compact icon={Wrench} title="No repairs yet"/></MCard>}
      </MSection>
      {!operator && <MSection><Callout tone="gray">View only. The grower handles watering and repairs.</Callout></MSection>}
    </div>);
}
function ReadingCardM({ k, value, stale, chamberId }: {
    k: SensorKey;
    value: number | null;
    stale: boolean;
    chamberId: string;
}) {
    const m = useMobile();
    const { db } = useStore();
    const p = approvedProfile(db);
    const meta = SENSOR_META[k];
    const st = plainStatus(p, k, value);
    const late = stale && value !== null;
    const tone: Tone = late ? "gray" : levelTone(st.level);
    const r: [
        number,
        number
    ] | null = k === "freshTank" ? [p?.lowFreshPct ?? 15, 100] : k === "wasteTank" ? [0, p?.highWastePct ?? 85] : rangeFor(p, k);
    const [d0, d1] = DOMAIN[k];
    const pos = (x: number) => Math.max(0, Math.min(100, ((x - d0) / (d1 - d0)) * 100));
    return (<button onClick={() => m.sheet(PLAIN[k].name, () => <SensorSheet k={k} chamberId={chamberId}/>)} className="w-full rounded-[20px] border border-line bg-white p-3.5 text-left active:bg-canvas">
      <span className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2"><span className={cn("grid h-8 w-8 shrink-0 place-items-center rounded-[10px]", meta.tint)}><meta.icon className="h-4 w-4"/></span><span className="truncate text-[13px] font-semibold text-forest-900">{PLAIN[k].name}</span></span>
        <Badge tone={tone} dot>{late ? "Delayed" : st.word}</Badge>
      </span>
      <span className="mt-2 flex items-end justify-between gap-3">
        <span className="tabular text-[26px] font-bold leading-none tracking-tight text-forest-900">{value === null ? "—" : fmtNum(value, meta.decimals)}<span className="ml-1 text-sm font-semibold text-stone-500">{meta.unit}</span></span>
        <span className="pb-0.5 text-right text-[11px] text-stone-500">{plainRange(p, k)}</span>
      </span>
      {k !== "flow" && (<span className="relative mt-3 block h-1.5 rounded-full bg-forest-900/[0.06]">
          {r && <span className="absolute inset-y-0 rounded-full bg-emerald-200" style={{ left: `${pos(r[0])}%`, width: `${Math.max(2, pos(r[1]) - pos(r[0]))}%` }}/>}
          {value !== null && <span className={cn("absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-white transition-all", toneDot(tone))} style={{ left: `${pos(value)}%` }}/>}
        </span>)}
    </button>);
}
function SensorSheet({ k, chamberId }: {
    k: SensorKey;
    chamberId: string;
}) {
    const { db } = useStore();
    const tel = useTelemetry();
    const now = useNow(1000);
    const p = approvedProfile(db);
    const snap = tel.snapshotFor(chamberId);
    const val = snap.reading[k];
    const meta = SENSOR_META[k];
    const st = plainStatus(p, k, val);
    const comp = db.components.find((c) => c.chamberId === chamberId && (c.sensorKey === k || (k === "humidity" && c.sensorKey === "airTemp")));
    const series = chamberId === LIVE_CHAMBER && k !== "flow" ? tel.hourly.map((pt) => pt[k as Exclude<SensorKey, "flow">] as Point[Exclude<SensorKey, "flow">]) : [];
    const nums = series.filter((x): x is number => x !== null);
    const rows: [
        ReactNode,
        ReactNode
    ][] = [["Status", <Badge tone={levelTone(st.level)} dot>{st.word}</Badge>], ["Sensor", meta.device], ["Good range", `${plainRange(p, k)}${p ? ` · recipe v${p.version}` : ""}`], ["Last reading", snap.lastAt ? timeAgo(iso(snap.lastAt), now) : "never"]];
    if (comp?.calibrationDue)
        rows.push(["Next check due", fmtDate(comp.calibrationDue)]);
    return (<div className="space-y-3">
      <div className="flex items-end gap-2"><span className="text-[40px] font-extrabold leading-none tracking-tight text-forest-900">{val === null ? "—" : fmtNum(val, meta.decimals)}</span><span className="pb-1 text-base font-semibold text-stone-500">{meta.unit}</span></div>
      <p className="text-xs leading-relaxed text-stone-500">{PLAIN[k].why}</p>
      {st.todo && st.level !== "good" && <Callout tone={st.level === "act" ? "red" : "amber"} title="What to do">{st.todo}</Callout>}
      {series.length > 1 ? (<div className="rounded-2xl border border-line bg-white p-3">
          <div className="flex justify-between text-[11px] text-stone-500"><span>Last 24 hours</span><span>{nums.length ? `${Math.min(...nums)}–${Math.max(...nums)} ${meta.unit}` : "—"}</span></div>
          <SparkSvg values={series}/>
        </div>) : <p className="rounded-2xl bg-canvas p-3 text-[11px] text-stone-500">{k === "flow" ? "Water flow only shows while a tray is being watered." : "No recorded history is available for this chamber."}</p>}
      <MRows rows={rows}/>
      <p className="text-[11px] leading-relaxed text-stone-500">The machine watches warmth and moisture but can't heat or cool the air. If a reading leaves the good range, you'll get an alert.</p>
    </div>);
}
function SparkSvg({ values }: {
    values: (number | null)[];
}) {
    const nums = values.filter((x): x is number => x !== null);
    if (nums.length < 2)
        return <p className="py-6 text-center text-xs text-stone-500">—</p>;
    const min = Math.min(...nums), max = Math.max(...nums), span = max - min || 1, h = 64;
    const pts = values.map((x, i) => (x === null ? null : `${(i / (values.length - 1)) * 100},${h - 4 - ((x - min) / span) * (h - 8)}`)).filter(Boolean).join(" ");
    return (<svg viewBox={`0 0 100 ${h}`} preserveAspectRatio="none" className="mt-2 h-16 w-full" aria-hidden="true">
      <polyline points={`0,${h} ${pts} 100,${h}`} fill="rgba(16,185,129,0.08)" stroke="none"/>
      <polyline points={pts} fill="none" stroke="#059669" strokeWidth={1.8} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke"/>
    </svg>);
}
const SEVERITY_WORD: Record<Alert["severity"], string> = { critical: "Act now", warning: "Take a look", info: "Good to know" };
const ALERT_STATE_WORD: Record<Alert["state"], string> = { active: "New", acknowledged: "Someone's on it", resolved: "Fixed" };
function AlertCardM({ a }: {
    a: Alert;
}) {
    const m = useMobile();
    const crit = a.severity === "critical";
    return (<button onClick={() => m.sheet(a.title, (close) => <AlertSheet id={a.id} close={close}/>)} className={cn("flex w-full items-start gap-3 rounded-[20px] border p-3.5 text-left active:scale-[0.99]", crit ? "border-red-200 bg-red-50" : "border-amber-200 bg-amber-50/70")}>
      <span className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white", crit ? "text-red-600" : "text-amber-600")}>{crit ? <AlertOctagon className="h-[18px] w-[18px]"/> : <AlertTriangle className="h-[18px] w-[18px]"/>}</span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-1.5"><Badge tone={crit ? "red" : a.severity === "warning" ? "amber" : "blue"}>{SEVERITY_WORD[a.severity]}</Badge><Badge tone={a.state === "active" ? "red" : "amber"} dot>{ALERT_STATE_WORD[a.state]}</Badge></span>
        <span className="mt-1 block text-sm font-semibold leading-snug text-forest-900">{a.title}</span>
        <span className="block text-xs leading-relaxed text-stone-600">{a.recommendation}</span>
      </span>
      <ChevronRight className="mt-2 h-4 w-4 shrink-0 text-stone-500"/>
    </button>);
}
function AlertSheet({ id, close }: {
    id: string;
    close: () => void;
}) {
    const m = useMobile();
    const { db, me, actions } = useStore();
    const [mode, setMode] = useState<"view" | "resolve">("view");
    const [note, setNote] = useState("");
    const [touched, setTouched] = useState(false);
    const a = db.alerts.find((x) => x.id === id);
    if (!a)
        return null;
    const canAct = can(me?.role, "alert.acknowledge");
    const comp = ALERT_COMPONENT[a.key];
    const err = v.minLen(note, 10, "Description");
    const ack = async () => { const r = await actions.ackAlert(a.id, "Acknowledged from the mobile app"); m.toast(r.ok ? "Got it — mark it fixed once it's solved" : r.error); };
    const resolve = async () => {
        setTouched(true);
        if (err)
            return;
        const r = await actions.resolveAlert(a.id, note);
        close();
        m.toast(r.ok ? "Marked as fixed" : r.error);
    };
    const rows: [
        ReactNode,
        ReactNode
    ][] = [["Where", a.source], ["Reading", a.reading], ["Limit", a.threshold], ["Started", fmtDateTime(a.firstAt)], ["Last seen", timeAgo(a.lastAt)]];
    if (a.ackBy)
        rows.push(["Being handled by", `${a.ackBy}${a.ackAt ? ` · ${fmtDateTime(a.ackAt)}` : ""}`]);
    if (a.resolution)
        rows.push(["How it was fixed", a.resolution]);
    const goMaintenance = () => {
        close();
        if (comp)
            m.push({ id: "s-maintenance", comp });
    };
    const primary = a.state === "active" ? <Button variant="outline" icon={ClipboardCheck} onClick={ack}>I'm on it</Button> : <Button variant="outline" icon={CheckCircle2} onClick={() => setMode("resolve")}>Mark as fixed</Button>;
    const secondary = comp ? <Button icon={Wrench} onClick={goMaintenance}>Ask for repair</Button> : a.state === "active" ? <Button variant="soft" icon={CheckCircle2} onClick={() => setMode("resolve")}>Mark as fixed</Button> : null;
    return (<div className="space-y-3">
      <div className="flex flex-wrap items-center gap-1.5"><Badge tone={a.severity === "critical" ? "red" : a.severity === "warning" ? "amber" : "blue"}>{SEVERITY_WORD[a.severity]}</Badge><Badge tone={a.state === "active" ? "red" : a.state === "acknowledged" ? "amber" : "green"} dot>{ALERT_STATE_WORD[a.state]}</Badge><span className="font-mono text-[11px] text-stone-500">{a.id}</span></div>
      <MRows rows={rows}/>
      <div className="rounded-2xl bg-canvas p-3.5 text-[13px] leading-relaxed text-stone-700"><p className="mb-0.5 text-xs font-bold text-forest-900">What to do</p>{a.recommendation}</div>
      {a.state !== "resolved" && canAct && (mode === "view" ? (<>
          <p className="text-[11px] leading-relaxed text-stone-500">“I'm on it” tells others you're handling this. It doesn't mark the problem as fixed.</p>
          <div className={cn("grid gap-2", secondary ? "grid-cols-2" : "grid-cols-1")}>{primary}{secondary}</div>
          {a.state === "active" && comp && <button onClick={() => setMode("resolve")} className="w-full text-center text-xs font-semibold text-emerald-700">Already fixed? Say what you did</button>}
        </>) : (<>
          <MField label="What did you do?" error={touched ? err : ""} hint="Describe what you did. The alert stays in history with your name and time."><textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="e.g. Cleaned the inlet screen; valve opened in 0.6 s on retest." className={mTextarea(touched ? err : "")}/></MField>
          <div className="grid grid-cols-2 gap-2"><Button variant="ghost" onClick={() => setMode("view")}>Back</Button><Button onClick={resolve}>Mark as fixed</Button></div>
        </>))}
      {!canAct && <p className="text-center text-[11px] text-stone-500">View only for your role.</p>}
    </div>);
}
function ComponentSheet({ id, close }: {
    id: string;
    close: () => void;
}) {
    const m = useMobile();
    const { db, me } = useStore();
    const c = db.components.find((x) => x.id === id);
    if (!c)
        return null;
    const s = COMP_STATUS[c.status];
    const Icon = COMP_ICON[c.kind];
    const tickets = db.maintenance.filter((x) => x.componentId === c.id).slice(0, 3);
    const rows: [
        ReactNode,
        ReactNode
    ][] = [["Part ID", <span className="font-mono">{c.id}</span>], ["Type", c.kind], ["Last check", fmtDateTime(c.lastCheckAt)]];
    if (c.calibrationDue)
        rows.push(["Next check due", fmtDate(c.calibrationDue)]);
    if (c.sensorKey)
        rows.push(["Measures", SENSOR_META[c.sensorKey].label]);
    return (<div className="space-y-3">
      <div className="flex items-center gap-3">
        <span className={cn("grid h-12 w-12 shrink-0 place-items-center rounded-2xl", M_TONE[s.tone])}><Icon className="h-6 w-6"/></span>
        <div className="min-w-0 flex-1"><p className="text-sm font-bold text-forest-900">{c.name}</p><p className="text-xs text-stone-500">{c.detail}</p></div>
        <Badge tone={s.tone} dot>{s.label}</Badge>
      </div>
      {c.note && <Callout tone={c.status === "fault" ? "red" : "amber"}>{c.note}</Callout>}
      <MRows rows={rows}/>
      {tickets.length > 0 && (<div>
          <p className="mb-1.5 text-xs font-bold text-stone-700">Repairs</p>
          <div className="space-y-1.5">{tickets.map((t) => <div key={t.id} className="flex items-center justify-between gap-2 rounded-xl bg-canvas px-3 py-2 text-xs"><span className="min-w-0 truncate text-stone-600"><b className="font-mono text-forest-900">{t.id}</b> · {t.issue}</span><Badge tone={t.status === "closed" ? "green" : "amber"}>{t.status === "open" ? "Waiting" : t.status === "closed" ? "Done" : "Being fixed"}</Badge></div>)}</div>
        </div>)}
      {can(me?.role, "maintenance.record") ? <Button block icon={Wrench} onClick={() => { close(); m.push({ id: "s-maintenance", comp: c.id }); }}>Ask for a repair</Button> : <p className="text-center text-[11px] text-stone-500">View only for your role.</p>}
    </div>);
}
/* ---------------- Repairs ---------------- */
const PRIORITY_WORD = { low: "can wait", medium: "soon", high: "urgent" } as const;
function MaintenanceScreen({ comp }: {
    comp?: string;
}) {
    const m = useMobile();
    const { db, me, actions } = useStore();
    const ch = chamberFor(db, me?.id);
    const comps = db.components.filter((c) => c.chamberId === ch?.id);
    const initial = comps.find((c) => c.id === comp);
    const [componentId, setComponentId] = useState(initial?.id ?? "");
    const [kind, setKind] = useState<"request" | "record">("request");
    const [priority, setPriority] = useState<"low" | "medium" | "high">(initial?.status === "fault" ? "high" : "medium");
    const [issue, setIssue] = useState("");
    const [photo, setPhoto] = useState(false);
    const [touched, setTouched] = useState(false);
    const [busy, setBusy] = useState(false);
    const selected = comps.find((c) => c.id === componentId);
    const errs = { componentId: componentId ? "" : "Choose the part that needs a look.", issue: v.minLen(issue, 10, "Description") };
    const attach = () => m.sheet("Attach photo", (close) => <PhotoOptions onPick={() => { setPhoto(true); close(); m.toast("Upload service not configured"); }} onCancel={close}/>);
    const submit = async () => {
        setTouched(true);
        const list = Object.values(errs).filter(Boolean);
        if (list.length)
            return void checkInput(m, list);
        const isReq = kind === "request";
        if (!(await m.ask({ title: isReq ? "Send repair request?" : "Save what you fixed?", body: `${selected?.name} · ${PRIORITY_WORD[priority]}${photo ? " · photo attached" : ""}. ${isReq ? "The part shows “Being fixed” until the repair is done." : "This adds your fix to the repair history."}`, confirmLabel: isReq ? "Send request" : "Save", icon: Wrench })))
            return;
        setBusy(true);
        await wait(700);
        setBusy(false);
        const r = await actions.addMaintenance({ componentId, kind, issue, priority, photo });
        if (!r.ok)
            return void m.ask({ title: "Not sent", body: r.error, tone: "error", confirmLabel: "OK", cancelLabel: null });
        await m.ask({ title: isReq ? "Repair request sent" : "Fix saved", body: `${r.id ?? ""} · ${selected?.name ?? ""}. ${isReq ? "Follow it under Machine → Repairs." : "Saved to the repair history."}`, tone: "success", confirmLabel: "Continue", cancelLabel: null });
        m.reset({ id: "s-machine" });
    };
    return (<div>
      <MTop back title="Repairs" sub={ch ? `${ch.name} · ${ch.id}` : undefined}/>
      <div className="px-4 pt-3"><MSegment value={kind} onChange={setKind} items={[{ id: "request", label: "Ask for a repair" }, { id: "record", label: "I fixed something" }]}/></div>
      <MSection>
        <div className="space-y-4">
          <MField label="Which part?" error={touched ? errs.componentId : ""}>
            <select value={componentId} onChange={(e) => {
            setComponentId(e.target.value);
            const c = comps.find((x) => x.id === e.target.value);
            if (c?.status === "fault")
                setPriority("high");
        }} className={mInput(touched ? errs.componentId : "")}>
              <option value="">Choose a part…</option>
              {comps.map((c) => <option key={c.id} value={c.id}>{c.name}{c.status !== "ok" ? ` · ${COMP_STATUS[c.status].label}` : ""}</option>)}
            </select>
          </MField>
          {selected?.note && <Callout tone={selected.status === "fault" ? "red" : "amber"} title={`${selected.name} · ${COMP_STATUS[selected.status].label}`}>{selected.note}</Callout>}
          <div>
            <p className="mb-1.5 text-[13px] font-semibold text-stone-700">How urgent?</p>
            <MSegment value={priority} onChange={setPriority} items={[{ id: "low", label: "Can wait" }, { id: "medium", label: "Soon" }, { id: "high", label: "Urgent" }]}/>
          </div>
          <MField label={kind === "request" ? "What's wrong?" : "What did you fix?"} error={touched ? errs.issue : ""} hint={`${issue.length}/300 · at least 10 characters`}>
            <textarea value={issue} onChange={(e) => setIssue(e.target.value)} maxLength={300} placeholder={kind === "request" ? "e.g. Valve 2 opens slowly — maybe something is stuck in the filter." : "e.g. Cleaned the filter and checked the valve again."} className={mTextarea(touched ? errs.issue : "")}/>
          </MField>
          {photo ? <AttachedPhoto src={CHAMBER_IMG} onRemove={() => setPhoto(false)}/> : (<button onClick={attach} className="flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-stone-300 bg-white py-4 text-sm font-semibold text-stone-600"><Camera className="h-4 w-4"/>Attach photo (optional)</button>)}
        </div>
      </MSection>
      <MActions><Button block size="lg" icon={Wrench} loading={busy} onClick={submit}>{kind === "request" ? "Send request" : "Save"}</Button></MActions>
    </div>);
}
/* ---------------- Notifications ---------------- */
const NOTICE_META: Record<Notice["kind"], {
    icon: LucideIcon;
    tone: "green" | "amber" | "red" | "blue" | "gray" | "violet";
}> = {
    alert: { icon: AlertTriangle, tone: "amber" }, batch: { icon: Sprout, tone: "green" }, evaluation: { icon: ClipboardCheck, tone: "blue" },
    account: { icon: UserRound, tone: "violet" }, system: { icon: Info, tone: "gray" }, report: { icon: Flag, tone: "red" },
};
function noticeTarget(n: Notice, role: StaffRole, db: DB, me: User): {
    kind: "push" | "reset";
    screen: Screen;
} | "web" | null {
    const batch = `${n.title} ${n.body}`.match(/B-\d{3}/)?.[0];
    switch (n.page) {
        case "alerts":
        case "devices": return { kind: "reset", screen: { id: "s-machine" } };
        case "batches":
            return batch && db.batches.some((b) => b.id === batch && (role !== "operator" || b.operatorId === me.id)) ? { kind: "push", screen: { id: "s-batch", batch } } : { kind: "reset", screen: { id: "s-sprout" } };
        case "evaluations": {
            if (role === "operator")
                return { kind: "reset", screen: { id: "s-sprout", tab: "evaluation" } };
            const e = batch ? db.evaluations.find((x) => x.batchId === batch && x.status !== "completed") ?? db.evaluations.find((x) => x.batchId === batch) : undefined;
            return e ? { kind: "push", screen: { id: "s-evaluate", evalId: e.id } } : { kind: "reset", screen: { id: "s-home" } };
        }
        case "overview": return { kind: "reset", screen: { id: "s-home" } };
        case "profile": return { kind: "reset", screen: { id: "s-account" } };
        case "listing":
        case "reports":
        case "help": return "web";
        default: return null;
    }
}
function NotificationsScreen() {
    const m = useMobile();
    const { db, me, actions } = useStore();
    const [tab, setTab] = useState<"all" | "unread">("all");
    if (!me || me.role === "admin")
        return null;
    const all = noticesFor(db, me);
    const unread = all.filter((n) => !isRead(n, me.id));
    const list = tab === "all" ? all : unread;
    const open = (n: Notice) => {
        actions.markNotice(n.id);
        const t = noticeTarget(n, me.role as StaffRole, db, me);
        if (t === "web")
            m.toast("Open the website for this one");
        else if (t?.kind === "push")
            m.push(t.screen);
        else if (t?.kind === "reset")
            m.reset(t.screen);
    };
    const markAll = () => {
        if (!unread.length)
            return;
        actions.markAllNotices();
        m.toast("All notifications marked as read");
    };
    return (<div>
      <MTop back title="Notifications" sub={`${unread.length} unread`} right={<button onClick={markAll} disabled={!unread.length} className="text-xs font-semibold text-emerald-700 disabled:text-stone-300">Mark all read</button>}/>
      <div className="px-4 pt-3"><MSegment value={tab} onChange={setTab} items={[{ id: "all", label: "All", count: all.length }, { id: "unread", label: "Unread", count: unread.length }]}/></div>
      <MSection>
        {list.length ? (<ul className="space-y-2">
            {list.map((n) => {
                const meta = NOTICE_META[n.kind];
                const read = isRead(n, me.id);
                return (<li key={n.id}>
                  <button onClick={() => open(n)} className={cn("flex w-full gap-3 rounded-2xl border p-3 text-left transition active:scale-[0.99]", read ? "border-line bg-white" : "border-emerald-200 bg-emerald-50/60")}>
                    <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-xl", M_TONE[meta.tone])}><meta.icon className="h-[18px] w-[18px]"/></span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-start justify-between gap-2"><span className={cn("text-[13px] leading-snug text-forest-900", read ? "font-medium" : "font-bold")}>{n.title}</span>{!read && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-emerald-500" aria-label="Unread"/>}</span>
                      <span className="mt-0.5 line-clamp-2 block text-xs text-stone-500">{n.body}</span>
                      <span className="mt-1 block text-[11px] text-stone-500">{timeAgo(n.at)}</span>
                    </span>
                  </button>
                </li>);
            })}
          </ul>) : <EmptyState icon={BellOff} title={tab === "unread" ? "You're all caught up" : "No notifications yet"} description="Alerts, tray updates and quality-check news appear here."/>}
        <p className="mt-4 text-center text-[11px] text-stone-500">Opening a notification doesn't count as handling an alert.</p>
      </MSection>
    </div>);
}
/* ---------------- Account ---------------- */
function AccountScreen() {
    const m = useMobile();
    const { db, me, actions } = useStore();
    const unread = useUnread();
    if (!me || me.role === "admin")
        return null;
    const operator = me.role === "operator";
    const rating = operatorRating(db, me.id);
    const given = db.evaluations.filter((e) => e.evaluatorId === me.id && e.status === "completed");
    const givenAvg = given.length ? Math.round((given.reduce((a, e) => a + (e.rating ?? 0), 0) / given.length) * 10) / 10 : null;
    const pref = async (k: "inApp" | "harvest" | "email", val: boolean) => { await actions.updateMe({ prefs: { ...me.prefs, [k]: val } }); m.toast("Preference saved"); };
    const logout = async () => {
        if (!(await m.ask({ title: "Sign out of SproutSync?", body: "You'll need to sign in again to see your work on this phone.", tone: "danger", confirmLabel: "Sign out", icon: LogOut })))
            return;
        await actions.signOut("user");
        actions.clearSignOut();
        m.reset({ id: "ended", reason: "user" });
    };
    const ratingText = (avg: number | null) => (avg === null ? "Not yet rated" : avg >= 4.5 ? "Excellent" : avg >= 3.5 ? "Very good" : avg >= 2.5 ? "Good" : "Needs improvement");
    return (<div>
      <MTop title="Account" right={<MBell count={unread}/>}/>
      <MSection>
        <div className="overflow-hidden rounded-3xl border border-line bg-white">
          <div className="flex items-center gap-3 bg-gradient-to-br from-forest-800 to-forest-900 p-4 text-white">
            <span className="relative grid h-14 w-14 shrink-0 place-items-center rounded-full bg-sprout-300 text-lg font-extrabold text-forest-900">{initials(me.name)}<span className="absolute bottom-0 right-0 h-3.5 w-3.5 rounded-full bg-emerald-300 ring-2 ring-forest-900" aria-label="Active"/></span>
            <div className="min-w-0 flex-1"><p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-200">{ROLE_INFO[me.role].short} · {ROLE_LABEL[me.role]}</p><p className="truncate text-lg font-bold">{me.name}</p><p className="truncate text-xs text-emerald-50/80">{me.organization || me.org}</p></div>
            <button onClick={() => m.push({ id: "s-edit-profile" })} aria-label="Edit profile" className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/10"><Pencil className="h-4 w-4"/></button>
          </div>
          <div className="grid grid-cols-3 divide-x divide-line text-center">
            {([["ID", me.serialId], ["City", me.city || "—"], ["Since", fmtShort(me.joinedAt)]] as const).map(([k, val]) => <div key={k} className="min-w-0 px-2 py-3"><p className="text-[10px] font-semibold uppercase tracking-wide text-stone-500">{k}</p><p className="mt-0.5 truncate text-[12px] font-semibold text-forest-900">{val}</p></div>)}
          </div>
        </div>
      </MSection>

      <MSection title="Contact information">
        <MRows rows={[["Email", <span className="inline-flex items-center gap-1 break-all">{me.email}{me.emailVerified && <BadgeCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-label="Verified"/>}</span>], ["Mobile", me.phone || "—"]]}/>
      </MSection>

      <MSection>
        <button onClick={() => m.push({ id: "s-ratings" })} className="flex w-full items-center gap-4 rounded-2xl border border-line bg-white p-4 text-left active:bg-canvas">
          <Ring pct={((operator ? rating.avg : givenAvg) ?? 0) / 5} center={<><span className="block text-[15px]">{(operator ? rating.avg : givenAvg)?.toFixed(1) ?? "—"}</span><span className="block text-[9px] font-semibold text-stone-500">/ 5</span></>}/>
          <span className="min-w-0 flex-1">
            <span className="block text-[11px] font-semibold uppercase tracking-wide text-stone-500">{operator ? "Your quality rating" : "Ratings you've given"}</span>
            <span className="block text-sm font-bold text-forest-900">{operator ? ratingText(rating.avg) : `${given.length} batch${given.length === 1 ? "" : "es"} rated`}</span>
            <span className="block text-xs text-stone-500">{operator ? `${rating.count} rated batch${rating.count === 1 ? "" : "es"} · approved evaluators` : "Average rating you've given"}</span>
          </span>
          <ChevronRight className="h-4 w-4 shrink-0 text-stone-300"/>
        </button>
      </MSection>

      {!operator && me.credential && <MSection title="Credential"><MRows rows={[["Accreditation / ID", <span className="font-mono">{me.credential}</span>], ["Status", "Approved by the administrator"]]}/></MSection>}

      <MSection title="Notifications">
        <div className="space-y-4 rounded-2xl border border-line bg-white p-4">
          <Switch checked={me.prefs.inApp} onChange={(x) => pref("inApp", x)} label="Alerts in the app" description="Alerts, tray and quality-check updates"/>
          {operator && <Switch checked={me.prefs.harvest} onChange={(x) => pref("harvest", x)} label="Harvest reminders" description="When a tray is ready to harvest"/>}
          <Switch checked={me.prefs.email} onChange={(x) => pref("email", x)} label="Email summaries" description="Email service not configured"/>
        </div>
      </MSection>

      <MSection title="Account settings">
        <div className="space-y-2">
          <MItem icon={UserRound} title="Edit profile" sub="Contact details and organization" onClick={() => m.push({ id: "s-edit-profile" })} chevron/>
          <MItem icon={KeyRound} tone="blue" title="Change password" sub="Keep your account safe" onClick={() => m.push({ id: "s-reset-password" })} chevron/>
          <MItem icon={Bell} tone="amber" title="Notifications" sub={unread ? `${unread} unread` : "All caught up"} onClick={() => m.push({ id: "s-notifications" })} chevron/>
          <MItem icon={HelpCircle} tone="gray" title="Help" sub="Plain answers about SproutSync" onClick={() => m.sheet("Help", () => <MAccordion items={FAQ}/>)} chevron/>
        </div>
      </MSection>

      <MSection title="Session">
        <MRows rows={[["Signed in", db.session ? `${fmtTime(db.session.startedAt)} · ${db.session.method === "google" ? "Google" : "Password"}` : "—"], ["Auto sign-out", `After ${db.settings.sessionTimeoutMin} min of no activity`]]}/>
      </MSection>

      <MSection>
        <button onClick={logout} className="flex w-full items-center justify-between rounded-2xl border border-red-200 bg-white px-4 py-3.5 text-sm font-bold text-red-600 active:bg-red-50">Sign out<LogOut className="h-4 w-4"/></button>
        <p className="mt-3 text-center text-[11px] text-stone-500">SproutSync · readings come from your connected controller</p>
      </MSection>
    </div>);
}
function EditProfileScreen() {
    const m = useMobile();
    const { db, me, actions } = useStore();
    const [phone, setPhone] = useState(me?.phone ?? "");
    const [org, setOrg] = useState(me?.organization ?? "");
    const [touched, setTouched] = useState(false);
    const [busy, setBusy] = useState(false);
    if (!me)
        return null;
    const pending = db.nameRequests.find((r) => r.userId === me.id && r.status === "pending");
    const errs = { phone: v.phone(phone, true), org: org.length > 80 ? "Keep the organization under 80 characters." : "" };
    const dirty = phone !== me.phone || org !== (me.organization ?? "");
    const save = async () => {
        setTouched(true);
        const list = Object.values(errs).filter(Boolean);
        if (list.length)
            return void checkInput(m, list);
        if (!dirty)
            return m.toast("No changes to save");
        if (!(await m.ask({ title: "Save profile changes?", body: "Your updated details are used for SproutSync notifications and your profile.", confirmLabel: "Save changes", icon: UserRound })))
            return;
        setBusy(true);
        await wait(600);
        setBusy(false);
        await actions.updateMe({ phone: phone.trim(), organization: org.trim() });
        await m.ask({ title: "Profile saved", body: "Your changes are saved.", tone: "success", confirmLabel: "Continue", cancelLabel: null });
        m.back();
    };
    const lockInput = (value: string) => <div className="relative"><input value={value} disabled className={cn(mInput(), "pr-10")}/><Lock className="absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-500"/></div>;
    return (<div>
      <MTop back title="Edit profile"/>
      <MSection>
        <div className="flex items-center gap-3">
          <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-emerald-100 text-lg font-extrabold text-emerald-800">{initials(me.name)}</span>
          <div className="min-w-0"><p className="truncate text-base font-bold text-forest-900">{me.name}</p><p className="truncate text-xs text-stone-500">{ROLE_LABEL[me.role]} · {me.serialId}</p></div>
        </div>
      </MSection>
      <MSection title="Protected details">
        <div className="space-y-4">
          <MField label="Legal name" hint="Locked so records stay trustworthy. Ask for a correction if it's wrong.">{lockInput(me.name)}</MField>
          {pending ? <Callout tone="amber" title="Correction pending">You requested “{pending.requested}”. Waiting for administrator review.</Callout> : <button onClick={() => m.sheet("Request name correction", (close) => <NameCorrectionSheet close={close}/>)} className="text-sm font-semibold text-emerald-700">Request a name correction</button>}
          <MField label="Email" hint="Changing your email needs a 6-digit code. Do it from Profile on the website.">{lockInput(me.email)}</MField>
        </div>
      </MSection>
      <MSection title="Contact">
        <div className="space-y-4">
          <MField label="Mobile number" optional error={touched ? errs.phone : ""} hint="For example 0917 123 4567"><input type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className={mInput(touched ? errs.phone : "")}/></MField>
          <MField label="Organization" optional error={touched ? errs.org : ""} hint={`Shown on your profile instead of “${me.org}”.`}><input value={org} maxLength={90} onChange={(e) => setOrg(e.target.value)} placeholder={me.org} className={mInput(touched ? errs.org : "")}/></MField>
        </div>
      </MSection>
      <MActions><Button block size="lg" loading={busy} onClick={save}>Save changes</Button></MActions>
    </div>);
}
function NameCorrectionSheet({ close }: {
    close: () => void;
}) {
    const m = useMobile();
    const { me, actions } = useStore();
    const [name, setName] = useState("");
    const [reason, setReason] = useState("");
    const [touched, setTouched] = useState(false);
    const e = { name: v.minLen(name, 3, "Requested name") || (name.trim() === me?.name ? "Enter a name different from the current one." : ""), reason: v.minLen(reason, 10, "Reason") };
    const submit = async () => {
        setTouched(true);
        if (e.name || e.reason)
            return;
        const r = await actions.requestNameChange(name, reason);
        close();
        if (r.ok)
            await m.ask({ title: "Correction requested", body: r.message, tone: "success", confirmLabel: "Done", cancelLabel: null });
        else
            m.ask({ title: "Request not sent", body: r.error, tone: "error", confirmLabel: "OK", cancelLabel: null });
    };
    return (<div className="space-y-4">
      <p className="text-[13px] leading-relaxed text-stone-600">Your legal name is verified. The administrator reviews corrections against your documents.</p>
      <MField label="Requested name" error={touched ? e.name : ""}><input value={name} onChange={(x) => setName(x.target.value)} placeholder={me?.name} className={mInput(touched ? e.name : "")}/></MField>
      <MField label="Reason" error={touched ? e.reason : ""}><textarea value={reason} onChange={(x) => setReason(x.target.value)} maxLength={200} placeholder="e.g. Match my DTI business certificate" className={cn(mTextarea(touched ? e.reason : ""), "min-h-[80px]")}/></MField>
      <Button block size="lg" onClick={submit}>Send request</Button>
    </div>);
}
function ResetPasswordScreen() {
    const m = useMobile();
    const { actions } = useStore();
    const [f, setF] = useState({ current: "", next: "", confirm: "" });
    const [touched, setTouched] = useState(false);
    const [busy, setBusy] = useState(false);
    const strength = passwordStrength(f.next);
    const errs = { current: f.current ? "" : "Enter your current password.", next: v.password(f.next) || (f.next && f.next === f.current ? "Choose a password different from the current one." : ""), confirm: f.confirm === f.next ? "" : "Passwords don't match." };
    const submit = async () => {
        setTouched(true);
        const list = Object.values(errs).filter(Boolean);
        if (list.length)
            return void checkInput(m, list);
        if (!(await m.ask({ title: "Update password?", body: "You'll use the new password the next time you sign in on any device.", confirmLabel: "Update password", icon: KeyRound })))
            return;
        setBusy(true);
        await wait(700);
        setBusy(false);
        const r = await actions.changePassword(f.current, f.next);
        if (!r.ok)
            return void m.ask({ title: "Unable to update password", body: r.error, tone: "error", confirmLabel: "Try again", cancelLabel: null });
        await m.ask({ title: "Password changed", body: "Use your new password next time you sign in.", tone: "success", confirmLabel: "Continue", cancelLabel: null });
        m.back();
    };
    return (<div>
      <MTop back title="Change password"/>
      <MSection>
        <div className="space-y-4">
          <MField label="Current password" error={touched ? errs.current : ""}><MPassword value={f.current} onChange={(x) => setF({ ...f, current: x })} error={touched ? errs.current : ""} autoComplete="current-password"/></MField>
          <MField label="New password" error={touched ? errs.next : ""} hint="8+ characters with uppercase, lowercase and a number">
            <MPassword value={f.next} onChange={(x) => setF({ ...f, next: x })} error={touched ? errs.next : ""} autoComplete="new-password"/>
          </MField>
          {f.next && (<div aria-live="polite">
              <div className="flex gap-1">{[0, 1, 2, 3].map((i) => <span key={i} className={cn("h-1.5 flex-1 rounded-full", i < strength.score ? (strength.score >= 3 ? "bg-emerald-500" : strength.score === 2 ? "bg-amber-400" : "bg-red-400") : "bg-stone-200")}/>)}</div>
              <p className="mt-1 text-[11px] text-stone-500">Strength: <b className="text-stone-700">{strength.label}</b></p>
            </div>)}
          <MField label="Confirm new password" error={touched ? errs.confirm : ""}><MPassword value={f.confirm} onChange={(x) => setF({ ...f, confirm: x })} error={touched ? errs.confirm : ""} autoComplete="new-password"/></MField>
        </div>
      </MSection>
      <MSection><Callout tone="gray" icon={Lock}>Forgot your current password? Sign out and use “Forgot password?” to reset it with an email code.</Callout></MSection>
      <MActions><Button block size="lg" loading={busy} onClick={submit}>Update password</Button></MActions>
    </div>);
}
/* ---------------- Ratings ---------------- */
function RatingsScreen() {
    const m = useMobile();
    const { db, me } = useStore();
    if (!me)
        return null;
    const operator = me.role === "operator";
    const evals = db.evaluations.filter((e) => e.status === "completed" && (operator ? e.operatorId === me.id : e.evaluatorId === me.id)).sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? ""));
    const avg = operator ? operatorRating(db, me.id).avg : evals.length ? Math.round((evals.reduce((a, e) => a + (e.rating ?? 0), 0) / evals.length) * 10) / 10 : null;
    return (<div>
      <MTop back title={operator ? "Your quality ratings" : "Ratings you've given"} sub={operator ? "From approved evaluators" : "Your published ratings"}/>
      <MSection><RatingBreakdown evals={evals} avg={avg}/></MSection>
      <MSection title={operator ? "Rating history" : "Published"}>
        {evals.length ? (<div className="space-y-2">
            {evals.map((e) => (<button key={e.id} onClick={() => m.push(operator ? { id: "s-batch", batch: e.batchId } : { id: "s-evaluate", evalId: e.id })} className="w-full rounded-2xl border border-line bg-white p-3.5 text-left active:bg-canvas">
                <div className="flex items-center justify-between gap-2"><span className="font-mono text-sm font-bold text-forest-900">Batch {e.batchId}</span><SproutRating value={e.rating ?? null} size={13}/></div>
                <p className="mt-0.5 truncate text-[11px] text-stone-500">{operator ? `By ${userById(db, e.evaluatorId)?.name ?? "evaluator"}` : userById(db, e.operatorId)?.org ?? ""} · {e.completedAt ? fmtDate(e.completedAt) : ""}</p>
                {e.observations && <p className="mt-1.5 line-clamp-2 text-[13px] text-stone-600">{e.observations}</p>}
              </button>))}
          </div>) : <MCard><EmptyState compact icon={BadgeCheck} title="No ratings yet" description={operator ? "Ask for a quality check when a tray is ready." : "Your published ratings appear here."}/></MCard>}
      </MSection>
      {operator && <MSection><Callout tone="blue">Your public rating is the average of your quality checks. Growers can't change ratings, and buyers see them on your store page.</Callout></MSection>}
    </div>);
}
/* ---------------- Evaluate batch ---------------- */
const RATING_LABEL = ["", "Poor", "Fair", "Good", "Very good", "Excellent"];
function EvaluateScreen({ evalId }: {
    evalId: string;
}) {
    const m = useMobile();
    const { db, me, actions } = useStore();
    const tel = useTelemetry();
    const [rating, setRating] = useState(0);
    const [crit, setCrit] = useState<Record<string, number>>({});
    const [obs, setObs] = useState("");
    const [photo, setPhoto] = useState(false);
    const [inspected, setInspected] = useState(false);
    const [touched, setTouched] = useState(false);
    const [busy, setBusy] = useState(false);
    const e = db.evaluations.find((x) => x.id === evalId);
    if (!e || !me)
        return <NotFound />;
    const b = db.batches.find((x) => x.id === e.batchId);
    const op = userById(db, e.operatorId);
    const prog = b ? batchProgress(b, profileById(db, b.profileId)) : null;
    const mine = e.evaluatorId === me.id;
    const takenByOther = !!e.evaluatorId && !mine;
    const liveMass = b && b.chamberId === LIVE_CHAMBER && ACTIVE_STAGES.includes(b.stage) ? (tel.mass[b.tray - 1] ?? null) : null;
    const errs = [
        rating ? "" : "Choose an overall rating from 1 to 5.",
        RATING_CRITERIA.every((c) => crit[c]) ? "" : "Score all four qualities.",
        v.minLen(obs, 20, "Notes"),
        inspected ? "" : "Confirm you looked at a real sample.",
    ].filter(Boolean);
    const claim = async () => {
        if (!(await m.ask({ title: "Start this quality check?", body: "It becomes yours, and the grower sees that you're checking.", confirmLabel: "Start the check", icon: ClipboardCheck })))
            return;
        const r = await actions.claimEvaluation(e.id);
        m.toast(r.ok ? "Check started" : r.error);
    };
    const submit = async () => {
        setTouched(true);
        if (errs.length)
            return void checkInput(m, errs);
        const ok = await m.ask({
            title: "Publish this rating?",
            body: <div className="text-left"><MRows className="mt-2" rows={[["Overall", `${rating} / 5 · ${RATING_LABEL[rating]}`], ["Batch", e.batchId], ["Grower", op?.org ?? "—"], ["Evaluator", me.name]]}/><p className="mt-2 text-xs">Ratings can't be changed after publishing. The grower's public rating updates straight away.</p></div>,
            confirmLabel: "Publish rating", icon: ClipboardCheck,
        });
        if (!ok)
            return;
        setBusy(true);
        await wait(800);
        setBusy(false);
        const r = await actions.submitEvaluation(e.id, { rating, criteria: crit, observations: obs, photo });
        if (!r.ok)
            return void m.ask({ title: "Not sent", body: r.error, tone: "error", confirmLabel: "OK", cancelLabel: null });
        await m.ask({ title: "Rating published", body: `${e.batchId} is rated ${rating} / 5. The grower has been told and their public rating is updated.`, tone: "success", confirmLabel: "Continue", cancelLabel: null });
        m.reset({ id: "s-home" });
    };
    return (<div>
      <MTop back title={e.status === "completed" ? `Quality check ${e.id}` : `Check ${e.batchId}`} sub={`${op?.org ?? ""}${b ? ` · Tray ${b.tray}` : ""}`}/>
      <MSection>
        <div className="overflow-hidden rounded-2xl border border-line bg-white">
          {b && <img src={PHOTOS[b.photo]} alt={`Batch ${b.id}`} className="h-36 w-full object-cover"/>}
          <div className="p-3.5">
            <div className="flex items-center justify-between gap-2"><p className="font-mono text-sm font-bold text-forest-900">Batch {e.batchId}</p><EvalBadge e={e}/></div>
            {b && prog && <p className="mt-0.5 text-xs text-stone-500">{STAGE_META[prog.stage].label} · {ACTIVE_STAGES.includes(b.stage) && b.stage !== "harvested" ? `Day ${prog.day} of ${prog.totalDays}` : b.harvest ? `Harvested ${fmtDate(b.harvest.at)}` : fmtDate(b.startAt)} · {b.seedKg ?? "—"} kg seed · {b.seedLot}</p>}
            {liveMass !== null && <p className="mt-0.5 text-xs text-stone-500">Tray weight now (wet) {liveMass.toFixed(2)} kg</p>}
            <p className="mt-0.5 text-xs text-stone-500">Asked {timeAgo(e.requestedAt)}</p>
            {e.notes && <p className="mt-2 rounded-xl bg-canvas p-2.5 text-xs text-stone-600">Grower's notes: {e.notes}</p>}
          </div>
        </div>
      </MSection>

      {e.status === "completed" && (<MSection title="Published rating">
          <div className="rounded-2xl border border-line bg-white p-4">
            <SproutRating value={e.rating ?? null} size={18}/>
            <div className="mt-3 space-y-2">{RATING_CRITERIA.map((c) => <div key={c} className="flex items-center justify-between text-xs"><span className="text-stone-600">{c}</span><b className="text-forest-900">{e.criteria?.[c] ?? "—"} / 5</b></div>)}</div>
            {e.observations && <p className="mt-3 border-t border-line pt-3 text-[13px] leading-relaxed text-stone-700">“{e.observations}”</p>}
            <p className="mt-2 text-[11px] text-stone-500">By {userById(db, e.evaluatorId)?.name ?? "evaluator"} · {e.completedAt ? fmtDateTime(e.completedAt) : ""}{e.photoAttached ? " · photo attached" : ""}</p>
          </div>
        </MSection>)}

      {e.status !== "completed" && takenByOther && <MSection><Callout tone="gray" title="Assigned to another evaluator">{userById(db, e.evaluatorId)?.name ?? "Another evaluator"} is handling this request.</Callout></MSection>}

      {e.status === "pending" && !takenByOther && (<>
          <MSection><Callout tone="blue" title="Ready when you are">Starting makes this request yours, so nobody else takes it, and tells the grower you're checking.</Callout></MSection>
          <MActions><Button block size="lg" icon={ClipboardCheck} onClick={claim}>Start the check</Button></MActions>
        </>)}

      {e.status === "in_progress" && mine && (<>
          <MSection title="Overall rating">
            <div className="flex justify-between gap-1.5" role="radiogroup" aria-label="Overall rating">
              {[1, 2, 3, 4, 5].map((n) => (<button key={n} role="radio" aria-checked={rating === n} aria-label={`${n}, ${RATING_LABEL[n]}`} onClick={() => setRating(n)} className={cn("flex flex-1 flex-col items-center gap-1 rounded-2xl border py-2.5 transition active:scale-95", rating >= n ? "border-emerald-300 bg-emerald-50" : "border-line bg-white")}>
                  <SproutIcon size={26} active={rating >= n}/><span className="text-[10px] font-bold text-stone-500">{n}</span>
                </button>))}
            </div>
            <p className={cn("mt-2 text-center text-sm font-semibold", rating ? "text-emerald-800" : touched ? "text-red-600" : "text-stone-500")}>{rating ? `${rating} / 5 · ${RATING_LABEL[rating]}` : "Tap a sprout to rate"}</p>
          </MSection>
          <MSection title="Score each quality">
            <div className="space-y-3 rounded-2xl border border-line bg-white p-4">
              {RATING_CRITERIA.map((c) => (<div key={c}>
                  <div className="mb-1.5 flex justify-between text-xs"><span className="font-semibold text-stone-700">{c}</span><span className={cn(crit[c] ? "text-stone-500" : touched ? "text-red-600" : "text-stone-500")}>{crit[c] ? RATING_LABEL[crit[c]] : "Not scored"}</span></div>
                  <MScore label={c} value={crit[c] ?? 0} onChange={(n) => setCrit((x) => ({ ...x, [c]: n }))}/>
                </div>))}
            </div>
          </MSection>
          <MSection>
            <div className="space-y-4">
              <MField label="What did you notice?" error={touched ? v.minLen(obs, 20, "Notes") : ""} hint={`${obs.length}/500 · at least 20 characters`}>
                <textarea value={obs} onChange={(x) => setObs(x.target.value)} maxLength={500} placeholder="e.g. Crisp and white, even length, smells fresh. A little browning at the tray edge." className={mTextarea(touched ? v.minLen(obs, 20, "Notes") : "")}/>
              </MField>
              {photo && b ? <AttachedPhoto src={PHOTOS[b.photo]} onRemove={() => setPhoto(false)}/> : (<button onClick={() => m.sheet("Attach photo", (close) => <PhotoOptions onPick={() => { setPhoto(true); close(); m.toast("Upload service not configured"); }} onCancel={close}/>)} className="flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-stone-300 bg-white py-4 text-sm font-semibold text-stone-600"><Camera className="h-4 w-4"/>Add a photo (optional)</button>)}
              <label className="flex items-start gap-2.5 text-[13px] text-stone-700"><input type="checkbox" checked={inspected} onChange={(x) => setInspected(x.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-emerald-600"/>I looked at a real sample from this batch.</label>
              {touched && !inspected && <p className="-mt-2 text-xs text-red-600" role="alert">Confirm you looked at a real sample.</p>}
            </div>
          </MSection>
          <MActions><Button block size="lg" icon={ClipboardCheck} loading={busy} onClick={submit}>Publish rating</Button></MActions>
        </>)}
    </div>);
}
