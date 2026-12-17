import { useState } from "react";
import { Activity, ArrowRight, BadgeCheck, Bell, ClipboardCheck, Cpu, Droplets, Eye, Flag, Hand, KeyRound, LifeBuoy, ListChecks, Microscope, Play, PlugZap, Scale, Settings, ShieldCheck, Sparkles, SprayCan, Sprout, Star, Store, Users, Waves, type LucideIcon, } from "lucide-react";
import { PLAIN, ROLE_LABEL, SENSOR_META, STAGE_META, batchProgress, fmtDateTime, plainStatus, timeAgo, type Batch, type SensorKey, type Tray } from "../../lib/core";
import { useNow } from "../../lib/hooks";
import { approvedProfile, chamberFor, dailyWater, operatorRating, profileById, traysOf, useStore, userById } from "../../lib/store";
import { useTelemetry } from "../../lib/telemetry";
import { Avatar, Badge, Button, Callout, Card, CardHeader, EmptyState, InfoTip, Metric, PHOTOS, PageHeader, Pipeline, SproutRating, StatusDot, ToneIcon, cn, levelTone, useToast, type Tone } from "../../components/kit";
import { DonutChart, WaterChart } from "../../components/charts";
import { ChamberTwin } from "../../components/chamber";
import { EvaluatorTrendStrip, GrowerTrendStrip, PlatformTrendStrip } from "../../components/trends";
import { useWorkspace } from "../Workspace";
import { AVAIL } from "../../public/Products";
import { ConditionDrawer, HarvestModal, RequestEvalModal, SanitationModal, StartBatchModal, TankDrawer, countdown } from "../parts";
import { nextRinseAt } from "../../lib/telemetry";
export const greeting = () => { const h = (new Date().getUTCHours() + 8) % 24; return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening"; };
const AUDIT_LABELS: Record<string, string> = {
    reviewApplication: "reviewed an application",
    applyForRole: "submitted an application",
    irrigation_actuator_control: "updated watering control",
    insert: "created a record",
    update: "updated a record",
    delete: "removed a record",
};
function formatAuditAction(raw: string) {
    const clean = (raw || "").trim();
    if (!clean) return "recorded an action";
    if (AUDIT_LABELS[clean]) return AUDIT_LABELS[clean];
    if (/^[a-z0-9_]+$/i.test(clean) && (clean.includes("_") || /[a-z][A-Z]/.test(clean))) {
        return clean.replace(/_/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
    }
    return clean.charAt(0).toLowerCase() + clean.slice(1);
}
const firstName = (n?: string) => (n ?? "").replace(/^(Dr\.|Engr\.)\s*/, "").split(" ")[0];
interface Task {
    icon: LucideIcon;
    tone: Tone;
    title: string;
    sub: string;
    cta: string;
    run: () => void;
}
function TodoList({ tasks, emptyText }: {
    tasks: Task[];
    emptyText: string;
}) {
    if (!tasks.length)
        return <EmptyState compact icon={BadgeCheck} title="Nothing needs you right now" description={emptyText}/>;
    return (<ul className="space-y-2">
      {tasks.slice(0, 5).map((t, i) => (<li key={i} className="flex items-center gap-3 rounded-2xl border border-line bg-white p-3">
          <ToneIcon icon={t.icon} tone={t.tone} size="sm"/>
          <div className="min-w-0 flex-1"><p className="text-sm font-semibold leading-snug text-forest-900">{t.title}</p><p className="truncate text-xs text-stone-500">{t.sub}</p></div>
          <Button size="xs" variant={i === 0 ? "primary" : "outline"} onClick={t.run}>{t.cta}</Button>
        </li>))}
      {tasks.length > 5 && <li className="px-1 text-xs text-stone-500">+{tasks.length - 5} more</li>}
    </ul>);
}
/* ---------------- Grower (operator) ---------------- */
const GLANCE: SensorKey[] = ["airTemp", "humidity", "waterTemp", "light"];
export function OperatorOverview() {
    const { go, guide } = useWorkspace();
    const { db, me, actions } = useStore();
    const tel = useTelemetry();
    const toast = useToast();
    const now = useNow(30000);
    const ch = chamberFor(db, me?.id);
    const p = approvedProfile(db);
    const [start, setStart] = useState<{
        tray?: Tray;
    } | null>(null);
    const [sanit, setSanit] = useState<Batch | null>(null);
    const [harvest, setHarvest] = useState<Batch | null>(null);
    const [reqEval, setReqEval] = useState<Batch | null>(null);
    const [tank, setTank] = useState<"freshTank" | "wasteTank" | null>(null);
    const [cond, setCond] = useState<SensorKey | null>(null);
    const trays = traysOf(db, ch?.id);
    const water = dailyWater(db, ch?.id);
    const alerts = db.alerts.filter((a) => a.chamberId === ch?.id && a.state !== "resolved");
    const rating = operatorRating(db, me!.id);
    const stageOf = (b: Batch) => batchProgress(b, profileById(db, b.profileId)).stage;
    const ready = trays.filter((t) => t.batch && t.state === "occupied" && stageOf(t.batch) === "ready");
    const growing = trays.filter((t) => t.batch && t.state === "occupied" && stageOf(t.batch) !== "ready");
    const listing = db.listings.find((l) => l.operatorId === me?.id);
    const snap = ch ? tel.snapshotFor(ch.id) : null;
    const openEvals = db.evaluations.filter((e) => e.operatorId === me?.id && e.status !== "completed");
    const canAsk = db.batches.filter((b) => b.operatorId === me?.id && (stageOf(b) === "ready" || b.stage === "harvested" || b.stage === "closed") && !b.evaluation);
    const fresh = plainStatus(p, "freshTank", tel.reading.freshTank), waste = plainStatus(p, "wasteTank", tel.reading.wasteTank);
    const next = nextRinseAt(p?.rinseEveryH ?? 4, now);
    const tasks: Task[] = [
        ...alerts.filter((a) => a.state === "active" && a.severity === "critical").map((a) => ({ icon: Bell, tone: "red" as Tone, title: a.title, sub: "Urgent · needs action now", cta: "See alert", run: () => go("alerts") })),
        ...(fresh.level !== "good" && fresh.level !== "none" ? [{ icon: Droplets, tone: (fresh.level === "act" ? "red" : "amber") as Tone, title: fresh.level === "act" ? "Clean water is low — refill needed" : "Clean water is getting low", sub: `${tel.reading.freshTank}% left · refill the top tank`, cta: "Refill", run: () => setTank("freshTank") }] : []),
        ...(waste.level !== "good" && waste.level !== "none" ? [{ icon: Waves, tone: (waste.level === "act" ? "red" : "amber") as Tone, title: waste.level === "act" ? "Used-water tank is high — empty it" : "Used-water tank is almost full", sub: `${tel.reading.wasteTank}% full · empty the bottom tank`, cta: "Empty", run: () => setTank("wasteTank") }] : []),
        ...ready.map((t) => ({ icon: Scale, tone: "amber" as Tone, title: `Tray ${t.tray} is ready to harvest`, sub: `Batch ${t.batch!.id} · weigh the good sprouts`, cta: "Harvest", run: () => setHarvest(t.batch!) })),
        ...trays.filter((t) => t.state === "turnaround").map((t) => ({ icon: SprayCan, tone: "violet" as Tone, title: `Clean Tray ${t.tray}`, sub: "So you can start a new batch on it", cta: "Clean", run: () => setSanit(t.batch!) })),
        ...alerts.filter((a) => a.state === "active" && a.severity !== "critical").map((a) => ({ icon: Bell, tone: "amber" as Tone, title: a.title, sub: "Say “I'm on it” or mark it fixed", cta: "See alert", run: () => go("alerts") })),
        ...canAsk.slice(0, 1).map((b) => ({ icon: ClipboardCheck, tone: "blue" as Tone, title: `Ask for a quality check on batch ${b.id}`, sub: "A rating helps buyers trust your sprouts", cta: "Ask", run: () => setReqEval(b) })),
        ...trays.filter((t) => t.state === "available").map((t) => ({ icon: Play, tone: "green" as Tone, title: `Tray ${t.tray} is empty`, sub: "Start a new batch when you're ready", cta: "Start", run: () => setStart({ tray: t.tray }) })),
        ...(listing && listing.availability === "sold_out" && trays.some((t) => t.state === "turnaround") ? [{ icon: Store, tone: "blue" as Tone, title: "Your store still says Sold out", sub: "Update your stock after harvesting", cta: "Update", run: () => go("listing") }] : []),
    ];
    const needs = tasks.filter((t) => t.tone === "red" || t.tone === "amber").length;
    return (<div className="space-y-6">
      {ch && !ch.paired && (<Callout tone="green" icon={PlugZap} title="Connect your chamber" action={<Button size="sm" onClick={async () => { const r = await actions.pairChamber(ch.id); if (r.ok)
            toast({ title: "Chamber connected", description: "Live readings will appear in a moment." }); }}>Connect now</Button>}>
          The administrator approved controller {ch.esp32Serial}. Connecting links it to your account so you can see your trays here.
        </Callout>)}
      <PageHeader display guide={guide} eyebrow={[me?.org, me?.serialId].filter(Boolean).length ? <Badge tone="lime" dot>{[me?.org, me?.serialId].filter(Boolean).join(" · ")}</Badge> : undefined} title={`${greeting()}, ${firstName(me?.name)}`} description={needs ? `${needs} thing${needs === 1 ? "" : "s"} need${needs === 1 ? "s" : ""} your attention today. Everything else is running on its own.` : "Check your chamber, upcoming work and recorded conditions below."} actions={ready[0] ? <Button icon={Scale} onClick={() => setHarvest(ready[0].batch!)}>Harvest Tray {ready[0].tray}</Button> : trays.some((t) => t.state === "available") ? <Button icon={Play} onClick={() => setStart({})}>Start a batch</Button> : undefined}/>

      <div className="grid gap-5 xl:grid-cols-[1.25fr_1fr]">
        <Card className="p-0">
          <div className="flex flex-wrap items-center justify-between gap-2 px-5 pb-3 pt-5">
            <div><h2 className="flex items-center gap-1.5 text-base font-bold text-forest-900">Your chamber<InfoTip title="This picture is your machine">Clean water on top, Trays 3·2·1 in the middle, used water at the bottom — just like the real chamber. Tap any part for details.</InfoTip></h2><p className="text-xs text-stone-500">{ch?.name ?? "No chamber"} · tap a tray or tank</p></div>
            <span className="flex items-center gap-1.5 rounded-full bg-canvas px-3 py-1 text-[11px] font-semibold text-stone-600"><StatusDot tone={snap?.state === "live" ? "green" : snap?.state === "stale" ? "amber" : "gray"} pulse={snap?.state === "live"}/>{snap?.state === "live" ? "Live" : snap?.state === "stale" ? "Signal delayed" : "Offline"}</span>
          </div>
          <div className="px-3 pb-3">
            <ChamberTwin chamberId={ch?.id} onTray={(t) => (t.batch ? go(`batches/${t.batch.id}`) : setStart({ tray: t.tray }))} onTank={setTank} onStatus={() => go("devices")} footer={<div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-white/[0.06] px-3.5 py-2.5 text-white ring-1 ring-white/10"><span className="flex items-center gap-2 text-xs"><Droplets className="h-4 w-4 text-sky-300"/>{tel.cycle.phase !== "idle" && tel.cycle.phase !== "completed" && tel.cycle.phase !== "rejected" ? "Watering now…" : <>Next watering <b className="font-semibold text-sprout-300">{countdown(next - now)}</b></>}</span><button onClick={() => go("irrigation")} className="flex items-center gap-1 text-xs font-semibold text-forest-100 hover:text-white">Watering<ArrowRight className="h-3.5 w-3.5"/></button></div>}/>
          </div>
        </Card>
        <div className="space-y-5">
          <Card>
            <CardHeader icon={ListChecks} title="To-do today" description="What needs your hands, most urgent first" info="This list is made from your trays, water tanks, alerts and store. It updates by itself."/>
            <TodoList tasks={tasks} emptyText="No recorded alerts need action. Check your controller for watering status."/>
          </Card>
          <Card>
            <CardHeader icon={Activity} title="Conditions at a glance" description="Tap one for the last 24 hours" action={<Button variant="ghost" size="xs" iconRight={ArrowRight} onClick={() => go("readings")}>All</Button>}/>
            <div className="divide-y divide-line">
              {GLANCE.map((k) => {
            const val = snap?.reading[k] ?? null;
            const st = plainStatus(p, k, val);
            const m = SENSOR_META[k];
            return (<button key={k} onClick={() => setCond(k)} className="flex w-full items-center gap-2 py-2.5 text-left transition hover:bg-canvas/60 sm:gap-3">
                    <span className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-xl", m.tint)}><m.icon className="h-4 w-4"/></span>
                    <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-forest-900">{PLAIN[k].name}</span><span className="block truncate text-[11px] text-stone-500">{PLAIN[k].best}</span></span>
                    <span className="tabular shrink-0 text-sm font-bold text-forest-900">{val ?? "—"}<span className="ml-0.5 text-[11px] font-medium text-stone-500">{m.unit}</span></span>
                    <Badge tone={levelTone(st.level)} dot className="shrink-0 justify-center sm:w-[92px]">{st.word}</Badge>
                  </button>);
        })}
            </div>
          </Card>
        </div>
      </div>

      <section>
        <div className="mb-3 flex items-end justify-between gap-2"><div><h2 className="flex items-center gap-1.5 text-base font-bold text-forest-900">Your sprouts' journey<InfoTip>How your work moves through SproutSync: from growing trays, to a quality check by an evaluator, to your store where buyers find you.</InfoTip></h2><p className="text-xs text-stone-500">From tray to buyer — tap a step</p></div></div>
        <Pipeline steps={[
            { label: "Growing", value: `${growing.length} tray${growing.length === 1 ? "" : "s"}`, hint: growing[0]?.batch ? `Next ready ${fmtDateTime(batchProgress(growing[0].batch, profileById(db, growing[0].batch.profileId)).estHarvest)}` : "Start a batch to begin", icon: Sprout, tone: "green", onClick: () => go("batches") },
            { label: "Ready to harvest", value: ready.length ? `${ready.length} tray${ready.length === 1 ? "" : "s"}` : "None yet", hint: ready.length ? "Harvest and weigh them" : "We'll tell you when", icon: Scale, tone: "amber", onClick: () => go("batches") },
            { label: "Quality check", value: openEvals.length ? `${openEvals.length} waiting` : rating.avg ? `${rating.avg.toFixed(1)} / 5` : "Not rated", hint: openEvals.length ? "An evaluator will rate it" : `${rating.count} batch${rating.count === 1 ? "" : "es"} rated`, icon: ClipboardCheck, tone: "blue", onClick: () => go("evaluations"), info: "Verified evaluators score a sample of your sprouts from 1 to 5. The average is shown on your store." },
            { label: "In your store", value: listing ? AVAIL[listing.availability].label : "No store", hint: listing ? `₱${listing.pricePerKg}/kg · ${listing.visible ? "buyers can see it" : "hidden"}` : "", icon: Store, tone: "violet", onClick: () => go("listing") },
        ]}/>
      </section>

      <section>
        <div className="mb-3"><h2 className="flex items-center gap-1.5 text-base font-bold text-forest-900">How you're doing<InfoTip>Small trends from your own records: kilos per harvest, how much you threw out, your quality rating and how often buyers open your store.</InfoTip></h2><p className="text-xs text-stone-500">Your harvests and store over time · tap a card for details</p></div>
        <GrowerTrendStrip operatorId={me!.id} onOpen={(p) => go(p)}/>
      </section>

      <div className="grid gap-5 xl:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardHeader icon={Droplets} tone="blue" title="Water used this week" description={`${water.total} litres over 7 days · ${water.todayCycles} waterings today`} action={<Button variant="ghost" size="xs" iconRight={ArrowRight} onClick={() => go("irrigation")}>Watering</Button>} info="Every watering is measured. Comparing water used with what you harvest shows how efficient your batches are."/>
          <WaterChart data={water.series} height={200}/>
        </Card>
        <Card>
          <CardHeader icon={Store} tone="violet" title="My store" description="What buyers see in the directory" action={<Button variant="ghost" size="xs" iconRight={ArrowRight} onClick={() => go("listing")}>Edit</Button>}/>
          {listing && (<div className="overflow-hidden rounded-2xl border border-line">
              <div className="relative h-28"><img src={PHOTOS[listing.photo]} alt="" className="h-full w-full object-cover"/><div className="absolute left-3 top-3"><Badge tone={AVAIL[listing.availability].tone} dot className="bg-white/95">{AVAIL[listing.availability].label}</Badge></div></div>
              <div className="p-4"><p className="font-bold text-forest-900">{listing.storeName}</p><div className="mt-1 flex items-center justify-between gap-2"><SproutRating value={rating.avg} count={rating.count} size={13}/><span className="text-sm font-bold text-forest-900">₱{listing.pricePerKg}/kg</span></div><p className="mt-2 flex items-center gap-1 text-[11px] text-stone-500"><Eye className="h-3.5 w-3.5"/>{listing.visible && listing.moderation !== "hidden" ? "Visible to buyers" : "Hidden from buyers"} · updated {timeAgo(listing.updatedAt)}</p></div>
            </div>)}
        </Card>
      </div>

      <StartBatchModal open={!!start} tray={start?.tray} onClose={() => setStart(null)}/>
      <SanitationModal batch={sanit} onClose={() => setSanit(null)}/>
      <HarvestModal batch={harvest} onClose={() => setHarvest(null)}/>
      <RequestEvalModal batch={reqEval} onClose={() => setReqEval(null)}/>
      <TankDrawer k={tank} onClose={() => setTank(null)}/>
      <ConditionDrawer k={cond} chamberId={ch?.id} onClose={() => setCond(null)}/>
    </div>);
}
/* ---------------- Evaluator ---------------- */
export function EvaluatorOverview() {
    const { go, guide } = useWorkspace();
    const { db, me } = useStore();
    const pending = db.evaluations.filter((e) => e.status === "pending" && (!e.evaluatorId || e.evaluatorId === me?.id)).sort((a, b) => a.requestedAt.localeCompare(b.requestedAt));
    const mine = db.evaluations.filter((e) => e.evaluatorId === me?.id);
    const checking = mine.filter((e) => e.status === "in_progress");
    const done = mine.filter((e) => e.status === "completed").sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? ""));
    const avg = done.length ? done.reduce((a, e) => a + (e.rating ?? 0), 0) / done.length : null;
    const growers = db.users.filter((u) => u.role === "operator" && u.status === "active").map((u) => ({ u, r: operatorRating(db, u.id) })).sort((a, b) => (b.r.avg ?? 0) - (a.r.avg ?? 0));
    const nextUp = checking[0] ?? pending[0];
    const nb = nextUp ? db.batches.find((b) => b.id === nextUp.batchId) : undefined;
    const nop = nextUp ? userById(db, nextUp.operatorId) : undefined;
    const steps: [
        LucideIcon,
        string,
        string
    ][] = [[Hand, "Take the request", "So other evaluators know it's yours"], [Microscope, "Look at the sample", "Colour, length, smell and crunch"], [Star, "Score 1 to 5", "Four qualities plus an overall rating"], [Store, "Rating goes live", "It appears on the grower's store page"]];
    return (<div className="space-y-6">
      <PageHeader display guide={guide} eyebrow={[me?.org, me?.serialId].filter(Boolean).length ? <Badge tone="blue" dot>{[me?.org, me?.serialId].filter(Boolean).join(" · ")}</Badge> : undefined} title={`${greeting()}, ${firstName(me?.name)}`} description={pending.length ? `You have ${pending.length} new quality-check request${pending.length === 1 ? "" : "s"} waiting.` : checking.length ? `You're in the middle of ${checking.length} check${checking.length === 1 ? "" : "s"}.` : "No requests are waiting. We'll notify you when a grower asks."} actions={<Button icon={ClipboardCheck} onClick={() => go("evaluations")}>Open check requests</Button>}/>

      <Pipeline steps={[
            { label: "New requests", value: pending.length, hint: "Waiting for an evaluator", icon: Bell, tone: "amber", onClick: () => go("evaluations") },
            { label: "You're checking", value: checking.length, hint: "Started by you", icon: Microscope, tone: "blue", onClick: () => go("evaluations") },
            { label: "Rated by you", value: done.length, hint: avg ? `Your average: ${avg.toFixed(1)} / 5` : "None yet", icon: BadgeCheck, tone: "green", onClick: () => go("evaluations") },
            { label: "Shown to buyers", value: `${growers.filter((g) => g.r.count).length} growers`, hint: "Ratings on store pages", icon: Store, tone: "violet", onClick: () => go("producers"), info: "Every finished check updates the grower's average rating on their public store page." },
        ]}/>

      <section>
        <div className="mb-3"><h2 className="text-base font-bold text-forest-900">Your checks over time</h2><p className="text-xs text-stone-500">Average scores, throughput and time to rate, week by week</p></div>
        <EvaluatorTrendStrip evaluatorId={me!.id} onOpen={() => go("evaluations")}/>
      </section>

      <div className="grid gap-5 xl:grid-cols-[1.3fr_1fr]">
        <div className="space-y-5">
          <Card className="overflow-hidden p-0">
            <div className="px-5 pt-5"><CardHeader icon={Sparkles} tone="blue" title="Next up" description={nextUp ? (nextUp.status === "in_progress" ? "You started this one" : "The oldest request waiting") : undefined}/></div>
            {nextUp && nb ? (<div className="grid gap-0 sm:grid-cols-[220px_1fr]">
                <img src={PHOTOS[nb.photo]} alt="" className="h-48 w-full object-cover sm:h-full"/>
                <div className="p-5">
                  <Badge tone={nextUp.status === "in_progress" ? "blue" : "amber"} dot>{nextUp.status === "in_progress" ? "Checking" : "New request"}</Badge>
                  <p className="mt-2 text-xl font-bold text-forest-900">{nop?.org}</p>
                  <p className="text-sm text-stone-500">Batch {nb.id} · Tray {nb.tray} · {nop?.city} · asked {timeAgo(nextUp.requestedAt)}</p>
                  {nextUp.notes && <p className="mt-3 rounded-2xl bg-canvas p-3 text-xs text-stone-600">“{nextUp.notes}”</p>}
                  <div className="mt-4 flex flex-wrap gap-2"><Button icon={ClipboardCheck} onClick={() => go("evaluations", `?id=${nextUp.id}`)}>{nextUp.status === "in_progress" ? "Continue check" : "Take this request"}</Button><Button variant="outline" onClick={() => go(`batches/${nb.id}`)}>See batch</Button></div>
                </div>
              </div>) : <div className="px-5 pb-5"><EmptyState compact icon={BadgeCheck} title="You're all caught up" description="New requests from growers will appear here."/></div>}
          </Card>
          <Card>
            <CardHeader icon={BadgeCheck} title="Your recent ratings" action={<Button variant="ghost" size="xs" iconRight={ArrowRight} onClick={() => go("evaluations")}>All</Button>}/>
            {done.length ? <ul className="divide-y divide-line">{done.slice(0, 5).map((e) => <li key={e.id} className="flex items-center justify-between gap-3 py-2.5"><span className="min-w-0"><span className="block truncate text-sm font-semibold text-forest-900">{userById(db, e.operatorId)?.org}</span><span className="block text-xs text-stone-500">Batch {e.batchId} · {e.completedAt && fmtDateTime(e.completedAt)}</span></span><SproutRating value={e.rating ?? null} size={13}/></li>)}</ul> : <EmptyState compact title="No ratings yet"/>}
          </Card>
        </div>
        <div className="space-y-5">
          <Card>
            <CardHeader icon={ListChecks} title="How a quality check works"/>
            <ol className="space-y-3">{steps.map(([I, t, d], i) => <li key={t} className="flex items-center gap-3"><span className="relative"><ToneIcon icon={I} tone="blue" size="sm"/><span className="absolute -right-1 -top-1 grid h-4 w-4 place-items-center rounded-full bg-forest-900 text-[9px] font-bold text-sprout-300">{i + 1}</span></span><span><span className="block text-sm font-semibold text-forest-900">{t}</span><span className="block text-xs text-stone-500">{d}</span></span></li>)}</ol>
          </Card>
          <Card>
            <CardHeader icon={Star} tone="amber" title="Growers by rating" description="Average of finished checks" action={<Button variant="ghost" size="xs" onClick={() => go("producers")}>Growers</Button>}/>
            <ol className="space-y-1.5">{growers.map(({ u, r }, i) => {
              const displayName = u.org || u.name || u.serialId;
              const subText = [u.org ? u.name : "", u.city].filter(Boolean).join(" · ");
              return (
                <li key={u.id} className="flex flex-col gap-1.5 rounded-2xl px-2 py-2 hover:bg-canvas sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                  <span className="flex min-w-0 items-center gap-2.5">
                    <span className="w-5 shrink-0 text-center text-xs font-bold text-stone-500">{i + 1}</span>
                    <Avatar name={displayName} size={30}/>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold text-forest-900">{displayName}</span>
                      {subText && <span className="block truncate text-[11px] text-stone-500">{subText}</span>}
                    </span>
                  </span>
                  <div className="shrink-0 pl-[60px] sm:pl-0">
                    <SproutRating value={r.avg} count={r.count} size={12}/>
                  </div>
                </li>
              );
            })}</ol>
          </Card>
        </div>
      </div>
    </div>);
}
/* ---------------- Administrator ---------------- */
export function AdminOverview() {
    const { go, guide } = useWorkspace();
    const { db, me } = useStore();
    const tel = useTelemetry();
    useNow(5000);
    const pendingApps = db.applications.filter((a) => a.status === "pending");
    const ops = db.users.filter((u) => u.role === "operator");
    const evals = db.users.filter((u) => u.role === "evaluator");
    const openReports = db.reports.filter((r) => r.status === "open");
    const activeAlerts = db.alerts.filter((a) => a.state !== "resolved");
    const names = db.nameRequests.filter((n) => n.status === "pending");
    const tickets = db.tickets.filter((t) => t.status === "open");
    const draft = db.profiles.find((p) => p.status === "draft");
    const chambers = db.chambers.map((c) => ({ c, snap: tel.snapshotFor(c.id) }));
    const online = chambers.filter((x) => x.snap.state === "live").length;
    const stages = Object.entries(db.batches.reduce<Record<string, number>>((a, b) => { const st = batchProgress(b, profileById(db, b.profileId)).stage; a[st] = (a[st] ?? 0) + 1; return a; }, {}));
    const colors: Record<string, string> = { growing: "#10B981", soaking: "#3B82F6", ready: "#F59E0B", harvested: "#8B5CF6", closed: "#A8A29E", cancelled: "#EF4444", scheduled: "#D6D3D1", failed: "#DC2626" };
    const decisions: {
        icon: LucideIcon;
        tone: Tone;
        title: string;
        sub: string;
        cta: string;
        page: string;
    }[] = [
        ...pendingApps.map((a) => { const u = userById(db, a.userId)!; return { icon: a.role === "operator" ? ShieldCheck : Microscope, tone: "amber" as Tone, title: `${u.name} wants to join as ${a.role === "operator" ? "a grower" : "an evaluator"}`, sub: `${a.org} · ${a.proof} · ${timeAgo(a.submittedAt)}`, cta: "Review", page: a.role === "operator" ? "verification" : "accreditation" }; }),
        ...openReports.map((r) => ({ icon: Flag, tone: "red" as Tone, title: `Buyer report: ${userById(db, r.operatorId)?.org}`, sub: `${r.reason} · ${timeAgo(r.createdAt)}`, cta: "Moderate", page: "moderation" })),
        ...tickets.filter((t) => t.kind === "appeal").map((t) => ({ icon: Flag, tone: "red" as Tone, title: `Appeal from ${userById(db, t.userId)?.org}`, sub: `${t.appealType === "fixed" ? "Says the listing is fixed" : "Disagrees with the decision"} · ${timeAgo(t.at)}`, cta: "Decide", page: `support?id=${t.id}` })),
        ...names.map((n) => ({ icon: KeyRound, tone: "violet" as Tone, title: `Name correction: ${n.current} → ${n.requested}`, sub: n.reason, cta: "Decide", page: "accounts" })),
        ...(draft ? [{ icon: Settings, tone: "blue" as Tone, title: `Draft recipe v${draft.version} waiting for approval`, sub: draft.note, cta: "Open", page: "config" }] : []),
        ...tickets.filter((t) => t.kind === "support").map((t) => ({ icon: LifeBuoy, tone: "gray" as Tone, title: `Support: ${t.subject}`, sub: `${userById(db, t.userId)?.name} · ${timeAgo(t.at)}`, cta: "Reply", page: `support?id=${t.id}` })),
    ];
    const approvalsPage = pendingApps.some((a) => a.role === "operator") || !pendingApps.length ? "verification" : "accreditation";
    return (<div className="space-y-6">
      <PageHeader display guide={guide} eyebrow={<Badge tone="amber" dot>Administrator · {me?.serialId ?? "ADMIN"}</Badge>} title="Network overview" description="Approvals, buyer reports and the health of every chamber. Administrators manage people and settings — they never run batches or override safety stops." actions={<Button icon={ShieldCheck} onClick={() => go(approvalsPage)}>Review approvals{pendingApps.length ? ` (${pendingApps.length})` : ""}</Button>}/>
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 xl:grid-cols-6">
        <Metric label="Active growers" value={ops.filter((u) => u.status === "active").length} icon={Sprout} onClick={() => go("accounts")}/>
        <Metric label="Evaluators" value={evals.filter((u) => u.status === "active").length} icon={BadgeCheck} tone="blue" onClick={() => go("accounts")}/>
        <Metric label="Waiting approval" value={pendingApps.length} icon={ShieldCheck} tone="amber" hint={`${pendingApps.filter((a) => a.role === "operator").length} grower · ${pendingApps.filter((a) => a.role === "evaluator").length} evaluator`} onClick={() => go(approvalsPage)}/>
        <Metric label="Buyer reports" value={openReports.length} icon={Flag} tone="red" onClick={() => go("moderation")}/>
        <Metric label="Chambers online" value={`${online}/${db.chambers.length}`} icon={Cpu} tone="cyan" onClick={() => go("chambers")} info="Chambers that sent a reading in the last 15 minutes."/>
        <Metric label="Open alerts" value={activeAlerts.length} icon={Bell} tone={activeAlerts.some((a) => a.severity === "critical") ? "red" : "amber"} onClick={() => go("alerts")}/>
      </div>
      <div className="grid gap-5 xl:grid-cols-[1.35fr_1fr]">
        <Card>
          <CardHeader icon={ListChecks} tone="amber" title="Needs your decision" description={`${decisions.length} item${decisions.length === 1 ? "" : "s"} across approvals, reports, accounts and settings`}/>
          {decisions.length ? <ul className="space-y-2">{decisions.slice(0, 7).map((d, i) => <li key={i} className="flex items-center gap-3 rounded-2xl border border-line p-3"><ToneIcon icon={d.icon} tone={d.tone} size="sm"/><div className="min-w-0 flex-1"><p className="line-clamp-2 text-sm font-semibold leading-snug text-forest-900">{d.title}</p><p className="truncate text-xs text-stone-500">{d.sub}</p></div><Button size="xs" className="shrink-0" variant={i === 0 ? "primary" : "outline"} onClick={() => go(d.page)}>{d.cta}</Button></li>)}</ul> : <EmptyState compact icon={BadgeCheck} title="Nothing waiting" description="New applications and reports will appear here."/>}
        </Card>
        <Card>
          <CardHeader icon={Users} title="Batches by stage" description="Across every chamber" action={<Button variant="ghost" size="xs" onClick={() => go("batches")}>Batches</Button>}/>
          <DonutChart data={stages.map(([k, val]) => ({ name: STAGE_META[k as keyof typeof STAGE_META].label, value: val, color: colors[k] ?? "#A8A29E" }))} center={<span><span className="tabular block text-2xl font-bold text-forest-900">{db.batches.length}</span><span className="text-[10px] text-stone-500">batches</span></span>}/>
        </Card>
      </div>
      <section>
        <div className="mb-3"><h2 className="text-base font-bold text-forest-900">Platform trends</h2><p className="text-xs text-stone-500">Active growers, evaluation turnaround and buyer traffic</p></div>
        <PlatformTrendStrip onOpen={(p) => go(p)}/>
      </section>
      <section>
        <div className="mb-3 flex items-end justify-between"><div><h2 className="text-base font-bold text-forest-900">Chamber network</h2><p className="text-xs text-stone-500">Live status of every registered chamber</p></div><Button variant="ghost" size="xs" iconRight={ArrowRight} onClick={() => go("chambers")}>Registry</Button></div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {chambers.map(({ c, snap }) => {
            const open = db.alerts.filter((a) => a.chamberId === c.id && a.state !== "resolved").length;
            return (<Card key={c.id} onClick={() => go("chambers")} className="p-4">
                <div className="flex items-center justify-between gap-2"><Badge tone={snap.state === "live" ? "green" : snap.state === "stale" ? "amber" : "gray"} dot>{!c.paired ? "Not paired" : snap.state === "live" ? "Online" : snap.state === "stale" ? "Delayed" : "Offline"}</Badge>{open > 0 && <Badge tone="red">{open} alert{open === 1 ? "" : "s"}</Badge>}</div>
                <p className="mt-3 font-bold text-forest-900">{c.name}</p>
                <p className="text-xs text-stone-500">{[userById(db, c.operatorId)?.org || userById(db, c.operatorId)?.name, c.location].filter(Boolean).join(" · ") || "Unassigned"}</p>
                <div className="mt-3 grid grid-cols-3 gap-1.5 text-center">{(["airTemp", "humidity", "freshTank"] as SensorKey[]).map((k) => <div key={k} className="rounded-xl bg-canvas py-1.5"><p className="tabular text-xs font-bold text-forest-900">{snap.reading[k] ?? "—"}<span className="text-[9px] text-stone-500">{SENSOR_META[k].unit}</span></p><p className="text-[9px] text-stone-500">{PLAIN[k].name}</p></div>)}</div>
                <p className="mt-2 text-[11px] text-stone-500">Last reading {snap.lastAt ? timeAgo(new Date(snap.lastAt).toISOString()) : "—"}</p>
              </Card>);
        })}
        </div>
      </section>
      <Card>
        <CardHeader icon={Activity} title="Recent activity" description="From the audit trail" action={<Button variant="ghost" size="xs" iconRight={ArrowRight} onClick={() => go("audit")}>Audit trail</Button>}/>
        <ul className="grid gap-x-6 gap-y-2 md:grid-cols-2">{db.logs.filter((l) => l.kind === "audit").slice(0, 8).map((l) => {
          const actionText = formatAuditAction(l.action);
          const meta = [timeAgo(l.at), l.role].filter(Boolean).join(" · ");
          return (
            <li key={l.id} className="flex items-start gap-3 rounded-2xl p-2 hover:bg-canvas">
              <Avatar name={l.actor} size={28}/>
              <span className="min-w-0">
                <span className="block text-sm leading-snug text-forest-900"><b className="font-semibold">{l.actor}</b> {actionText}</span>
                <span className="text-[11px] text-stone-500">{meta}</span>
              </span>
            </li>
          );
        })}</ul>
      </Card>
    </div>);
}
