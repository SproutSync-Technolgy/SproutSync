import { BeginGrowingButton } from "../BatchTransitions";
import { useEffect, useState } from "react";
import { AlertTriangle, ArrowLeft, ArrowRight, Ban, CalendarClock, CheckCircle2, ClipboardCheck, Clock, Cpu, Droplets, History, Info, Layers, NotebookPen, Package, Scale, Sparkles, SprayCan, Sprout, Thermometer, Timer, type LucideIcon, } from "lucide-react";
import { EVAL_STATUS, PLAIN, SENSOR_META, STAGE_META, batchProgress, fmtDateTime, fmtShort, fmtTime, plainStatus, rangeFor, timeAgo, type Batch, type DB, type Evaluation, type IrrigationCycle } from "../../lib/core";
import { useNow } from "../../lib/hooks";
import { batchWater, latestEvaluation, profileById, scopeBatches, useStore, userById } from "../../lib/store";
import { dayKey } from "../../lib/fixtures";
import { LIVE_CHAMBER, nextRinseAt, useTelemetry } from "../../lib/telemetry";
import { Badge, Button, Callout, Card, CardHeader, Disclosure, EmptyState, Field, Modal, PHOTOS, PageHeader, Rows, Segmented, Select, Stepper, Textarea, ToneIcon, cn, levelTone, useConfirm, useToast, type Tone, } from "../../components/kit";
import { TrendChart, WaterChart } from "../../components/charts";
import { useWorkspace } from "../Workspace";
import { COLORS, HarvestModal, RequestEvalModal, SanitationModal, StageBadge, countdown } from "../parts";
import { EvaluationScores } from "./Quality";
type Glance = "airTemp" | "humidity" | "waterTemp" | "light";
const GLANCE: Glance[] = ["airTemp", "humidity", "waterTemp", "light"];
const CANCEL_REASONS = ["Seeds didn't sprout well", "Mould or a sour smell", "Tray or machine problem", "Need the tray for something else", "Other"];
const IN_TRAY = ["scheduled", "soaking", "growing", "ready"];
/** "in 2 days 9 h" for long waits, otherwise the shared hours/minutes countdown. */
const untilText = (ms: number) => { const h = Math.max(0, Math.round(ms / 3.6e6)); return h >= 24 ? `${Math.floor(h / 24)} day${h >= 48 ? "s" : ""}${h % 24 ? ` ${h % 24} h` : ""}` : countdown(ms); };
/** /workspace/batches/:id — one batch from planting to closing. Growers act on it; evaluators and admins view it. */
export function BatchDetailPage({ id }: {
    id: string;
}) {
    const { role, go } = useWorkspace();
    const { db, me } = useStore();
    const b = scopeBatches(db, me).find((x) => x.id.toLowerCase() === id.toLowerCase());
    const back = role === "operator" ? "My trays" : "Batches";
    return (<div className="space-y-5">
      <button onClick={() => go("batches")} className="inline-flex items-center gap-1.5 rounded-full text-xs font-semibold text-stone-500 transition hover:text-emerald-700"><ArrowLeft className="h-3.5 w-3.5"/>{back}</button>
      {b ? <BatchDetail b={b}/> : (<Card><EmptyState icon={Layers} title={`Batch ${id} not found`} description={role === "operator" ? "It may belong to another grower, or the code is mistyped." : "The batch code may be mistyped."} action={<Button size="sm" onClick={() => go("batches")}>Back to {back.toLowerCase()}</Button>}/></Card>)}
    </div>);
}
function BatchDetail({ b }: {
    b: Batch;
}) {
    const { role, go } = useWorkspace();
    const { db, me, actions } = useStore();
    const tel = useTelemetry();
    const toast = useToast();
    const confirm = useConfirm();
    const now = useNow(30000);
    const [harvest, setHarvest] = useState<Batch | null>(null);
    const [sanit, setSanit] = useState<Batch | null>(null);
    const [reqEval, setReqEval] = useState<Batch | null>(null);
    const [cancel, setCancel] = useState<Batch | null>(null);
    const p = profileById(db, b.profileId);
    const prog = batchProgress(b, p, now);
    const op = userById(db, b.operatorId);
    const chamber = db.chambers.find((c) => c.id === b.chamberId);
    const owner = role === "operator" && b.operatorId === me?.id;
    const ev = latestEvaluation(db, b.id);
    const openEval = !!ev && ev.status !== "completed";
    const inTray = IN_TRAY.includes(b.stage);
    const ready = inTray && prog.stage === "ready";
    const canAsk = owner && (ready || b.stage === "harvested" || b.stage === "closed") && !openEval && b.evaluation !== "completed";
    const events = db.cycles.filter((c) => c.trays.some((t) => t.batchId === b.id)).sort((x, y) => y.at.localeCompare(x.at));
    const water = batchWater(db, b.id);
    const readyElapsed = b.readyAt ? (new Date(b.readyAt).getTime() - new Date(b.startAt).getTime()) / 3.6e6 : null;
    const markReady = async () => {
        if (!(await confirm({ title: `Mark Tray ${b.tray} ready to harvest?`, description: `It's day ${prog.day} of ${prog.totalDays}. Only do this if the sprouts already look ready — the recipe expects ${prog.totalDays} growing days. You can record the harvest straight after.`, confirmLabel: "Mark as ready", icon: Sparkles })))
            return;
        const r = await actions.markReady(b.id);
        toast(r.ok ? { title: "Marked ready to harvest", description: "Weigh the good sprouts and record the harvest." } : { title: "Couldn't mark it ready", description: r.error, tone: "error" });
    };
    const next: {
        tone: Tone;
        icon: LucideIcon;
        title: string;
        text: string;
    } | null = !owner ? null
        : b.stage === "cancelled" || b.stage === "failed" ? { tone: "gray", icon: Ban, title: "Stopped early", text: `${b.closedReason ?? "No reason recorded."} The record is kept and Tray ${b.tray} is free.` }
            : ready ? { tone: "amber", icon: Scale, title: "Ready to harvest", text: "Harvest the tray, let the water drain, weigh the good sprouts and record the harvest." }
                : inTray ? { tone: "blue", icon: Droplets, title: "Nothing to do right now", text: "The machine waters this tray on its own. Look at it once a day and add a note if anything seems off." }
                    : b.stage === "harvested" ? { tone: "violet", icon: SprayCan, title: canAsk ? "Next: quality check, then cleaning" : "Next: clean the tray", text: canAsk ? "Ask an evaluator to check a sample, then tick the cleaning checklist to close the batch." : "Tick the cleaning checklist to close the batch and free the tray." }
                        : { tone: "green", icon: CheckCircle2, title: "Batch closed", text: `Harvested and cleaned${ev?.status === "completed" ? `, rated ${ev.rating} / 5` : ""}. Tray ${b.tray} is free for a new batch.` };
    const stats: [
        LucideIcon,
        string,
        string
    ][] = [
        [Package, "Seeds used", `${b.seedKg ?? "—"} kg`],
        [Droplets, "Water so far", `${water.toFixed(2)} L`],
        [Timer, "Waterings", String(events.length)],
        b.harvest ? [Scale, "Water per kg", b.harvest.marketableKg > 0 ? `${(water / b.harvest.marketableKg).toFixed(2)} L` : "—"] : [CalendarClock, "Ready around", fmtShort(prog.estHarvest)],
    ];
    return (<>
      <PageHeader title={`${b.tray ? `Tray ${b.tray}` : "Tray unassigned"} · Batch ${b.code ?? b.id}`} eyebrow={<div className="flex flex-wrap items-center gap-1.5"><StageBadge b={b} p={p}/>{role !== "operator" && op && <Badge tone="gray">{op.org}</Badge>}{inTray && <Badge tone="blue" icon={Cpu}>Chamber-linked record</Badge>}</div>} description={`${STAGE_META[prog.stage].plain}${owner ? "" : " View only for your role."}`} actions={owner ? (<>
            {inTray && !ready && <Button variant="ghost" icon={Ban} className="text-red-600 hover:bg-red-50 hover:text-red-700" onClick={() => setCancel(b)}>Cancel early</Button>}
            {b.stage === "soaking" && <BeginGrowingButton batchId={b.id}/>}
            {inTray && !ready && b.stage !== "soaking" && <Button variant="outline" icon={Sparkles} disabled={prog.stage === "soaking"} title={prog.stage === "soaking" ? "Seeds are still soaking" : undefined} onClick={markReady}>Ready to harvest</Button>}
            {canAsk && <Button variant="outline" icon={ClipboardCheck} onClick={() => setReqEval(b)}>Ask for a quality check</Button>}
            {ready && <Button icon={Scale} onClick={() => setHarvest(b)}>Record harvest</Button>}
            {b.stage === "harvested" && <Button icon={SprayCan} onClick={() => setSanit(b)}>Clean tray</Button>}
          </>) : undefined}/>

      <div className="grid gap-5 xl:grid-cols-[1.55fr_1fr]">
        <Card>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-stone-500">{inTray ? "Growing progress" : b.harvest ? "Harvest" : "Stopped early"}</p>
              <p className="mt-1 font-display text-[32px] font-semibold leading-none tracking-tight text-forest-900">{inTray ? `Day ${prog.day} of ${prog.totalDays}` : b.harvest ? `${b.harvest.marketableKg} kg good sprouts` : "Batch stopped"}</p>
              <p className="mt-2 text-xs leading-relaxed text-stone-500">
                {inTray ? (ready ? (b.readyAt ? `Marked ready early on ${fmtDateTime(b.readyAt)}` : `Growing days finished ${fmtDateTime(prog.estHarvest)}`) : `Ready around ${fmtDateTime(prog.estHarvest)} · in ${untilText(new Date(prog.estHarvest).getTime() - now)}`)
            : b.harvest ? `Harvested ${fmtDateTime(b.harvest.at)} · ${b.harvest.rejectedKg} kg thrown out (${b.harvest.reason.toLowerCase()})` : b.closedReason ?? "No reason recorded"}
              </p>
            </div>
            {inTray && <div className="text-right"><p className="tabular text-2xl font-bold text-forest-900">{ready ? 100 : prog.pct}%</p><p className="text-[11px] text-stone-500">of {prog.totalDays} growing days</p></div>}
          </div>
          {b.stage !== "cancelled" && b.stage !== "failed" && <DayBar totalDays={prog.totalDays} elapsedH={readyElapsed ?? prog.elapsedH} finished={!inTray} ready={ready}/>}
          {next && <Callout tone={next.tone} icon={next.icon} title={next.title} className="mt-5">{next.text}</Callout>}
        </Card>
        <Card className="overflow-hidden p-0">
          <div className="relative">
            <img src={PHOTOS[b.photo]} alt={`Sprouts in batch ${b.id}`} className="aspect-[16/8] w-full object-cover"/>
            <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-forest-950/70 to-transparent"/>
            <p className="absolute bottom-3 left-4 right-4 truncate text-xs font-semibold text-white">{chamber?.name ?? b.chamberId} · Tray {b.tray}</p>
          </div>
          <div className="grid grid-cols-2 gap-px bg-line">
            {stats.map(([I, k, val]) => <div key={k} className="flex items-center gap-3 bg-white p-3.5"><ToneIcon icon={I} tone="green" size="sm"/><div className="min-w-0"><p className="text-[11px] text-stone-500">{k}</p><p className="truncate text-sm font-bold text-forest-900">{val}</p></div></div>)}
          </div>
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <WateringCard b={b} inTray={inTray} events={events}/>
        <Card>
          <CardHeader icon={ClipboardCheck} tone="blue" title="Quality check" description={ev ? EVAL_STATUS[ev.status].plain : "Not requested yet"} action={ev && role !== "admin" ? <Button variant="ghost" size="xs" iconRight={ArrowRight} onClick={() => go("evaluations", `?id=${ev.id}`)}>{role === "operator" ? "My evaluations" : "Open"}</Button> : undefined}/>
          {ev ? (<div className="space-y-4">
              <Stepper steps={["Queued", "Claimed", "Rated"]} current={ev.status === "pending" ? 1 : ev.status === "in_progress" ? 2 : 3}/>
              <ul className="space-y-1.5 rounded-2xl bg-canvas p-3 text-xs text-stone-600">
                <li className="flex justify-between gap-3"><span>Requested</span><span className="text-right font-semibold text-forest-900">{fmtDateTime(ev.requestedAt)}</span></li>
                <li className="flex justify-between gap-3"><span>Claimed</span><span className="text-right font-semibold text-forest-900">{ev.status === "pending" ? (ev.evaluatorId ? `Waiting for ${userById(db, ev.evaluatorId)?.name}` : "Open to any evaluator") : `${userById(db, ev.evaluatorId)?.name ?? "Evaluator"}${ev.claimedAt ? ` · ${fmtDateTime(ev.claimedAt)}` : ""}`}</span></li>
                <li className="flex justify-between gap-3"><span>Rated</span><span className="text-right font-semibold text-forest-900">{ev.completedAt ? fmtDateTime(ev.completedAt) : "Not yet"}</span></li>
              </ul>
              {ev.status === "completed" && <EvaluationScores e={ev}/>}
            </div>) : (<div className="rounded-2xl border-2 border-dashed border-line p-5 text-center">
              <p className="text-sm font-semibold text-forest-900">No quality check yet</p>
              <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-stone-500">{canAsk ? "A verified evaluator scores a sample from 1 to 5. The score shows on your store page." : inTray && owner ? "You can ask for one once the tray is ready to harvest." : "This batch wasn't sent for a quality check."}</p>
              {canAsk && <Button size="sm" icon={ClipboardCheck} className="mt-3" onClick={() => setReqEval(b)}>Ask for a quality check</Button>}
            </div>)}
          {!ev && (<ol className="mt-4 grid grid-cols-3 gap-2 text-center" aria-label="How a quality check works">
              {[["Queued", owner ? "You ask for a check" : "The grower asks"], ["Claimed", "An evaluator takes it"], ["Rated", "Scores go on the store"]].map(([t, d], i) => (<li key={t} className="rounded-2xl bg-canvas px-2 py-3">
                  <span className="mx-auto grid h-6 w-6 place-items-center rounded-full bg-white text-[11px] font-bold text-stone-500 ring-1 ring-line">{i + 1}</span>
                  <p className="mt-1.5 text-xs font-semibold text-forest-900">{t}</p>
                  <p className="text-[11px] leading-snug text-stone-500">{d}</p>
                </li>))}
            </ol>)}
        </Card>
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.4fr_1fr]">
        <WaterHistoryCard b={b} events={events} water={water} inTray={inTray}/>
        <NotesCard b={b} owner={owner}/>
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.4fr_1fr]">
        <ConditionsCard b={b} inTray={inTray}/>
        <Card>
          <CardHeader icon={Sprout} title="Batch journey" description="From planting to a closed batch"/>
          <Timeline steps={journey(b, prog, ev, ready, db)}/>
          <ActivityList b={b}/>
        </Card>
      </div>

      <Disclosure>
        <Rows rows={[["Batch code", b.id], ["Seed pack code", <span className="font-mono">{b.seedLot}</span>], ["Recipe", p ? `${p.name} v${p.version} (${p.status})` : "—"], ["Started", fmtDateTime(b.startAt)], ["Water per tray", `${p?.rinseSecondsPerTray ?? 20} s each watering`], ["Chamber", `${chamber?.name ?? b.chamberId} · ${chamber?.esp32Serial ?? ""}`], ["Gateway", chamber?.gateway ?? "—"]]}/>
      </Disclosure>

      <HarvestModal batch={harvest} onClose={() => setHarvest(null)}/>
      <SanitationModal batch={sanit} onClose={() => setSanit(null)}/>
      <RequestEvalModal batch={reqEval} onClose={() => setReqEval(null)}/>
      <CancelBatchModal batch={cancel} onClose={() => setCancel(null)}/>
    </>);
}
/** Day 1 → Day N bar. Day 1 starts with soaking; the last day ends ready to harvest. */
function DayBar({ totalDays, elapsedH, finished, ready }: {
    totalDays: number;
    elapsedH: number;
    finished: boolean;
    ready: boolean;
}) {
    return (<ol className="mt-6 grid gap-1.5" style={{ gridTemplateColumns: `repeat(${totalDays}, minmax(0, 1fr))` }} aria-label="Growing days">
      {Array.from({ length: totalDays }, (_, i) => {
            const fill = finished ? 1 : Math.max(0, Math.min(1, (elapsedH - i * 24) / 24));
            const current = !finished && !ready && fill > 0 && fill < 1;
            const soaking = i === 0 && !finished && elapsedH < 12;
            return (<li key={i} aria-current={current ? "step" : undefined}>
            <span className="relative block h-3 overflow-hidden rounded-full bg-forest-900/[0.07]">
              <span className={cn("absolute inset-y-0 left-0 rounded-full transition-all duration-700", soaking ? "bg-sky-500" : ready ? "bg-amber-500" : "bg-emerald-500")} style={{ width: `${fill * 100}%` }}/>
            </span>
            <span className={cn("mt-2 block text-xs font-bold", current ? "text-forest-900" : fill >= 1 ? "text-emerald-700" : "text-stone-500")}>Day {i + 1}</span>
            <span className="block text-[11px] text-stone-500">{i === 0 ? "Soaking, then sprouting" : i === totalDays - 1 ? "Ready at the end" : "Growing"}</span>
          </li>);
        })}
    </ol>);
}
function WateringCard({ b, inTray, events }: {
    b: Batch;
    inTray: boolean;
    events: IrrigationCycle[];
}) {
    const { db } = useStore();
    const tel = useTelemetry();
    const now = useNow(15000);
    const p = profileById(db, b.profileId);
    const every = p?.rinseEveryH ?? 4;
    const live = b.chamberId === LIVE_CHAMBER;
    const nextAt = nextRinseAt(every, now);
    const last = events[0]?.trays.find((t) => t.batchId === b.id);
    const failed = events.filter((c) => c.trays.find((t) => t.batchId === b.id)?.drainage === "failed").length;
    const busy = live && inTray && !["idle", "completed", "rejected"].includes(tel.cycle.phase);
    const minis: [
        string,
        string,
        string | undefined,
        boolean?
    ][] = [
        [inTray ? "Next watering" : "Watering", inTray ? (busy ? "Watering now" : live && tel.link === "offline" ? "On schedule" : `in ${countdown(nextAt - now)}`) : "Stopped", inTray && !busy ? `at ${fmtTime(new Date(nextAt).toISOString())}` : undefined],
        ["Schedule", `Every ${every} hours`, `${p?.rinseSecondsPerTray ?? 20} s for Tray ${b.tray}`],
        ["Last watered", events[0] ? timeAgo(events[0].at, now) : "Not yet", last ? `${last.deliveredL.toFixed(2)} L · ${last.drainage === "verified" ? "drained" : "didn't drain"}` : undefined],
        ["Drained properly", events.length ? `${events.length - failed} of ${events.length}` : "—", failed ? `${failed} watering${failed === 1 ? "" : "s"} didn't drain` : events.length ? "Every watering drained" : undefined, failed > 0],
    ];
    return (<Card>
      <CardHeader icon={Droplets} tone="blue" title="Auto-watering" description={inTray ? "Runs on its own — no watering by hand" : "Watering stopped when the batch left the tray"} info="The ESP32 controller rinses Tray 1, 2 and 3 in turn on the recipe's schedule. The Raspberry Pi 4B gateway runs the record-keeping loop: it logs every rinse, checks the tray drained and syncs with the cloud."/>
      <div className={cn("mb-4 flex items-center gap-3 rounded-2xl p-3", inTray ? "bg-gradient-to-br from-sky-50 to-white ring-1 ring-sky-100" : "bg-canvas")}>
        <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-xl text-white", inTray ? "bg-sky-600" : "bg-stone-400")}><Cpu className="h-5 w-5"/></span>
        <div className="min-w-0">
          <p className="text-sm font-bold text-forest-900">Auto-watered by RPi 4B loop</p>
          <p className="text-[11px] leading-snug text-stone-500">ESP32 valve for Tray {b.tray} → drainage check → Raspberry Pi 4B log → cloud</p>
        </div>
        {inTray && <Badge tone={live && tel.link === "offline" ? "amber" : "green"} dot className="ml-auto shrink-0">{live && tel.link === "offline" ? "Saving offline" : "Running"}</Badge>}
      </div>
      <div className="grid grid-cols-2 gap-2">
        {minis.map(([k, val, sub, warn]) => <div key={k} className="rounded-2xl bg-white p-3 ring-1 ring-line"><p className="text-[11px] text-stone-500">{k}</p><p className={cn("text-sm font-bold", warn ? "text-amber-700" : "text-forest-900")}>{val}</p>{sub && <p className="truncate text-[11px] text-stone-500">{sub}</p>}</div>)}
      </div>
      {live && inTray && tel.link === "offline" && <Callout tone="amber" className="mt-3">The connection is down. The controller keeps watering on its own and the gateway sends the records when it's back.</Callout>}
    </Card>);
}
function WaterHistoryCard({ b, events, water, inTray }: {
    b: Batch;
    events: IrrigationCycle[];
    water: number;
    inTray: boolean;
}) {
    const [limit, setLimit] = useState(8);
    const days = new Map<string, {
        label: string;
        key: string;
        liters: number;
        cycles: number;
    }>();
    [...events].reverse().forEach((c) => {
        const k = dayKey(c.at);
        const cur = days.get(k) ?? { label: fmtShort(c.at), key: k, liters: 0, cycles: 0 };
        cur.liters = Math.round((cur.liters + (c.trays.find((t) => t.batchId === b.id)?.deliveredL ?? 0)) * 100) / 100;
        cur.cycles += 1;
        days.set(k, cur);
    });
    const series = [...days.values()];
    return (<Card>
      <CardHeader icon={History} tone="blue" title="Watering history" description={`${events.length} watering${events.length === 1 ? "" : "s"} · ${water.toFixed(2)} L for this tray`}/>
      {events.length ? (<>
          <WaterChart data={series} height={170} caption="Rinse water for this batch each day (litres) · sample records"/>
          <ul className="mt-4 divide-y divide-line">
            {events.slice(0, limit).map((c) => {
                const t = c.trays.find((x) => x.batchId === b.id)!;
                return (<li key={c.id} className="flex items-center justify-between gap-3 py-2 text-xs">
                  <span className="min-w-0 text-stone-600"><span className="font-semibold text-forest-900">{fmtDateTime(c.at)}</span> · {c.source === "manual" ? "extra watering" : "scheduled"} · {t.durationS} s</span>
                  <span className="flex shrink-0 items-center gap-2"><span className="tabular font-semibold text-forest-900">{t.deliveredL.toFixed(2)} L</span><Badge tone={t.drainage === "verified" ? "green" : t.drainage === "failed" ? "red" : "gray"}>{t.drainage === "verified" ? "Drained" : t.drainage === "failed" ? "Didn't drain" : "Skipped"}</Badge></span>
                </li>);
            })}
          </ul>
          {events.length > limit && <Button variant="ghost" size="sm" block className="mt-2" onClick={() => setLimit((l) => l + 12)}>Show older ({events.length - limit})</Button>}
        </>) : <EmptyState compact icon={Droplets} title={inTray ? "No waterings yet" : "No waterings recorded"} description={inTray ? "The first one runs at the next scheduled time." : "This batch left the tray before any watering was logged."}/>}
    </Card>);
}
function ConditionsCard({ b, inTray }: {
    b: Batch;
    inTray: boolean;
}) {
    const { db } = useStore();
    const tel = useTelemetry();
    const [k, setK] = useState<Glance>("airTemp");
    const p = profileById(db, b.profileId);
    const live = b.chamberId === LIVE_CHAMBER && inTray;
    const val = tel.reading[k];
    const st = plainStatus(p, k, val);
    const until = b.harvest?.at ?? new Date().toISOString();
    const alerts = db.alerts.filter((a) => a.chamberId === b.chamberId && a.firstAt >= b.startAt && a.firstAt <= until);
    return (<Card>
      <CardHeader icon={Thermometer} tone="cyan" title="Conditions while growing" description={live ? "Live readings · last 24 hours inside the chamber" : "Sensor history for this batch"}/>
      {live ? (<>
          <Segmented size="sm" value={k} onChange={setK} items={GLANCE.map((x) => ({ id: x, label: PLAIN[x].name }))} className="mb-3"/>
          <div className="mb-2 flex flex-wrap items-center gap-2 text-sm"><span className="tabular text-xl font-bold text-forest-900">{val ?? "—"}<span className="ml-1 text-xs font-semibold text-stone-500">{SENSOR_META[k].unit}</span></span><Badge tone={levelTone(st.level)} dot>{st.word}</Badge><span className="text-xs text-stone-500">right now</span></div>
          <TrendChart data={tel.hourly} series={[{ key: k, label: PLAIN[k].name, color: COLORS[k], unit: ` ${SENSOR_META[k].unit}` }]} band={rangeFor(p, k)} xFormat={(t) => fmtTime(new Date(Number(t)).toISOString())} height={190} note="The shaded band is the recipe's good range."/>
        </>) : (<p className="rounded-2xl bg-canvas p-3 text-xs leading-relaxed text-stone-600">{inTray ? "Open Conditions to see recorded readings for this chamber." : "The conditions view shows the available history window. Original batch alerts remain traceable."}</p>)}
      <div className="mt-4 border-t border-line pt-3">
        <p className="mb-2 text-xs font-bold text-forest-900">Alerts during this batch</p>
        {alerts.length ? <ul className="space-y-1.5">{alerts.slice(0, 4).map((a) => <li key={a.id} className="flex items-center justify-between gap-3 text-xs"><span className="flex min-w-0 items-center gap-2"><AlertTriangle className={cn("h-3.5 w-3.5 shrink-0", a.severity === "critical" ? "text-red-600" : "text-amber-600")}/><span className="truncate text-stone-700">{a.title}</span></span><span className="shrink-0 text-stone-500">{a.state === "resolved" ? "Fixed" : a.state === "acknowledged" ? "Being handled" : "Open"} · {fmtShort(a.firstAt)}</span></li>)}</ul> : <p className="text-xs text-stone-500">No alerts while this batch was in the tray.</p>}
      </div>
    </Card>);
}
function NotesCard({ b, owner }: {
    b: Batch;
    owner: boolean;
}) {
    const { db, actions } = useStore();
    const toast = useToast();
    const [text, setText] = useState("");
    const [touched, setTouched] = useState(false);
    const err = text.trim().length < 3 ? "Write at least 3 characters." : "";
    const grower = userById(db, b.operatorId)?.name ?? "Grower";
    const notes = [...(b.operatorNotes ?? []).map((n) => ({ ...n, start: false })), ...(b.notes ? [{ id: "start", at: b.startAt, by: grower, text: b.notes, start: true }] : [])];
    const save = async () => {
        setTouched(true);
        if (err)
            return;
        const r = await actions.addBatchNote(b.id, text);
        if (r.ok) {
            setText("");
            setTouched(false);
            toast({ title: "Note saved", description: "Added to this batch's record." });
        }
        else
            toast({ title: "Note not saved", description: r.error, tone: "error" });
    };
    return (<Card>
      <CardHeader icon={NotebookPen} title="Operator notes" description={owner ? "Your own observations, kept with the batch" : "Written by the grower"} info="Notes help you compare batches later, and give evaluators context when they check a sample."/>
      {owner && (<div className="mb-4">
          <Field label="Add a note" htmlFor="bn-text" error={touched ? err : ""} hint={`${text.length}/300`}><Textarea id="bn-text" value={text} maxLength={300} onChange={(e) => setText(e.target.value)} placeholder="e.g. Roots about 1 cm, smells fresh. Covered a gap that let light in." className="min-h-[76px]" error={touched ? err : ""}/></Field>
          <div className="mt-2 flex justify-end"><Button size="sm" icon={NotebookPen} onClick={save}>Save note</Button></div>
        </div>)}
      {notes.length ? (<ol className="space-y-3 border-l-2 border-line pl-4">
          {notes.map((n) => (<li key={n.id} className="relative">
              <span className={cn("absolute -left-[23px] top-1 h-3 w-3 rounded-full ring-4 ring-white", n.start ? "bg-stone-300" : "bg-emerald-500")}/>
              <p className="text-[13px] leading-relaxed text-forest-900">{n.text}</p>
              <p className="text-[11px] text-stone-500">{n.start ? "When the batch started" : n.by} · {fmtDateTime(n.at)}</p>
            </li>))}
        </ol>) : <p className="text-xs text-stone-500">{owner ? "No notes yet. Jot down what you see each day." : "No notes from the grower."}</p>}
    </Card>);
}
type Step = {
    label: string;
    sub: string;
    done: boolean;
    current?: boolean;
};
function journey(b: Batch, prog: ReturnType<typeof batchProgress>, ev: Evaluation | undefined, ready: boolean, db: DB): Step[] {
    const stopped = b.stage === "cancelled" || b.stage === "failed";
    const inTray = IN_TRAY.includes(b.stage);
    return [
        { label: "Planted", sub: `${fmtDateTime(b.startAt)} · ${b.seedKg ?? "—"} kg seeds`, done: true },
        { label: stopped ? "Stopped early" : "Growing", sub: stopped ? b.closedReason ?? "" : inTray && !ready ? `Day ${prog.day} of ${prog.totalDays} · watered automatically` : `${prog.totalDays} growing days${b.readyAt ? " · marked ready early" : ""}`, done: !inTray || ready, current: inTray && !ready },
        ...(stopped ? [] : [
            { label: "Harvested", sub: b.harvest ? `${b.harvest.marketableKg} kg good · ${b.harvest.rejectedKg} kg thrown out` : ready ? "Ready now — record the harvest" : "Not yet", done: !!b.harvest, current: ready },
            { label: "Quality check", sub: ev?.status === "completed" ? `${ev.rating} / 5 by ${userById(db, ev.evaluatorId)?.name ?? "evaluator"}` : ev ? EVAL_STATUS[ev.status].plain : "Not requested", done: ev?.status === "completed", current: !!ev && ev.status !== "completed" },
            { label: "Cleaned · batch closed", sub: b.sanitation ? fmtDateTime(b.sanitation.at) : b.stage === "harvested" ? "Waiting for the cleaning checklist" : "Not yet", done: !!b.sanitation, current: b.stage === "harvested" },
        ]),
    ];
}
function Timeline({ steps }: {
    steps: Step[];
}) {
    return (<ol className="relative space-y-4">
      <span className="absolute bottom-3 left-[11px] top-3 w-0.5 bg-forest-900/[0.07]"/>
      {steps.map((s) => (<li key={s.label} className="relative flex gap-3">
          <span className={cn("relative grid h-6 w-6 shrink-0 place-items-center rounded-full", s.done ? "bg-emerald-600 text-white" : s.current ? "bg-forest-900 text-sprout-300 ring-4 ring-sprout-200" : "border-2 border-stone-300 bg-white")}>{s.done ? <CheckCircle2 className="h-3.5 w-3.5"/> : s.current ? <Clock className="h-3 w-3"/> : null}</span>
          <span className="min-w-0"><span className={cn("block text-sm font-semibold", s.done || s.current ? "text-forest-900" : "text-stone-500")}>{s.label}</span><span className="block text-xs text-stone-500">{s.sub}</span></span>
        </li>))}
    </ol>);
}
function ActivityList({ b }: {
    b: Batch;
}) {
    const { db } = useStore();
    const history = db.logs.filter((l) => l.target === b.id).slice(0, 6);
    if (!history.length)
        return null;
    return (<div className="mt-5 border-t border-line pt-4">
      <p className="mb-2 flex items-center gap-1.5 text-xs font-bold text-forest-900"><Info className="h-3.5 w-3.5 text-stone-500"/>Recorded activity</p>
      <ul className="space-y-1.5">{history.map((h) => <li key={h.id} className="text-xs leading-snug text-stone-600"><span className="text-stone-500">{fmtDateTime(h.at)}</span> · {h.actor} — {h.action}</li>)}</ul>
    </div>);
}
function CancelBatchModal({ batch, onClose }: {
    batch: Batch | null;
    onClose: () => void;
}) {
    const { actions } = useStore();
    const toast = useToast();
    const [reason, setReason] = useState(CANCEL_REASONS[0]);
    const [note, setNote] = useState("");
    const [touched, setTouched] = useState(false);
    useEffect(() => { setReason(CANCEL_REASONS[0]); setNote(""); setTouched(false); }, [batch]);
    const other = reason === "Other";
    const err = other && note.trim().length < 5 ? "Say briefly why you're stopping it." : "";
    const submit = async () => {
        setTouched(true);
        if (err || !batch)
            return;
        const r = await actions.cancelBatch(batch.id, note.trim() ? `${other ? "" : `${reason} — `}${note.trim()}` : reason);
        toast(r.ok ? { title: "Batch cancelled early", description: `Tray ${batch.tray} is free again. The record is kept.`, tone: "warning" } : { title: "Couldn't cancel the batch", description: r.error, tone: "error" });
        if (r.ok)
            onClose();
    };
    return (<Modal open={!!batch} onClose={onClose} icon={Ban} iconTone="red" title={`Cancel batch ${batch?.id ?? ""} early?`} description="The batch closes as stopped and stays in your records. The tray becomes free for a new batch." footer={<><Button variant="outline" size="sm" onClick={onClose}>Keep growing</Button><Button variant="danger" size="sm" onClick={submit}>Cancel batch</Button></>}>
      <div className="space-y-4">
        <Field label="Why are you stopping it?" htmlFor="cb-r" required><Select id="cb-r" value={reason} onChange={(e) => setReason(e.target.value)}>{CANCEL_REASONS.map((r) => <option key={r}>{r}</option>)}</Select></Field>
        <Field label="Details" htmlFor="cb-n" optional={!other} required={other} error={touched ? err : ""}><Textarea id="cb-n" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Sour smell from the middle of the tray on day 2." error={touched ? err : ""}/></Field>
        <Callout tone="gray">Wash the tray and nozzles before you start a new batch on it.</Callout>
      </div>
    </Modal>);
}
