import { ConnectedWateringControl } from "./ConnectedMachine";
import { useEffect, useState, type ReactNode } from "react";
import { AlertOctagon, AlertTriangle, ArrowRight, CheckCircle2, ChevronRight, CircleCheck, ClipboardCheck, Droplets, Eye, Hand, Info, Layers, Play, Scale, Send, SprayCan, Sprout, Waves, XCircle, } from "lucide-react";
import { PLAIN, SENSOR_META, STAGE_META, batchProgress, can, fmtDate, fmtDateTime, fmtTime, plainRange, plainStatus, rangeFor, rangeText, timeAgo, v, type Alert, type Batch, type OperatingProfile, type SensorKey, type Ticket, type Tray, } from "../lib/core";
import { useNow } from "../lib/hooks";
import { approvedProfile, chamberFor, traysOf, useStore, userById, type TrayState } from "../lib/store";
import { LIVE_CHAMBER, nextRinseAt, useTelemetry, type Phase } from "../lib/telemetry";
import { Avatar, Badge, Button, Callout, Card, CheckTile, Disclosure, Drawer, EmptyState, Field, InfoTip, Input, Modal, Progress, Rows, Select, Stepper, Textarea, ToneIcon, cn, levelTone, toneDot, useConfirm, useToast, type Tone, } from "../components/kit";
import { TankBar, TrendChart } from "../components/charts";
import { SproutRow, describeTray } from "../components/chamber";
export const COLORS: Record<string, string> = { airTemp: "#F97316", humidity: "#0EA5E9", waterTemp: "#06B6D4", light: "#6366F1", freshTank: "#3B82F6", wasteTank: "#78716C", flow: "#14B8A6" };
const DOMAIN: Record<SensorKey, [
    number,
    number
]> = { airTemp: [15, 35], humidity: [50, 100], waterTemp: [10, 30], light: [0, 100], freshTank: [0, 100], wasteTank: [0, 100], flow: [0, 2] };
/** Plain explanation of a blocked watering request. */
export const plainReason = (msg: string) => {
    if (/fresh-water interlock/i.test(msg))
        return "Clean water is too low. Refill the tank, then try again.";
    if (/wastewater interlock/i.test(msg))
        return "The used-water tank is too full. Empty it, then try again.";
    if (/unreachable/i.test(msg))
        return "The machine is offline right now. Try again when it's back.";
    if (/no tray has an active batch/i.test(msg))
        return "No tray has sprouts to water.";
    if (/not reporting/i.test(msg))
        return "A water sensor isn't sending readings, so watering can't be checked.";
    if (/no approved operating profile/i.test(msg))
        return "There's no approved growing recipe yet.";
    if (/already running/i.test(msg))
        return "A watering round is already running.";
    return msg;
};
/* ---------------- Range bar ---------------- */
export function RangeBar({ k, value, profile, tone }: {
    k: SensorKey;
    value: number | null;
    profile?: OperatingProfile;
    tone: Tone;
}) {
    const r = k === "freshTank" ? [profile?.lowFreshPct ?? 15, 100] : k === "wasteTank" ? [0, profile?.highWastePct ?? 85] : rangeFor(profile, k);
    const [d0, d1] = DOMAIN[k];
    const pos = (x: number) => Math.max(0, Math.min(100, ((x - d0) / (d1 - d0)) * 100));
    return (<span className="relative block h-2 rounded-full bg-forest-900/[0.07]">
      {r && <span className="absolute inset-y-0 rounded-full bg-emerald-200/80" style={{ left: `${pos(r[0])}%`, width: `${Math.max(2, pos(r[1]) - pos(r[0]))}%` }}/>}
      {value !== null && <span className={cn("absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-[3px] ring-white transition-all duration-700", toneDot(tone))} style={{ left: `${pos(value)}%` }}/>}
    </span>);
}
/* ---------------- Condition card ---------------- */
export function ConditionCard({ k, value, profile, lastAt, stale, onOpen }: {
    k: SensorKey;
    value: number | null;
    profile?: OperatingProfile;
    lastAt: number;
    stale?: boolean;
    onOpen?: () => void;
}) {
    const m = SENSOR_META[k];
    const st = plainStatus(profile, k, value);
    const tone: Tone = stale && value !== null ? "gray" : levelTone(st.level);
    const now = useNow(5000);
    return (<Card onClick={onOpen} label={`${PLAIN[k].name}: ${value ?? "no reading"} ${m.unit}, ${st.word}`} className="p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-xl", m.tint)}><m.icon className="h-[18px] w-[18px]"/></span>
          <p className="flex min-w-0 items-center gap-1 truncate text-[13px] font-bold text-forest-900">{PLAIN[k].name}<InfoTip>{PLAIN[k].why}</InfoTip></p>
        </div>
        <Badge tone={tone} dot>{stale && value !== null ? "Delayed" : st.word}</Badge>
      </div>
      <p className="tabular mt-3 text-[32px] font-bold leading-none tracking-tight text-forest-900">{value === null ? "—" : value}<span className="ml-1 text-sm font-semibold text-stone-500">{m.unit}</span></p>
      <div className="mt-4"><RangeBar k={k} value={value} profile={profile} tone={tone}/></div>
      <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px] text-stone-500">
        <span className="truncate">{plainRange(profile, k)}</span>
        <span className="shrink-0">{lastAt ? timeAgo(new Date(lastAt).toISOString(), now) : "never"}</span>
      </div>
    </Card>);
}
export const SensorCard = ConditionCard;
/** Full details for one condition: what it means, what to do, the last 24 hours and the technical facts. */
export function ConditionDrawer({ k, chamberId, onClose }: {
    k: SensorKey | null;
    chamberId?: string;
    onClose: () => void;
}) {
    const { db } = useStore();
    const tel = useTelemetry();
    const now = useNow(2000);
    const p = approvedProfile(db);
    const id = chamberId ?? LIVE_CHAMBER;
    const snap = tel.snapshotFor(id);
    const live = !!id;
    const key = k ?? "airTemp";
    const val = snap.reading[key];
    const st = plainStatus(p, key, val);
    const m = SENSOR_META[key];
    const comp = db.components.find((c) => c.chamberId === id && (c.sensorKey === key || (key === "humidity" && c.sensorKey === "airTemp")));
    const series = live && key !== "flow";
    return (<Drawer open={!!k} onClose={onClose} title={PLAIN[key].name} subtitle={`${db.chambers.find((c) => c.id === id)?.name ?? id} · ${snap.state === "live" ? "live" : snap.state === "stale" ? "signal delayed" : "offline"}`}>
      <div className="space-y-4">
        <div className="rounded-[22px] bg-white p-5 ring-1 ring-line">
          <div className="flex items-start justify-between gap-3">
            <div><p className="tabular text-[44px] font-bold leading-none tracking-tight text-forest-900">{val ?? "—"}<span className="ml-1 text-lg font-semibold text-stone-500">{m.unit}</span></p><p className="mt-2 text-xs text-stone-500">Updated {snap.lastAt ? timeAgo(new Date(snap.lastAt).toISOString(), now) : "never"}</p></div>
            <Badge tone={levelTone(st.level)} dot className="text-xs">{st.word}</Badge>
          </div>
          <div className="mt-5"><RangeBar k={key} value={val} profile={p} tone={levelTone(st.level)}/></div>
          <p className="mt-2 text-xs text-stone-500">{plainRange(p, key)} · the green band shows the good range</p>
        </div>
        <Callout tone="blue" icon={Info} title="Why this matters">{PLAIN[key].why}</Callout>
        {st.todo && st.level !== "good" && <Callout tone={st.level === "act" ? "red" : "amber"} icon={Hand} title="What to do">{st.todo}</Callout>}
        <div className="rounded-[22px] bg-white p-5 ring-1 ring-line">
          <p className="text-sm font-bold text-forest-900">Last 24 hours</p>
          {series ? <div className="mt-3"><TrendChart data={tel.historyFor(id)} series={[{ key, label: PLAIN[key].name, color: COLORS[key], unit: ` ${m.unit}` }]} band={rangeFor(p, key)} xFormat={(t) => fmtTime(new Date(Number(t)).toISOString())} height={200}/></div> : <p className="mt-2 text-xs text-stone-500">{key === "flow" ? "Water flow is only measured while a tray is being watered." : "History appears when the selected chamber reports readings."}</p>}
        </div>
        <Disclosure>
          <Rows rows={[["Technical name", m.label], ["Sensor", m.device], ["Configured range", `${rangeText(p, key)}${p ? ` · recipe v${p.version}` : ""}`], ["Refresh interval", "2 seconds"], ...(comp?.calibrationDue ? [["Next calibration", fmtDate(comp.calibrationDue)] as [
                string,
                string
            ]] : [])]}/>
          <p className="mt-2 text-[11px] leading-relaxed text-stone-500">The machine watches warmth and moisture but doesn't heat or cool the chamber. A missing reading is shown as a dash, never as zero.</p>
        </Disclosure>
      </div>
    </Drawer>);
}
export function StageBadge({ b, p }: {
    b: Batch;
    p?: OperatingProfile;
}) {
    const st = batchProgress(b, p).stage;
    return <Badge tone={STAGE_META[st].tone} dot>{STAGE_META[st].label}</Badge>;
}
/* ---------------- Tray cards ---------------- */
export function TrayCard({ t, onOpen, onStart, onSanitize, onHarvest }: {
    t: TrayState;
    onOpen: (id: string) => void;
    onStart?: (tray: Tray) => void;
    onSanitize?: (b: Batch) => void;
    onHarvest?: (b: Batch) => void;
}) {
    const { db, role, actions } = useStore();
    const d = describeTray(db, t);
    const op = role === "operator";
    const b = t.batch;
    return (<div className={cn("flex flex-col overflow-hidden rounded-[24px] border bg-white", d.look === "ready" ? "border-amber-300 shadow-[0_16px_36px_-24px_rgba(217,119,6,0.6)]" : d.look === "empty" ? "border-dashed border-stone-300" : "border-line")}>
      <div className="relative h-[110px] bg-gradient-to-b from-[#3B4642] to-[#28312E]">
        <div className="absolute inset-x-4 bottom-3 top-4">
          {d.look === "empty" ? <div className="grid h-full place-items-center rounded-2xl border border-dashed border-white/25 text-xs font-semibold text-forest-100/80">Empty tray</div>
            : d.look === "cleaning" ? <div className="grid h-full place-items-center rounded-2xl bg-violet-400/10 text-xs font-semibold text-violet-100"><span className="flex items-center gap-1.5"><SprayCan className="h-4 w-4"/>Waiting to be cleaned</span></div>
                : <SproutRow look={d.look} progress={d.progress} count={14}/>}
        </div>
        <span className="absolute left-3 top-3 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wider text-white backdrop-blur">Tray {t.tray}</span>
        <div className="absolute inset-x-0 bottom-0 h-1.5 bg-gradient-to-b from-[#56625D] to-[#3B4642]"/>
      </div>
      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0"><p className="text-lg font-bold leading-tight text-forest-900">{d.word}</p><p className="mt-0.5 text-xs text-stone-500">{d.sub}</p></div>
          <Badge tone={d.tone} dot>{d.look === "empty" ? "Free" : d.look === "cleaning" ? "Cleaning" : d.look === "ready" ? "Ready" : d.look === "soaking" ? "Soaking" : "Growing"}</Badge>
        </div>
        {(d.look === "growing" || d.look === "soaking") && <Progress value={d.progress * 100} className="mt-3"/>}
        {b && <p className="mt-3 text-[11px] text-stone-500">Batch {b.id} · {b.seedKg ?? "—"} kg seeds · started {fmtDate(b.startAt)}</p>}
        <div className="mt-auto flex gap-2 pt-4">
          {d.look === "empty" && (op && onStart ? <Button size="sm" block icon={Play} onClick={() => onStart(t.tray)}>Start a batch</Button> : <p className="text-xs text-stone-500">Free for a new batch.</p>)}
          {b && d.look === "ready" && op && onHarvest && <Button size="sm" block icon={Scale} onClick={() => onHarvest(b)}>Record harvest</Button>}
          {b && d.look === "cleaning" && op && onSanitize && <Button size="sm" block variant="soft" icon={SprayCan} onClick={() => onSanitize(b)}>Clean tray</Button>}
          {b && <Button size="sm" variant="outline" block={!(op && (d.look === "ready" || d.look === "cleaning"))} icon={Eye} onClick={() => onOpen(b.id)}>Details</Button>}
        </div>
      </div>
    </div>);
}
export function TrayStrip({ chamberId, onOpen, onStart, onSanitize, onHarvest }: {
    chamberId?: string;
    onOpen: (id: string) => void;
    onStart?: (tray: Tray) => void;
    onSanitize?: (b: Batch) => void;
    onHarvest?: (b: Batch) => void;
}) {
    const { db } = useStore();
    return <div className="grid gap-4 md:grid-cols-3">{traysOf(db, chamberId).map((t) => <TrayCard key={t.tray} t={t} onOpen={onOpen} onStart={onStart} onSanitize={onSanitize} onHarvest={onHarvest}/>)}</div>;
}
/* ---------------- Watering control ---------------- */
const PHASES: {
    id: Phase;
    label: string;
}[] = [{ id: "requested", label: "Asked" }, { id: "accepted", label: "Tanks OK" }, { id: "rinsing", label: "Watering" }, { id: "draining", label: "Draining" }, { id: "completed", label: "Done" }];
export const phaseText = (phase: Phase, tray: Tray | null, message: string) => ({
    idle: "Waiting for the next watering",
    requested: "Asking the machine…",
    accepted: "Machine said yes — checking the tanks",
    rinsing: `Watering Tray ${tray ?? ""}`,
    draining: `Checking that Tray ${tray ?? ""} drained`,
    completed: message.replace(/^Completed · /, "Done · ").replace("delivered", "used").replace("drainage verified", "every tray drained"),
    rejected: `Not watered — ${plainReason(message)}`,
})[phase];
export const countdown = (ms: number) => { if (!Number.isFinite(ms)) return "not scheduled"; const m = Math.max(0, Math.round(ms / 60000)); const h = Math.floor(m / 60); return h ? `${h} h ${m % 60} min` : `${m} min`; };
export function WateringControl({className}:{className?:string;showSchedule?:boolean}){return <ConnectedWateringControl className={className}/>;}
export const RinseControl = WateringControl;
/* ---------------- Tank detail ---------------- */
export function TankDrawer({ k, onClose }: {
    k: "freshTank" | "wasteTank" | null;
    onClose: () => void;
}) {
    const { db, role, actions } = useStore();
    const tel = useTelemetry();
    const toast = useToast();
    const confirm = useConfirm();
    const p = approvedProfile(db);
    const key = k ?? "freshTank";
    const val = tel.reading[key];
    const st = plainStatus(p, key, val);
    const fresh = key === "freshTank";
    const record = async () => {
        if (!(await confirm({ title: fresh ? "Did you refill the clean water?" : "Did you empty the used water?", description: fresh ? "We'll note the refill in your activity history." : "Pour used water down a drain — it's never reused on sprouts.", confirmLabel: fresh ? "Yes, I refilled it" : "Yes, I emptied it" })))
            return;
        const saved=await actions.recordTankEvent(key);if(!saved.ok)return;
        toast({ title: fresh ? "Refill recorded" : "Emptying recorded", description: "Saved to your activity history." });
        onClose();
    };
    return (<Drawer open={!!k} onClose={onClose} title={fresh ? "Clean-water tank" : "Used-water tank"} subtitle="Measured levels come from the controller" footer={can(role ?? undefined, "irrigation.control") ? <><Button variant="outline" size="sm" onClick={onClose}>Close</Button><Button size="sm" icon={fresh ? Droplets : Waves} onClick={record}>{fresh ? "I refilled it" : "I emptied it"}</Button></> : undefined}>
      <div className="space-y-4">
        <div className="rounded-[22px] bg-white p-5 ring-1 ring-line">
          <TankBar pct={val} label={fresh ? "Clean water" : "Used water"}  tone={st.level === "act" ? "red" : st.level === "watch" ? "amber" : fresh ? "cyan" : "slate"} limit={fresh ? p?.lowFreshPct : p?.highWastePct} limitLabel={fresh ? `Watering pauses below ${p?.lowFreshPct}%` : `Watering pauses above ${p?.highWastePct}%`}/>
          <div className="mt-4"><Badge tone={levelTone(st.level)} dot>{st.word}</Badge></div>
        </div>
        <Callout tone="blue" title="What this tank does">{PLAIN[key].why}</Callout>
        {st.todo && st.level !== "good" && <Callout tone={st.level === "act" ? "red" : "amber"} icon={Hand} title="What to do">{st.todo}</Callout>}
        <Disclosure><Rows rows={[["Sensor", SENSOR_META[key].device], ["Safety stop", fresh ? `Below ${p?.lowFreshPct}%` : `Above ${p?.highWastePct}%`], ["Water path", "Clean tank → spray nozzles → trays → used tank (never recirculated)"]]}/></Disclosure>
      </div>
    </Drawer>);
}
/* ---------------- Alerts ---------------- */
export const ALERT_STATE: Record<Alert["state"], {
    label: string;
    tone: Tone;
}> = { active: { label: "Needs action", tone: "red" }, acknowledged: { label: "Being handled", tone: "amber" }, resolved: { label: "Fixed", tone: "green" } };
export function AlertCard({ a, onAck, onResolve, place }: {
    a: Alert;
    onAck?: () => void;
    onResolve?: () => void;
    place?: string;
}) {
    const crit = a.severity === "critical";
    const done = a.state === "resolved";
    const Icon = crit ? AlertOctagon : a.severity === "warning" ? AlertTriangle : Info;
    const s = ALERT_STATE[a.state];
    return (<div className={cn("rounded-[22px] border p-4", done ? "border-line bg-white" : crit ? "border-red-200 bg-gradient-to-br from-red-50 to-white" : "border-amber-200 bg-gradient-to-br from-amber-50 to-white")}>
      <div className="flex items-start gap-3">
        <ToneIcon icon={done ? CircleCheck : Icon} tone={done ? "green" : crit ? "red" : "amber"}/>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5"><Badge tone={s.tone} dot>{s.label}</Badge>{crit && !done && <Badge tone="red">Urgent</Badge>}<span className="text-[11px] text-stone-500">{place ? `${place} · ` : ""}{timeAgo(a.firstAt)}</span></div>
          <p className="mt-1.5 text-[15px] font-bold leading-snug text-forest-900">{a.title}</p>
          <p className="mt-1 text-xs text-stone-600"><span className="font-semibold text-forest-900">Now:</span> {a.reading} · <span className="font-semibold text-forest-900">Should be:</span> {a.threshold}</p>
          {!done && <p className="mt-2 flex gap-1.5 rounded-xl bg-white/80 p-2.5 text-xs leading-relaxed text-stone-700 ring-1 ring-black/5"><Hand className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700"/>{a.recommendation}</p>}
          {a.ackBy && !done && <p className="mt-2 text-[11px] text-stone-500">{a.ackBy} is on it · {a.ackAt && timeAgo(a.ackAt)}{a.ackNote ? ` — “${a.ackNote}”` : ""}</p>}
          {done && a.resolution && <p className="mt-1.5 text-xs text-emerald-700">Fixed {a.resolvedAt && timeAgo(a.resolvedAt)} — {a.resolution}</p>}
        </div>
      </div>
      {(onAck || onResolve) && !done && (<div className="mt-3 flex flex-wrap justify-end gap-2 border-t border-black/5 pt-3">
          {a.state === "active" && onAck && <Button size="sm" variant="outline" icon={Hand} onClick={onAck}>I'm on it</Button>}
          {onResolve && <Button size="sm" icon={CheckCircle2} onClick={onResolve}>Mark as fixed</Button>}
        </div>)}
    </div>);
}
export const AlertRow = AlertCard;
export function AlertActionModal({ alert, mode, onClose }: {
    alert: Alert | null;
    mode: "ack" | "resolve";
    onClose: () => void;
}) {
    const { actions } = useStore();
    const toast = useToast();
    const [note, setNote] = useState("");
    const [touched, setTouched] = useState(false);
    useEffect(() => { setNote(""); setTouched(false); }, [alert, mode]);
    const err = mode === "resolve" ? v.minLen(note, 10, "What you did") : note.length > 200 ? "Keep the note under 200 characters." : "";
    const submit = async () => {
        setTouched(true);
        if (err || !alert)
            return;
        const r = mode === "ack" ? await actions.ackAlert(alert.id, note) : await actions.resolveAlert(alert.id, note);
        if (r.ok) {
            toast({ title: mode === "ack" ? "Marked as being handled" : "Marked as fixed", description: mode === "ack" ? "Remember to fix the problem itself, then mark it as fixed." : "Saved with your name and the time." });
        onClose();}
    };
    return (<Modal open={!!alert} onClose={onClose} icon={mode === "ack" ? Hand : CheckCircle2} title={mode === "ack" ? "I'm on it" : "Mark as fixed"} description={alert?.title} footer={<><Button variant="outline" size="sm" onClick={onClose}>Cancel</Button><Button size="sm" onClick={submit}>{mode === "ack" ? "Yes, I'm handling it" : "Save as fixed"}</Button></>}>
      <Callout tone="blue" className="mb-4">{mode === "ack" ? "This tells everyone you're handling it. It doesn't mean the problem is solved yet." : "Say what you did to fix it. The alert stays in history with your name and the time."}</Callout>
      <Field label={mode === "ack" ? "Add a note" : "What did you do?"} htmlFor="al-note" optional={mode === "ack"} required={mode === "resolve"} error={touched ? err : ""}><Textarea id="al-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder={mode === "ack" ? "e.g. Checking the valve now." : "e.g. Cleaned the valve filter; it opens normally again."}/></Field>
    </Modal>);
}
/* ---------------- Start a batch (guided) ---------------- */
export function StartBatchModal({ open, onClose, tray }: {
    open: boolean;
    onClose: () => void;
    tray?: Tray;
}) {
    const { db, me, actions } = useStore();
    const toast = useToast();
    const tel = useTelemetry();
    const ch = chamberFor(db, me?.id);
    const free = traysOf(db, ch?.id).filter((t) => t.state === "available").map((t) => t.tray);
    const approved = db.profiles.filter((p) => p.status === "approved");
    const [step, setStep] = useState(0);
    const [f, setF] = useState({ tray: tray ?? free[0], profileId: approved[0]?.id ?? "", seedLot: "", seedKg: "1.5", notes: "", cleaned: false });
    const [touched, setTouched] = useState(false);
    const [busy, setBusy] = useState(false);
    useEffect(() => { if (open) {
        setStep(tray ? 1 : 0);
        setF((s) => ({ ...s, tray: tray ?? free[0], seedLot: "", notes: "", cleaned: false }));
        setTouched(false);
    } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
    const e = { seedLot: v.required(f.seedLot, "Seed pack code") || (!/^[A-Z0-9-]{4,}$/i.test(f.seedLot.trim()) ? "Use letters, numbers and dashes (e.g. MG-LOT-2615)." : ""), seedKg: v.range(parseFloat(f.seedKg), 0.5, 3, "Seeds used"), cleaned: f.cleaned ? "" : "Please confirm the tray was cleaned." };
    const p = approved.find((x) => x.id === f.profileId);
    const freshSt = plainStatus(p, "freshTank", tel.reading.freshTank), wasteSt = plainStatus(p, "wasteTank", tel.reading.wasteTank);
    const nextStep = () => { setTouched(true); if (step === 1 && (e.seedLot || e.seedKg))
        return; setTouched(false); setStep((s) => s + 1); };
    const submit = async () => {
        setTouched(true);
        if (Object.values(e).some(Boolean) || !f.tray)
            return;
        setBusy(true);
        await new Promise((r) => setTimeout(r, 650));
        setBusy(false);
        const r = await actions.startBatch({ tray: f.tray, seedKg: parseFloat(f.seedKg), seedLot: f.seedLot.trim().toUpperCase(), profileId: f.profileId, notes: f.notes });
        toast(r.ok ? { title: `Batch started on Tray ${f.tray}`, description: "Batch and tray assignment saved. Watering follows the controller’s configured schedule." } : { title: "Couldn't start the batch", description: r.error, tone: "error" });
        if (r.ok)
            onClose();
    };
    return (<Modal open={open} onClose={onClose} icon={Sprout} title="Start a new batch" description="Three quick steps. You can see the batch on the chamber picture right after." size="lg" footer={free.length ? <>{step > 0 && <Button variant="outline" size="sm" onClick={() => setStep(step - 1)}>Back</Button>}{step < 2 ? <Button size="sm" iconRight={ArrowRight} onClick={nextStep} disabled={!f.tray}>Next</Button> : <Button size="sm" icon={Play} loading={busy} onClick={submit}>Start batch</Button>}</> : <Button size="sm" onClick={onClose}>OK</Button>}>
      {!free.length ? <EmptyState icon={Layers} title="All 3 trays are busy" description="Harvest a ready tray and clean it to make room for a new batch."/> : (<div>
          <Stepper steps={["Pick a tray", "Seeds", "Check & start"]} current={step} className="mb-6"/>
          {step === 0 && (<div className="grid gap-3 sm:grid-cols-3" role="radiogroup" aria-label="Tray">
              {traysOf(db, ch?.id).map((t) => {
                    const isFree = t.state === "available";
                    const on = f.tray === t.tray;
                    return (<button key={t.tray} type="button" role="radio" aria-checked={on} disabled={!isFree} onClick={() => setF({ ...f, tray: t.tray })} className={cn("rounded-2xl border-2 p-4 text-left transition disabled:cursor-not-allowed disabled:opacity-50", on ? "border-emerald-600 bg-emerald-50" : "border-line bg-white hover:border-emerald-200")}>
                    <p className="text-sm font-bold text-forest-900">Tray {t.tray}</p>
                    <p className="mt-0.5 text-xs text-stone-500">{isFree ? "Empty — ready to use" : describeTray(db, t).word}</p>
                  </button>);
                })}
            </div>)}
          {step === 1 && (<div className="grid gap-4 sm:grid-cols-2">
              <Field label="Seed pack code" htmlFor="sb-lot" required error={touched ? e.seedLot : ""} info="Printed on your seed bag. It helps trace a batch back to the seeds you used."><Input id="sb-lot" className="font-mono uppercase" value={f.seedLot} onChange={(x) => setF({ ...f, seedLot: x.target.value })} placeholder="MG-LOT-2615" error={touched ? e.seedLot : ""} autoFocus/></Field>
              <Field label="Seeds used (kg, dry)" htmlFor="sb-kg" required error={touched ? e.seedKg : ""} hint="Between 0.5 and 3 kg per tray."><Input id="sb-kg" type="number" step="0.1" min="0.5" max="3" value={f.seedKg} onChange={(x) => setF({ ...f, seedKg: x.target.value })} error={touched ? e.seedKg : ""}/></Field>
              <Field label="Growing recipe" htmlFor="sb-prof" className="sm:col-span-2" info="The approved settings: growing days, how often to water and the best ranges. Only approved recipes can be used." hint={p ? `${p.growDays} growing days · watered every ${p.rinseEveryH} hours` : undefined}>
                <Select id="sb-prof" value={f.profileId} onChange={(x) => setF({ ...f, profileId: x.target.value })}>{!approved.length&&<option value="">No approved recipe · record batch only</option>}{db.profiles.filter((x) => x.status !== "retired").map((x) => <option key={x.id} value={x.id} disabled={x.status !== "approved"}>{x.name} v{x.version}{x.status !== "approved" ? " (draft — not allowed yet)" : ""}</option>)}</Select>
              </Field>
              <Field label="Notes" htmlFor="sb-notes" optional className="sm:col-span-2"><Textarea id="sb-notes" value={f.notes} maxLength={300} onChange={(x) => setF({ ...f, notes: x.target.value })} placeholder="How long you soaked the seeds, anything unusual…" className="min-h-[70px]"/></Field>
            </div>)}
          {step === 2 && (<div className="space-y-4">
              <Rows rows={[["Tray", `Tray ${f.tray}`], ["Seeds", `${f.seedKg} kg · ${f.seedLot.toUpperCase() || "—"}`], ["Recipe", p ? `${p.name} v${p.version}` : "—"], ["Ready to harvest", p ? `in about ${p.growDays} days` : "—"]]}/>
              <div className="grid gap-2 sm:grid-cols-2">
                <div className="flex items-center gap-3 rounded-2xl bg-white p-3 ring-1 ring-line"><ToneIcon icon={Droplets} tone="blue" size="sm"/><div><p className="text-xs text-stone-500">Clean water</p><p className="text-sm font-bold text-forest-900">{tel.reading.freshTank ?? "—"}% · {freshSt.word}</p></div></div>
                <div className="flex items-center gap-3 rounded-2xl bg-white p-3 ring-1 ring-line"><ToneIcon icon={Waves} tone="gray" size="sm"/><div><p className="text-xs text-stone-500">Used water</p><p className="text-sm font-bold text-forest-900">{tel.reading.wasteTank ?? "—"}% · {wasteSt.word}</p></div></div>
              </div>
              <CheckTile checked={f.cleaned} onChange={(x) => setF({ ...f, cleaned: x })} label="I cleaned this tray and its spray nozzles" description="Saved with your name. Cleaning is always done by hand."/>
              {touched && e.cleaned && <p className="text-xs text-red-600">{e.cleaned}</p>}
            </div>)}
        </div>)}
    </Modal>);
}
/** "YYYY-MM-DDTHH:mm" in Manila time, for datetime-local inputs. */
export const manilaInput = (ms: number) => new Date(ms + 8 * 3.6e6).toISOString().slice(0, 16);
export function HarvestModal({ batch, onClose }: {
    batch: Batch | null;
    onClose: () => void;
}) {
    const { actions } = useStore();
    const toast = useToast();
    const [f, setF] = useState({ m: "", r: "0", reason: "", at: manilaInput(Date.now()), measured: false });
    const [touched, setTouched] = useState(false);
    useEffect(() => { setF({ m: "", r: "0", reason: "", at: manilaInput(Date.now()), measured: false }); setTouched(false); }, [batch]);
    const m = parseFloat(f.m), r = parseFloat(f.r);
    const atMs = new Date(`${f.at}:00+08:00`).getTime();
    const e = {
        m: v.range(m, 0.1, 25, "Good sprouts"), r: v.range(r, 0, 10, "Thrown out"), reason: r > 0 && !f.reason.trim() ? "Say why some sprouts were thrown out." : "",
        at: Number.isNaN(atMs) ? "Enter the date and time you harvested." : atMs > Date.now() + 60000 ? "The harvest time can't be in the future." : batch && atMs < new Date(batch.startAt).getTime() ? "The harvest time can't be before the batch started." : "",
        measured: f.measured ? "" : "Please confirm you weighed them after draining.",
    };
    const submit = async () => {
        setTouched(true);
        if (Object.values(e).some(Boolean) || !batch)
            return;
        const res = await actions.recordHarvest(batch.id, { marketableKg: m, rejectedKg: r, reason: f.reason || "None", at: new Date(atMs).toISOString() });
        toast(res.ok ? { title: "Harvest saved", description: `Next: ask for a quality check, then clean Tray ${batch.tray}. Your store shows "In stock".` } : { title: "Couldn't save the harvest", description: res.error, tone: "error" });
        if (res.ok)
            onClose();
    };
    return (<Modal open={!!batch} onClose={onClose} icon={Scale} title={`Record harvest · Tray ${batch?.tray ?? ""}`} description="Weigh the sprouts on a kitchen or market scale after letting the water drain." footer={<><Button variant="outline" size="sm" onClick={onClose}>Cancel</Button><Button size="sm" onClick={submit}>Save harvest</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Good sprouts (kg)" htmlFor="hv-m" required error={touched ? e.m : ""} info="Sprouts you can sell."><Input id="hv-m" type="number" step="0.1" min="0" value={f.m} onChange={(x) => setF({ ...f, m: x.target.value })} placeholder="6.8" error={touched ? e.m : ""} autoFocus/></Field>
        <Field label="Thrown out (kg)" htmlFor="hv-r" required error={touched ? e.r : ""} info="Brown tips, unsprouted seeds or anything you won't sell."><Input id="hv-r" type="number" step="0.1" min="0" value={f.r} onChange={(x) => setF({ ...f, r: x.target.value })} error={touched ? e.r : ""}/></Field>
        <Field label="Why were some thrown out?" htmlFor="hv-reason" error={touched ? e.reason : ""} optional={!(r > 0)}><Input id="hv-reason" value={f.reason} maxLength={120} onChange={(x) => setF({ ...f, reason: x.target.value })} placeholder="e.g. Trimmed brown root tips" error={touched ? e.reason : ""}/></Field>
        <Field label="Harvested at" htmlFor="hv-at" required error={touched ? e.at : ""} hint="Manila time · change it if you harvested earlier"><Input id="hv-at" type="datetime-local" value={f.at} max={manilaInput(Date.now())} onChange={(x) => setF({ ...f, at: x.target.value })} error={touched ? e.at : ""}/></Field>
        <div className="sm:col-span-2"><CheckTile checked={f.measured} onChange={(x) => setF({ ...f, measured: x })} label="I weighed them after the water drained" description="Not the tray weight from the machine — that includes water."/></div>
        {touched && e.measured && <p className="text-xs text-red-600 sm:col-span-2">{e.measured}</p>}
      </div>
    </Modal>);
}
export const CLEANING = ["Tray washed and rinsed", "Spray nozzles flushed", "Drain line cleared", "Approved sanitizing cycle finished", "Looked clean and smelled fresh"];
export function SanitationModal({ batch, onClose }: {
    batch: Batch | null;
    onClose: () => void;
}) {
    const { actions } = useStore();
    const toast = useToast();
    const [checked, setChecked] = useState<string[]>([]);
    const [touched, setTouched] = useState(false);
    useEffect(() => { setChecked([]); setTouched(false); }, [batch]);
    const submit = async () => {
        setTouched(true);
        if (checked.length < CLEANING.length || !batch)
            return;
        const r = await actions.recordSanitation(batch.id, checked);
        if (r.ok) {
            toast({ title: `Tray ${batch.tray} is free again`, description: "You can start a new batch on it." });
            onClose();
        }
    };
    return (<Modal open={!!batch} onClose={onClose} icon={SprayCan} title={`Clean Tray ${batch?.tray ?? ""}`} description={`Tick each step as you do it. The batch closes and the tray becomes free when all ${CLEANING.length} are done.`} footer={<><Button variant="outline" size="sm" onClick={onClose}>Cancel</Button><Button size="sm" disabled={checked.length < CLEANING.length} onClick={submit}>Tray is clean</Button></>}>
      <div className="space-y-2">{CLEANING.map((i) => <CheckTile key={i} checked={checked.includes(i)} onChange={(x) => setChecked((c) => (x ? [...c, i] : c.filter((y) => y !== i)))} label={i}/>)}</div>
      <p className="mt-3 text-[11px] text-stone-500">{checked.length} of {CLEANING.length} done · this checklist doesn't certify food safety.</p>
      {touched && checked.length < CLEANING.length && <p className="mt-1 text-xs text-red-600">Finish every step first.</p>}
    </Modal>);
}
export function RequestEvalModal({ batch, onClose }: {
    batch: Batch | null;
    onClose: () => void;
}) {
    const { db, actions } = useStore();
    const toast = useToast();
    const evaluators = db.users.filter((u) => u.role === "evaluator" && u.status === "active");
    const [who, setWho] = useState("");
    const [notes, setNotes] = useState("");
    useEffect(() => { setWho(""); setNotes(""); }, [batch]);
    const submit = async () => {
        if (!batch)
            return;
        const r = await actions.requestEvaluation(batch.id, who || undefined, notes);
        toast(r.ok ? { title: "Quality check requested", description: "Review progress and the result in My evaluations." } : { title: "Request not sent", description: r.error, tone: "error" });
        if (r.ok)
            onClose();
    };
    return (<Modal open={!!batch} onClose={onClose} icon={ClipboardCheck} iconTone="blue" title="Ask for a quality check" description={`A verified evaluator looks at a sample from batch ${batch?.id ?? ""} and scores it 1–5. The score shows on your store page.`} footer={<><Button variant="outline" size="sm" onClick={onClose}>Cancel</Button><Button size="sm" onClick={submit}>Send request</Button></>}>
      <div className="space-y-4">
        <div role="radiogroup" aria-label="Evaluator" className="space-y-2">
          {[{ id: "", name: "Any available evaluator", org: "The first evaluator who's free takes it" }, ...evaluators.map((u) => ({ id: u.id, name: u.name, org: u.org }))].map((o) => (<button key={o.id || "any"} type="button" role="radio" aria-checked={who === o.id} onClick={() => setWho(o.id)} className={cn("flex w-full items-center gap-3 rounded-2xl border-2 p-3 text-left transition", who === o.id ? "border-blue-600 bg-blue-50" : "border-line bg-white hover:border-blue-200")}>
              <span className={cn("grid h-5 w-5 shrink-0 place-items-center rounded-full border-2", who === o.id ? "border-blue-600" : "border-stone-300")}>{who === o.id && <span className="h-2.5 w-2.5 rounded-full bg-blue-600"/>}</span>
              <span className="min-w-0"><span className="block text-sm font-semibold text-forest-900">{o.name}</span><span className="block truncate text-xs text-stone-500">{o.org}</span></span>
            </button>))}
        </div>
        <Field label="Note for the evaluator" htmlFor="re-notes" optional hint={`${notes.length}/300`}><Textarea id="re-notes" value={notes} maxLength={300} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Sample bagged for pickup at 9 AM."/></Field>
      </div>
    </Modal>);
}
export function useLiveChamberId() {
    const { db, me } = useStore();
    return me?.role === "operator" ? chamberFor(db, me.id)?.id : LIVE_CHAMBER;
}
/** Small helper row: icon + label + value, used on home cards. */
export function MiniStat({ icon: Icon, label, value, tone = "green", onClick, info }: {
    icon: typeof Sprout;
    label: ReactNode;
    value: ReactNode;
    tone?: Tone;
    onClick?: () => void;
    info?: ReactNode;
}) {
    return (<div role={onClick ? "button" : undefined} tabIndex={onClick ? 0 : undefined} onClick={onClick} onKeyDown={(e) => { if (onClick && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        onClick();
    } }} className={cn("flex items-center gap-3 rounded-2xl p-2.5 transition", onClick && "cursor-pointer hover:bg-canvas")}>
      <ToneIcon icon={Icon} tone={tone} size="sm"/>
      <div className="min-w-0 flex-1"><p className="flex items-center gap-1 text-[11px] font-semibold text-stone-500">{label}{info && <InfoTip>{info}</InfoTip>}</p><p className="truncate text-sm font-bold text-forest-900">{value}</p></div>
      {onClick && <ChevronRight className="h-4 w-4 shrink-0 text-stone-300"/>}
    </div>);
}
/* ---------------- Support requests & appeals ---------------- */
/** How a request reads to each side: "open" waits for the administrator, "answered" waits for the user. */
export const TICKET_STATE: Record<Ticket["status"], {
    admin: string;
    user: string;
    tone: Tone;
}> = {
    open: { admin: "Needs a reply", user: "With the administrator", tone: "amber" },
    answered: { admin: "Waiting on them", user: "Administrator replied", tone: "blue" },
    closed: { admin: "Closed", user: "Closed", tone: "green" },
};
/** The conversation on a support request or appeal, oldest first. The viewer's own messages sit on the right. */
export function TicketThread({ t, viewer }: {
    t: Ticket;
    viewer: "admin" | "user";
}) {
    const { db } = useStore();
    const author = userById(db, t.userId);
    const items = [{ id: t.id, by: author?.name ?? "User", role: "user" as const, text: t.message, at: t.at }, ...t.replies];
    return (<ol className="space-y-3" aria-label="Conversation">
      {items.map((m) => {
            const admin = m.role === "admin";
            const mine = (viewer === "admin") === admin;
            return (<li key={m.id} className={cn("flex items-end gap-2.5", mine && "flex-row-reverse")}>
            <Avatar name={m.by} size={28}/>
            <div className={cn("max-w-[85%] rounded-2xl px-3.5 py-2.5", admin ? "bg-forest-900 text-white" : "bg-white ring-1 ring-line", mine ? "rounded-br-md" : "rounded-bl-md")}>
              <p className={cn("text-[11px] font-semibold", admin ? "text-sprout-300" : "text-stone-500")}>{admin ? `${m.by} · Administrator` : m.by}</p>
              <p className={cn("mt-0.5 whitespace-pre-line text-sm leading-relaxed", admin ? "text-forest-50" : "text-forest-900")}>{m.text}</p>
              <p className={cn("mt-1 text-[10px]", admin ? "text-forest-200" : "text-stone-500")}>{fmtDateTime(m.at)}</p>
            </div>
          </li>);
        })}
    </ol>);
}
/** Reply field for a conversation. `onSend` returns true when the message was accepted, which clears the field. */
export function ReplyBox({ onSend, placeholder = "Write a reply…", cta = "Send reply", extra }: {
    onSend: (text: string) => boolean | Promise<boolean>;
    placeholder?: string;
    cta?: string;
    extra?: ReactNode;
}) {
    const [text, setText] = useState("");
    const ok = text.trim().length >= 2;
    return (<div>
      <Textarea aria-label="Reply" value={text} maxLength={600} onChange={(e) => setText(e.target.value)} placeholder={placeholder} className="min-h-[80px]"/>
      <div className="mt-2 flex flex-wrap items-center justify-end gap-2">{extra}<Button size="sm" icon={Send} disabled={!ok} onClick={async () => { if (ok && await onSend(text))
        setText(""); }}>{cta}</Button></div>
    </div>);
}
