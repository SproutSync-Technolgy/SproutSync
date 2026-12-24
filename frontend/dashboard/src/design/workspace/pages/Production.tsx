import { useEffect, useState } from "react";
import { AlertTriangle, ArrowRight, BadgeCheck, Camera, CheckCircle2, ClipboardCheck, Download, Droplets, ExternalLink, Eye, Flag, Hand, Layers, MessageSquareReply, Microscope, Play, Save, Scale, Share2, Sprout, Star, Store, Undo2, Wrench, } from "lucide-react";
import { ACTIVE_STAGES, PLAIN, RATING_CRITERIA, SENSOR_META, STAGE_META, batchProgress, can, fmtDate, fmtDateTime, timeAgo, toCSV, downloadFile, v, type Batch, type BuyerReport, type Evaluation, type Listing, type SensorKey, type Ticket, type Tray, } from "../../lib/core";
import { useSearchParam } from "../../lib/hooks";
import { appealFor, batchWater, chamberFor, moderationReport, operatorRating, profileById, publicListings, scopeBatches, useStore, userById, type PublicListing } from "../../lib/store";
import { growerTrends } from "../../lib/insights";
import { useTelemetry, LIVE_CHAMBER } from "../../lib/telemetry";
import { Avatar, Badge, Button, Callout, Card, CardHeader, CheckTile, Drawer, EmptyState, Field, Input, Metric, Modal, PHOTOS, PageHeader, Rows, SearchInput, Select, SproutIcon, SproutRating, StatusDot, Stepper, Switch, Tabs, Textarea, cn, useToast, } from "../../components/kit";
import { ProducerCard } from "../../public/Products";
import { ShareBar, storeUrl } from "../../public/Storefront";
import { DEFAULT_CITY, citiesForProvince, enabledProvinces, isSinglePilotLocation, provinceForCity } from "../../lib/phLocations";
import { useWorkspace } from "../Workspace";
import { HarvestModal, ReplyBox, SanitationModal, StageBadge, StartBatchModal, TicketThread, TrayStrip } from "../parts";
import { EvaluationScores } from "./Quality";
/* ---------------- Batches / My trays ---------------- */
type BTab = "active" | "ready" | "harvested" | "closed" | "cancelled" | "all";
export function BatchesPage({ embedded = false }: { embedded?: boolean }) {
    const { role, guide, go } = useWorkspace();
    const { db, me } = useStore();
    const toast = useToast();
    const focus = useSearchParam("id");
    // Old ?id= links now open the batch's own page.
    useEffect(() => { if (focus)
        go(`batches/${focus}`, "", { replace: true }); }, [focus, go]);
    const open = (id: string) => go(`batches/${id}`);
    const [tab, setTab] = useState<BTab>(role === "operator" ? "all" : "active");
    const [q, setQ] = useState("");
    const [op, setOp] = useState("all");
    const [limit, setLimit] = useState(10);
    const [start, setStart] = useState<{
        tray?: Tray;
    } | null>(null);
    const [sanit, setSanit] = useState<Batch | null>(null);
    const [harvest, setHarvest] = useState<Batch | null>(null);
    const all = scopeBatches(db, me);
    const stageOf = (b: Batch) => batchProgress(b, profileById(db, b.profileId)).stage;
    const match = (b: Batch, t: BTab) => { const s = stageOf(b); return t === "all" || (t === "active" && ["scheduled", "soaking", "growing"].includes(s)) || (t === "ready" && s === "ready") || (t === "harvested" && s === "harvested") || (t === "closed" && s === "closed") || (t === "cancelled" && (s === "cancelled" || s === "failed")); };
    const list = all.filter((b) => match(b, tab)).filter((b) => op === "all" || b.operatorId === op).filter((b) => `${b.code ?? b.id} ${b.id} ${b.seedLot} ${userById(db, b.operatorId)?.org}`.toLowerCase().includes(q.toLowerCase())).sort((a, b) => b.startAt.localeCompare(a.startAt));
    const harvested = all.filter((b) => b.harvest);
    const totalKg = harvested.reduce((a, b) => a + (b.harvest?.marketableKg ?? 0), 0);
    const totalWater = harvested.reduce((a, b) => a + batchWater(db, b.id), 0);
    const rated = db.evaluations.filter((e) => e.status === "completed" && all.some((b) => b.id === e.batchId));
    const avgRating = rated.length ? rated.reduce((a, e) => a + (e.rating ?? 0), 0) / rated.length : null;
    const ops = db.users.filter((u) => u.role === "operator" && all.some((b) => b.operatorId === u.id));
    const operator = role === "operator";
    const exportCsv = () => {
        downloadFile("sproutsync-batches.csv", toCSV([["Batch", "Grower", "Tray", "Stage", "Seed lot", "Seed kg", "Started", "Rinse water L", "Marketable kg", "Rejected kg", "Evaluation"], ...list.map((b) => [b.id, userById(db, b.operatorId)?.org ?? "", b.tray, STAGE_META[stageOf(b)].label, b.seedLot, b.seedKg, b.startAt, batchWater(db, b.id), b.harvest?.marketableKg ?? "", b.harvest?.rejectedKg ?? "", b.evaluation ?? ""])], ["SproutSync batch export · RECORDED DATA", `Scope: ${operator ? "own batches" : "all permitted batches"} · filter ${tab}`, "Water = rinsing only, counted per tray"]));
        toast({ title: "Spreadsheet downloaded", description: `${list.length} batches.` });
    };
    return (<div className="space-y-6">
      {!embedded && <PageHeader title={operator ? "My trays" : role === "evaluator" ? "Batches" : "Batches"} guide={guide} description={operator ? "Your chamber has 3 trays. Each tray grows one batch at a time — start it, monitor it, harvest it, then clean the tray." : "Every batch from every grower, with its harvest and quality check. View only."} actions={can(role, "batch.run") && <Button icon={Play} onClick={() => setStart({})}>Start a batch</Button>}/>}
      {operator && <TrayStrip chamberId={chamberFor(db, me?.id)?.id} onOpen={open} onStart={(tray) => setStart({ tray })} onSanitize={setSanit} onHarvest={setHarvest}/>}
      <div className="grid gap-3 sm:grid-cols-3">
        <Metric label="Good sprouts harvested" value={totalKg.toFixed(1)} unit="kg" icon={Scale} hint={`From ${harvested.length} batch${harvested.length === 1 ? "" : "es"}`}/>
        <Metric label="Average quality" value={avgRating ? avgRating.toFixed(1) : "—"} unit={avgRating ? "/ 5" : undefined} icon={Star} tone="amber" hint={`${rated.length} quality check${rated.length === 1 ? "" : "s"}`} info="The average score from verified evaluators."/>
        <Metric label="Water per kg" value={totalKg > 0 ? (totalWater / totalKg).toFixed(2) : "—"} unit={totalKg > 0 ? "L" : undefined} icon={Droplets} tone="blue" hint="Rinse water ÷ kilos harvested" info="How many litres of rinse water it took to grow each kilo of good sprouts. Lower is more efficient."/>
      </div>
      <Card className="p-0">
        <div className="flex flex-col gap-3 p-5 xl:flex-row xl:items-center xl:justify-between">
          <div><h2 className="text-base font-bold text-forest-900">{operator ? "All my batches" : "Batch list"}</h2><p className="text-xs text-stone-500">Tap a batch to open its page: progress, watering, notes and quality check</p></div>
          <div className="flex flex-col gap-2 sm:flex-row">{!operator && <Select aria-label="Grower" value={op} onChange={(e) => setOp(e.target.value)} className="h-10 rounded-full sm:w-52"><option value="all">All growers</option>{ops.map((u) => <option key={u.id} value={u.id}>{u.org}</option>)}</Select>}<SearchInput value={q} onChange={setQ} placeholder="Batch or seed code" className="sm:w-56"/><Button variant="outline" size="sm" icon={Download} onClick={exportCsv} className="h-10">Spreadsheet</Button></div>
        </div>
        <div className="px-5"><Tabs value={tab} onChange={(t) => { setTab(t); setLimit(10); }} items={(["all", "active", "ready", "harvested", "closed", "cancelled"] as BTab[]).map((t) => ({ id: t, label: { all: "All", active: "Growing", ready: "Ready", harvested: "Needs cleaning", closed: "Finished", cancelled: "Stopped" }[t], count: all.filter((b) => match(b, t)).length }))}/></div>
        <div className="space-y-2 p-5">
          {list.length ? list.slice(0, limit).map((b) => {
            const p = profileById(db, b.profileId);
            const prog = batchProgress(b, p);
            const ev = db.evaluations.filter((e) => e.batchId === b.id).sort((x, y) => y.requestedAt.localeCompare(x.requestedAt))[0];
            const active = ACTIVE_STAGES.includes(b.stage) && b.stage !== "harvested";
            return (<button key={b.id} onClick={() => open(b.id)} className="grid w-full grid-cols-[56px_1fr_auto] items-center gap-3 rounded-2xl border border-line bg-white p-3 text-left transition hover:border-emerald-200 hover:bg-emerald-50/30 md:grid-cols-[56px_1.4fr_1fr_1fr_auto]">
                <img src={PHOTOS[b.photo]} alt="" className="h-14 w-14 rounded-xl object-cover"/>
                <span className="min-w-0"><span className="block truncate text-sm font-bold text-forest-900">{b.tray ? `Tray ${b.tray}` : "Tray unassigned"} · Batch {b.code ?? b.id}</span><span className="block truncate text-xs text-stone-500">{!operator ? `${userById(db, b.operatorId)?.org} · ` : ""}Started {fmtDate(b.startAt)}</span></span>
                <span className="hidden md:block">{active ? <><span className="text-xs font-semibold text-forest-900">Day {prog.day} of {prog.totalDays}</span><span className="mt-1 block h-1.5 w-28 overflow-hidden rounded-full bg-forest-900/[0.07]"><span className={cn("block h-full rounded-full", prog.stage === "ready" ? "bg-amber-500" : "bg-emerald-500")} style={{ width: `${prog.pct}%` }}/></span></> : <span className="text-xs text-stone-600">{b.harvest ? `${b.harvest.marketableKg} kg harvested` : b.closedReason ?? "—"}</span>}</span>
                <span className="hidden md:block">{ev?.status === "completed" ? <SproutRating value={ev.rating ?? null} size={12}/> : ev ? <Badge tone={ev.status === "pending" ? "amber" : "blue"}>{ev.status === "pending" ? "Check requested" : "Being checked"}</Badge> : <span className="text-xs text-stone-500">Not checked</span>}</span>
                <StageBadge b={b} p={p}/>
              </button>);
        }) : <EmptyState icon={Layers} title="No batches here" description={operator ? "Start a batch on an empty tray." : "Try another filter or clear the search."} action={can(role, "batch.run") ? <Button size="sm" icon={Play} onClick={() => setStart({})}>Start a batch</Button> : undefined}/>}
          {list.length > limit && <Button variant="ghost" size="sm" block onClick={() => setLimit((l) => l + 10)}>Show more ({list.length - limit})</Button>}
        </div>
      </Card>
      <StartBatchModal open={!!start} tray={start?.tray} onClose={() => setStart(null)}/>
      <SanitationModal batch={sanit} onClose={() => setSanit(null)}/>
      <HarvestModal batch={harvest} onClose={() => setHarvest(null)}/>
    </div>);
}
/* ---------------- My store ---------------- */
const AV_OPTIONS: {
    id: Listing["availability"];
    label: string;
    sub: string;
    dot: string;
}[] = [
    { id: "available", label: "In stock", sub: "Buyers can order now", dot: "bg-emerald-500" },
    { id: "limited", label: "Limited", sub: "Only a little left", dot: "bg-amber-500" },
    { id: "sold_out", label: "Sold out", sub: "Shows your next harvest", dot: "bg-red-500" },
];
export function ListingPage() {
    const { guide, go } = useWorkspace();
    const { db, me, actions } = useStore();
    const toast = useToast();
    const listing = db.listings.find((l) => l.operatorId === me?.id);
    const [f, setF] = useState<Listing | undefined>(listing ? { ...listing, city: listing.city || DEFAULT_CITY } : undefined);
    const [province, setProvince] = useState(() => provinceForCity(listing?.city || DEFAULT_CITY));
    const [touched, setTouched] = useState(false);
    const [busy, setBusy] = useState(false);
    const [appealing, setAppealing] = useState<BuyerReport | null>(null);
    useEffect(() => {
        if (!listing) return setF(undefined);
        const resolvedCity = listing.city || DEFAULT_CITY;
        setF({ ...listing, city: resolvedCity });
        setProvince(provinceForCity(resolvedCity));
    }, [listing?.updatedAt]); // eslint-disable-line react-hooks/exhaustive-deps
    if (!listing || !f || !me)
        return <EmptyState icon={Store} title="No store yet" description="Your store page is created when the administrator approves your account."/>;
    const set = <K extends keyof Listing>(k: K, val: Listing[K]) => setF({ ...f, [k]: val });
    const provinces = enabledProvinces();
    const provinceCities = citiesForProvince(province);
    const locationLocked = isSinglePilotLocation();
    const changeProvince = (nextProvince: string) => {
        const nextCities = citiesForProvince(nextProvince);
        setProvince(nextProvince);
        set("city", nextCities.includes(f.city) ? f.city : nextCities[0] ?? DEFAULT_CITY);
    };
    const e = { storeName: v.minLen(f.storeName, 3, "Store name"), pricePerKg: v.range(f.pricePerKg, 1, 1000, "Price per kg"), minOrderKg: v.range(f.minOrderKg, 0.5, 50, "Minimum order"), phone: v.phone(f.phone), email: v.email(f.email), pickup: v.minLen(f.pickup, 4, "Pickup point"), hours: v.minLen(f.hours, 4, "Pickup hours"), description: v.minLen(f.description, 20, "Description") };
    const dirty = JSON.stringify(f) !== JSON.stringify({ ...listing, city: listing.city || DEFAULT_CITY });
    const rating = operatorRating(db, me.id);
    const reports = db.reports.filter((r) => r.operatorId === me.id);
    const preview: PublicListing = { ...f, operator: me, rating, lastHarvest: undefined };
    const modReport = listing.moderation !== "ok" ? moderationReport(db, me.id) : undefined;
    const appeal = appealFor(db, modReport?.id);
    const canAppeal = !!modReport && (!appeal || appeal.status === "closed");
    const recentAppeal = db.tickets.filter((t) => t.kind === "appeal" && t.userId === me.id && (t.status !== "closed" || Date.now() - new Date(t.closedAt ?? t.at).getTime() < 7 * 864e5)).sort((a, b) => b.at.localeCompare(a.at))[0];
    const isPublic = listing.visible && listing.moderation !== "hidden" && Boolean(listing.publicId);
    const traffic = growerTrends(db, me.id);
    const save = async () => {
        if (busy) return;
        setTouched(true);
        const ids = { storeName: "ls-name", pricePerKg: "ls-price", minOrderKg: "ls-min", phone: "ls-phone",
            email: "ls-email", pickup: "ls-pick", hours: "ls-hours", description: "ls-desc" };
        const first = (Object.keys(ids) as (keyof typeof ids)[]).find(key => !!e[key]);
        if (first) {
            document.getElementById(ids[first])?.focus();
            return toast({ title: "Please check the form", description: e[first], tone: "error" });
        }
        setBusy(true);
        const { operatorId: _o, updatedAt: _u, moderation: _m, ...patch } = f;
        const r = await actions.updateListing(patch);
        setBusy(false);
        if (r.ok) {
            toast({ title: "Store updated", description: f.visible ? "Your public details were saved." : "Saved privately; buyers cannot see this draft." });
            setTouched(false);
        }
    };
    return (<div className={cn("space-y-6", dirty && "ss-store-editor")}>
      <PageHeader title="My store" guide={guide} description="The page buyers see in the SproutSync directory and mobile app. Buyers contact you directly — there's no online payment." actions={<Button variant="outline" icon={ExternalLink} onClick={() => window.open(`/products/${listing.publicId ?? me.serialId}`, "_blank")}>Open my store page</Button>}/>
      {listing.moderation !== "ok" && (<Callout tone={listing.moderation === "hidden" ? "red" : "amber"} icon={Flag} title={listing.moderation === "hidden" ? "Your store is hidden for now" : "Your store is under review"} action={canAppeal ? <Button size="sm" variant="outline" icon={MessageSquareReply} className="shrink-0 bg-white" onClick={() => setAppealing(modReport!)}>{appeal ? "Appeal again" : "Respond or appeal"}</Button> : undefined}>
          After buyer report {modReport ? `${modReport.id} (${modReport.reason.toLowerCase()})` : ""}, the administrator {listing.moderation === "hidden" ? "hid your store from buyers for a while" : "sent you a warning, and buyers see an “Under review” label"}. Fix anything that's wrong, then tell the administrator what you changed — or explain why you disagree.
          {appeal && appeal.status !== "closed" && <span className="mt-1.5 block font-semibold text-forest-900">Your appeal {appeal.id} is with the administrator{appeal.status === "answered" ? " — they replied below" : ""}.</span>}
        </Callout>)}
      {recentAppeal && <AppealStatusCard t={recentAppeal}/>}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <div className="space-y-5">
          <Card>
            <CardHeader icon={Sprout} title="Your product"/>
            <div className="space-y-4">
              <Field label="Store or farm name" htmlFor="ls-name" required error={touched ? e.storeName : ""}><Input id="ls-name" value={f.storeName} maxLength={60} onChange={(x) => set("storeName", x.target.value)} error={touched ? e.storeName : ""}/></Field>
              <Field label="Describe your sprouts" htmlFor="ls-desc" required error={touched ? e.description : ""} hint={`${f.description.length}/240`}><Textarea id="ls-desc" value={f.description} maxLength={240} onChange={(x) => set("description", x.target.value)} error={touched ? e.description : ""}/></Field>
            </div>
          </Card>
          <Card>
            <CardHeader icon={Store} title="Price & stock" info="Buyers see this price as a guide. They confirm the final price with you before pickup."/>
            <div role="radiogroup" aria-label="Stock" className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {AV_OPTIONS.map((o) => <button key={o.id} type="button" role="radio" aria-checked={f.availability === o.id} onClick={() => set("availability", o.id)} className={cn("rounded-2xl border-2 p-3 text-left transition", f.availability === o.id ? "border-forest-900 bg-white" : "border-line bg-white hover:border-emerald-200")}><span className="flex items-center gap-2 text-sm font-bold text-forest-900"><span className={cn("h-2.5 w-2.5 rounded-full", o.dot)}/>{o.label}</span><span className="mt-0.5 block text-xs text-stone-500">{o.sub}</span></button>)}
            </div>
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
              <Field label="Price per kg (₱)" htmlFor="ls-price" required error={touched ? e.pricePerKg : ""}><Input id="ls-price" type="number" inputMode="decimal" step="0.01" min="1" value={f.pricePerKg} onChange={(x) => set("pricePerKg", Number(x.target.value))} error={touched ? e.pricePerKg : ""}/></Field>
              <Field label="Minimum order (kg)" htmlFor="ls-min" required error={touched ? e.minOrderKg : ""}><Input id="ls-min" type="number" inputMode="decimal" step="0.5" value={f.minOrderKg} onChange={(x) => set("minOrderKg", Number(x.target.value))} error={touched ? e.minOrderKg : ""}/></Field>
              <Field label="Next harvest" htmlFor="ls-next" info="A guess based on your growing trays."><Input id="ls-next" type="date" value={f.nextHarvest.slice(0, 10)} onChange={(x) => set("nextHarvest", x.target.value ? new Date(x.target.value + "T07:00:00+08:00").toISOString() : "")}/></Field>
            </div>
          </Card>
          <Card>
            <CardHeader icon={Hand} title="Pickup & contact"/>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Province" htmlFor="ls-province" required><Select id="ls-province" value={province} disabled={locationLocked} onChange={(x) => changeProvince(x.target.value)}>{provinces.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</Select></Field>
              <Field label="City / Area" htmlFor="ls-city" required><Select id="ls-city" value={provinceCities.includes(f.city) ? f.city : provinceCities[0] ?? DEFAULT_CITY} disabled={locationLocked} onChange={(x) => set("city", x.target.value)}>{provinceCities.map((c) => <option key={c} value={c}>{c}</option>)}</Select></Field>
              <Field label="Pickup point" htmlFor="ls-pick" required error={touched ? e.pickup : ""}><Input id="ls-pick" value={f.pickup} onChange={(x) => set("pickup", x.target.value)} error={touched ? e.pickup : ""}/></Field>
              <Field label="Pickup hours" htmlFor="ls-hours" required error={touched ? e.hours : ""}><Input id="ls-hours" value={f.hours} onChange={(x) => set("hours", x.target.value)} error={touched ? e.hours : ""}/></Field>
              <Field label="Mobile number" htmlFor="ls-phone" required error={touched ? e.phone : ""}><Input id="ls-phone" type="tel" autoComplete="tel" value={f.phone} onChange={(x) => set("phone", x.target.value)} error={touched ? e.phone : ""}/></Field>
              <Field label="Best way to message you" htmlFor="ls-ch"><Select id="ls-ch" value="SMS / Call" disabled>{["SMS / Call"].map((c) => <option key={c}>{c}</option>)}</Select></Field>
              <Field label="Public email" htmlFor="ls-email" required error={touched ? e.email : ""} className="sm:col-span-2"><Input id="ls-email" type="email" autoComplete="email" value={f.email} onChange={(x) => set("email", x.target.value)} error={touched ? e.email : ""}/></Field>
            </div>
            <div className="mt-5 rounded-2xl bg-canvas p-4"><Switch checked={f.visible} onChange={(x) => set("visible", x)} label="Show my store to buyers" description="Turn off to hide your store without losing your details."/></div>
          </Card>
        </div>
        <div className="space-y-5 xl:sticky xl:top-24 xl:self-start">
          <Card>
            <CardHeader icon={Eye} title="Buyers see this" description={f.visible && listing.moderation !== "hidden" ? "Live preview of your store card" : "Hidden from buyers right now"}/>
            <div className={cn(!f.visible && "opacity-50")}><ProducerCard l={preview} onOpen={() => window.open(`/products/${listing.publicId ?? me.serialId}`, "_blank")}/></div>
          </Card>
          <Card>
            <CardHeader icon={Share2} tone="violet" title="Share your store" description={isPublic ? "Your own page — buyers can bookmark it" : "Buyers can't open it while your store is hidden"} info="The link always shows your latest price, stock and rating. Share it in Facebook groups, Messenger or Viber chats."/>
            <ShareBar url={storeUrl(listing.publicId ?? me.serialId)} title={`${listing.storeName} · fresh togue on SproutSync`} disabled={!isPublic}/>
            <p className="mt-3 flex items-center gap-1.5 text-xs text-stone-500"><Eye className="h-3.5 w-3.5"/>Store views unavailable · analytics service not configured</p>
          </Card>
          <Card>
            <CardHeader icon={Star} tone="amber" title="Your quality rating" info="Worked out from quality checks by verified evaluators. You can't edit it — ask for a check after each good harvest." action={<Button variant="ghost" size="xs" iconRight={ArrowRight} onClick={() => go("evaluations")}>My evaluations</Button>}/>
            <div className="flex items-center gap-4"><span className="text-4xl font-bold text-forest-900">{rating.avg?.toFixed(1) ?? "—"}</span><div><SproutRating value={rating.avg} showValue={false} size={18}/><p className="mt-1 text-xs text-stone-500">From {rating.count} quality check{rating.count === 1 ? "" : "s"}</p></div></div>
          </Card>
          <Card>
            <CardHeader icon={Flag} tone="red" title="Buyer reports"/>
            {reports.length ? <ul className="space-y-2">{reports.map((r) => { const ap = appealFor(db, r.id); return <li key={r.id} className="rounded-2xl border border-line p-3 text-xs"><div className="flex items-center justify-between gap-2"><span className="font-semibold text-forest-900">{r.reason}</span><Badge tone={r.status === "open" ? "red" : "green"}>{r.status === "open" ? "Open" : "Closed"}</Badge></div>{r.action && <p className="mt-1 text-stone-500">Outcome: {r.action}</p>}{ap && <p className="mt-1 font-semibold text-forest-800">Your appeal: {ap.status === "closed" ? (ap.outcome === "reinstated" ? "accepted" : "decision kept") : ap.status === "answered" ? "administrator replied" : "waiting for the administrator"}</p>}<p className="mt-1 text-stone-500">{r.id} · {fmtDateTime(r.createdAt)}</p></li>; })}</ul> : <EmptyState compact icon={BadgeCheck} title="No reports" description="Keeping your stock up to date avoids reports."/>}
          </Card>
        </div>
      </div>
      {dirty && (<div className="ss-save-bar fixed inset-x-3 z-30 mx-auto flex max-w-xl items-center justify-between gap-3 rounded-full bg-forest-900 py-2 pl-5 pr-2 text-white shadow-2xl lg:left-[288px]">
          <span className="text-sm font-semibold">Unsaved changes</span>
          <span className="flex gap-2"><Button size="sm" variant="ghost" icon={Undo2} className="text-forest-100 hover:bg-white/10 hover:text-white" disabled={busy} onClick={() => { const city = listing.city || DEFAULT_CITY; setF({ ...listing, city }); setProvince(provinceForCity(city)); setTouched(false); }}>Undo</Button><Button size="sm" variant="accent" icon={Save} loading={busy} onClick={save}>Save</Button></span>
        </div>)}
      <AppealModal report={appealing} onClose={() => setAppealing(null)}/>
    </div>);
}
/** The grower's side of an appeal: their message, the administrator's replies and the outcome. */
function AppealStatusCard({ t }: {
    t: Ticket;
}) {
    const { db, actions } = useStore();
    const toast = useToast();
    const report = db.reports.find((r) => r.id === t.reportId);
    const state = t.status === "closed" ? (t.outcome === "reinstated" ? { label: "Accepted · store reinstated", tone: "green" as const } : { label: "Reviewed · decision kept", tone: "gray" as const }) : t.status === "answered" ? { label: "Administrator replied", tone: "blue" as const } : { label: "With the administrator", tone: "amber" as const };
    return (<Card>
      <CardHeader icon={MessageSquareReply} tone={state.tone} title={`Your appeal · ${t.id}`} description={report ? `About buyer report ${report.id}: ${report.reason.toLowerCase()}` : undefined} action={<Badge tone={state.tone} dot>{state.label}</Badge>}/>
      <TicketThread t={t} viewer="user"/>
      {t.status === "answered" && <div className="mt-4"><ReplyBox placeholder="Answer the administrator's question…" onSend={async (text) => { const r = await actions.replyTicket(t.id, text); toast(r.ok ? { title: "Reply sent", description: r.message } : { title: "Not sent", description: r.error, tone: "error" }); return r.ok; }}/></div>}
      {t.status === "closed" && t.resolution && <Callout tone={t.outcome === "reinstated" ? "green" : "gray"} className="mt-4" title={t.outcome === "reinstated" ? "Your store is back to normal" : "The decision stays"}>{t.resolution}</Callout>}
    </Card>);
}
function AppealModal({ report, onClose }: {
    report: BuyerReport | null;
    onClose: () => void;
}) {
    const { actions } = useStore();
    const toast = useToast();
    const [type, setType] = useState<"fixed" | "disagree">("fixed");
    const [msg, setMsg] = useState("");
    const [touched, setTouched] = useState(false);
    useEffect(() => { setType("fixed"); setMsg(""); setTouched(false); }, [report]);
    const err = v.minLen(msg, 20, "Your message");
    const submit = async () => {
        setTouched(true);
        if (err || !report)
            return;
        const r = await actions.submitAppeal(report.id, type, msg);
        toast(r.ok ? { title: "Appeal sent", description: r.message } : { title: "Appeal not sent", description: r.error, tone: "error" });
        if (r.ok)
            onClose();
    };
    const options = [
        { id: "fixed" as const, icon: Wrench, label: "I fixed the problem", sub: "Tell the administrator what you changed" },
        { id: "disagree" as const, icon: AlertTriangle, label: "I think this was a mistake", sub: "Explain why the report isn't right" },
    ];
    return (<Modal open={!!report} onClose={onClose} icon={MessageSquareReply} iconTone="amber" title="Respond to the moderation notice" description="Your message goes to the administrator's support inbox. They can reinstate your store or keep the decision." footer={<><Button variant="outline" size="sm" onClick={onClose}>Cancel</Button><Button size="sm" onClick={submit}>Send appeal</Button></>}>
      {report && (<div className="space-y-4">
          <div className="rounded-2xl bg-canvas p-3.5 text-xs">
            <p className="font-semibold text-forest-900">{report.id} · {report.reason}</p>
            <p className="mt-1 leading-relaxed text-stone-600">“{report.details}”</p>
            <p className="mt-1.5 font-semibold text-amber-700">Decision: {report.action}</p>
          </div>
          <div role="radiogroup" aria-label="Your response" className="grid gap-2 sm:grid-cols-2">
            {options.map((o) => <button key={o.id} type="button" role="radio" aria-checked={type === o.id} onClick={() => setType(o.id)} className={cn("flex items-start gap-3 rounded-2xl border-2 p-3 text-left transition", type === o.id ? "border-forest-900 bg-white" : "border-line bg-white hover:border-emerald-200")}><o.icon className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700"/><span><span className="block text-sm font-semibold text-forest-900">{o.label}</span><span className="block text-xs text-stone-500">{o.sub}</span></span></button>)}
          </div>
          <Field label={type === "fixed" ? "What did you change?" : "Why do you disagree?"} htmlFor="ap-msg" required error={touched ? err : ""} hint={`${msg.length}/500`}>
            <Textarea id="ap-msg" value={msg} maxLength={500} onChange={(e) => setMsg(e.target.value)} error={touched ? err : ""} placeholder={type === "fixed" ? "e.g. I now update stock every morning at 6 AM and corrected the price to ₱65/kg." : "e.g. The buyer called after pickup hours; stock was correct when the listing was updated."}/>
          </Field>
        </div>)}
    </Modal>);
}
/* ---------------- Check requests (evaluator) ---------------- */
export function EvaluationsPage() {
    const { guide, go } = useWorkspace();
    const { db, me, actions, workflowError, error } = useStore();
    const toast = useToast();
    const focus = useSearchParam("id");
    const [form, setForm] = useState<Evaluation | null>(null);
    const [view, setView] = useState<Evaluation | null>(null);
    const scope = db.evaluations.filter((e) => (e.status === "pending" ? !e.evaluatorId || e.evaluatorId === me?.id : e.evaluatorId === me?.id));
    useEffect(() => { const e = db.evaluations.find((x) => x.id === focus); if (e?.status === "in_progress" && e.evaluatorId === me?.id)
        setForm(e);
    else if (e?.status === "completed")
        setView(e); }, [focus]); // eslint-disable-line react-hooks/exhaustive-deps
    const claim = async (e: Evaluation) => { const r = await actions.claimEvaluation(e.id); if (r.ok) {
        toast({ title: "It's yours", description: "The grower can see you're checking it." });
        setForm({ ...e, status: "in_progress", evaluatorId: me?.id });
    } };
    const cols: {
        id: Evaluation["status"];
        title: string;
        sub: string;
        tone: "amber" | "blue" | "green";
    }[] = [
        { id: "pending", title: "New requests", sub: "Take one to start", tone: "amber" },
        { id: "in_progress", title: "You're checking", sub: "Score and submit", tone: "blue" },
        { id: "completed", title: "Rated", sub: "Finished — can't be changed", tone: "green" },
    ];
    return (<div className="space-y-6">
      <PageHeader title="Check requests" guide={guide} description="Claim a request, inspect the sample and submit your rating. Buyers can see the grower’s average score."/>
      {scope.length === 0 && (workflowError || error) ? null : scope.length === 0 ? <EmptyState icon={ClipboardCheck} title="No checks waiting"
        description="Requests from growers who share their batches with you will appear here. You can review growing conditions while you wait."
        action={<Button variant="outline" onClick={() => go("readings")}>View conditions</Button>}/> :
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {cols.map((c) => {
            const list = scope.filter((e) => e.status === c.id).sort((a, b) => (c.id === "completed" ? (b.completedAt ?? "").localeCompare(a.completedAt ?? "") : a.requestedAt.localeCompare(b.requestedAt)));
            return (<section key={c.id} className="rounded-[26px] bg-forest-900/[0.03] p-3 ring-1 ring-line">
              <div className="flex items-center justify-between px-2 pb-3 pt-1"><div><p className="flex items-center gap-2 text-sm font-bold text-forest-900"><StatusDot tone={c.tone}/>{c.title}</p><p className="text-[11px] text-stone-500">{c.sub}</p></div><span className="grid h-7 min-w-7 place-items-center rounded-full bg-white px-2 text-xs font-bold text-forest-900 ring-1 ring-line">{list.length}</span></div>
              <div className="space-y-2.5">
                {list.length ? list.map((e) => {
                    const b = db.batches.find((x) => x.id === e.batchId);
                    const op = userById(db, e.operatorId);
                    return (<div key={e.id} className={cn("overflow-hidden rounded-[20px] bg-white ring-1 ring-line", focus === e.id && "ring-2 ring-emerald-500")}>
                      <div className="flex gap-3 p-3">
                        {b && <img src={PHOTOS[b.photo]} alt="" className="h-16 w-16 shrink-0 rounded-xl object-cover"/>}
                        <div className="min-w-0 flex-1"><p className="truncate text-sm font-bold text-forest-900">{op?.org}</p><p className="truncate text-xs text-stone-500">Batch {e.batchId} · Tray {b?.tray} · {op?.city}</p><p className="mt-0.5 text-[11px] text-stone-500">{e.status === "completed" ? `Rated ${e.completedAt ? timeAgo(e.completedAt) : ""}` : `Asked ${timeAgo(e.requestedAt)}${!e.evaluatorId ? " · open to anyone" : ""}`}</p></div>
                      </div>
                      {e.notes && e.status !== "completed" && <p className="mx-3 mb-3 rounded-xl bg-canvas px-3 py-2 text-xs text-stone-600">“{e.notes}”</p>}
                      <div className="flex items-center justify-between gap-2 border-t border-line px-3 py-2.5">
                        {e.status === "completed" ? <SproutRating value={e.rating ?? null} size={13}/> : <span className="text-[11px] text-stone-500">{e.id}</span>}
                        {e.status === "pending" && <Button size="xs" icon={Hand} onClick={() => claim(e)}>Take it</Button>}
                        {e.status === "in_progress" && <Button size="xs" icon={ClipboardCheck} onClick={() => setForm(e)}>Score it</Button>}
                        {e.status === "completed" && <Button size="xs" variant="outline" onClick={() => setView(e)}>Result</Button>}
                      </div>
                    </div>);
                }) : <p className="px-2 py-3 text-sm text-stone-600">{c.id === "pending" ? "No new requests." : c.id === "completed" ? "Your submitted ratings will appear here." : "Claim a request to start a check."}</p>}
              </div>
            </section>);
        })}
      </div>}
      <EvaluationForm e={form} onClose={() => setForm(null)}/>
      <Drawer open={!!view} onClose={() => setView(null)} title={view ? `Quality check · Batch ${view.batchId}` : ""} subtitle={view && userById(db, view.operatorId)?.org} footer={view && <Button variant="outline" size="sm" iconRight={ArrowRight} onClick={() => go(`batches/${view.batchId}`)}>Open batch page</Button>}>
        {view && (<div className="space-y-4">
            <EvaluationScores e={view}/>
            <Rows rows={[["Asked", fmtDateTime(view.requestedAt)], ["Rated", view.completedAt ? fmtDateTime(view.completedAt) : "—"], ["Photo attached", view.photoAttached ? "Yes" : "No"], ["Evaluator", userById(db, view.evaluatorId)?.name ?? "—"]]}/>
          </div>)}
      </Drawer>
    </div>);
}
const SCORE_LABEL = ["", "Poor", "Fair", "Good", "Very good", "Excellent"];
const CRITERIA_HELP: Record<string, string> = {
    "Appearance & color": "Bright white stems, no brown or slimy spots.",
    "Length & uniformity": "Stems are a similar length across the tray.",
    "Freshness & odor": "Smells clean and fresh — no sour smell.",
    "Texture & crispness": "Snaps cleanly and feels crunchy.",
};
function EvaluationForm({ e, onClose }: {
    e: Evaluation | null;
    onClose: () => void;
}) {
    const { db, actions } = useStore();
    const tel = useTelemetry();
    const toast = useToast();
    const b = e ? db.batches.find((x) => x.id === e.batchId) : undefined;
    const op = e ? userById(db, e.operatorId) : undefined;
    const [step, setStep] = useState(0);
    const [rating, setRating] = useState(0);
    const [crit, setCrit] = useState<Record<string, number>>({});
    const [obs, setObs] = useState("");
    const [disc, setDisc] = useState("");
    const [inspected, setInspected] = useState(false);
    const [touched, setTouched] = useState(false);
    useEffect(() => { setStep(0); setRating(0); setCrit({}); setObs(""); setDisc(""); setInspected(false); setTouched(false); }, [e]);
    const errs = [inspected ? "" : "Please confirm you looked at a real sample.", RATING_CRITERIA.every((c) => crit[c]) ? "" : "Score all four qualities.", (rating ? "" : "Choose an overall rating.") || v.minLen(obs, 20, "Your notes"), ""];
    const next = () => { setTouched(true); if (errs[step])
        return; setTouched(false); setStep((s) => s + 1); };
    const submit = async () => {
        if (!e)
            return;
        const r = await actions.submitEvaluation(e.id, { rating, criteria: crit, observations: obs, photo: false, discrepancy: disc });
        toast(r.ok ? { title: `Batch ${e.batchId} rated ${rating} / 5`, description: "The result is saved for the grower and included in their store rating." } : { title: "Not submitted", description: r.error, tone: "error" });
        if (r.ok)
            onClose();
    };
    const liveMass = b && b.chamberId === LIVE_CHAMBER && ACTIVE_STAGES.includes(b.stage) ? (tel.mass[b.tray - 1] ?? null) : null;
    return (<Modal open={!!e} onClose={onClose} size="lg" icon={Microscope} iconTone="blue" title={`Quality check · ${op?.org ?? ""}`} description={b && `Batch ${b.id} · Tray ${b.tray}`} footer={<>{step > 0 && <Button variant="outline" size="sm" onClick={() => setStep(step - 1)}>Back</Button>}{step < 3 ? <Button size="sm" iconRight={ArrowRight} onClick={next}>Next</Button> : <Button size="sm" icon={CheckCircle2} onClick={submit}>Submit rating</Button>}</>}>
      <Stepper steps={["Look", "Score", "Overall", "Review"]} current={step} className="mb-6"/>
      {step === 0 && b && (<div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-[180px_1fr]">
            <img src={PHOTOS[b.photo]} alt="" className="h-40 w-full rounded-2xl object-cover"/>
            <Rows rows={[["Grower", op?.org ?? "—"], ["Seeds used", `${b.seedKg ?? "—"} kg`], ["Stage", STAGE_META[batchProgress(b, profileById(db, b.profileId)).stage].label], ["Harvest", b.harvest ? `${b.harvest.marketableKg} kg good · ${fmtDate(b.harvest.at)}` : "Not harvested yet"], ...(liveMass !== null ? [["Tray weight now", `${liveMass.toFixed(2)} kg (wet)`] as [
                    string,
                    string
                ]] : [])]}/>
          </div>
          {e?.notes && <Callout tone="gray" title="Note from the grower">{e.notes}</Callout>}
          <CheckTile checked={inspected} onChange={setInspected} label="I looked at a real sample of this batch" description="Ratings describe what you saw. They don't certify food safety."/>
          {touched && errs[0] && <p className="text-xs text-red-600">{errs[0]}</p>}
        </div>)}
      {step === 1 && (<div className="space-y-3">
          {RATING_CRITERIA.map((c) => (<div key={c} className="rounded-2xl bg-white p-4 ring-1 ring-line">
              <div className="flex flex-wrap items-baseline justify-between gap-2"><p className="text-sm font-bold text-forest-900">{c}</p><span className={cn("text-xs font-semibold", crit[c] ? "text-emerald-700" : touched ? "text-red-600" : "text-stone-500")}>{crit[c] ? SCORE_LABEL[crit[c]] : "Not scored"}</span></div>
              <p className="text-xs text-stone-500">{CRITERIA_HELP[c]}</p>
              <div className="mt-3 grid grid-cols-5 gap-1.5" role="radiogroup" aria-label={c}>{[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" role="radio" aria-checked={crit[c] === n} onClick={() => setCrit({ ...crit, [c]: n })} className={cn("rounded-xl py-2 text-center transition", crit[c] === n ? "bg-forest-900 text-white" : crit[c] && crit[c] > n ? "bg-emerald-100 text-emerald-800" : "bg-canvas text-stone-500 hover:bg-emerald-50")}><span className="block text-sm font-bold">{n}</span><span className="block text-[9px] font-medium opacity-80">{SCORE_LABEL[n]}</span></button>)}</div>
            </div>))}
        </div>)}
      {step === 2 && (<div className="space-y-5">
          <div>
            <p className="text-sm font-bold text-forest-900">Overall rating</p>
            <div className="mt-2 flex gap-2" role="radiogroup" aria-label="Overall rating">{[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" role="radio" aria-checked={rating === n} onClick={() => setRating(n)} className={cn("flex flex-1 flex-col items-center gap-1 rounded-2xl border-2 py-3 transition", rating >= n ? "border-emerald-400 bg-emerald-50" : "border-line bg-white hover:border-emerald-200")}><SproutIcon size={26} active={rating >= n}/><span className="text-[10px] font-bold text-stone-500">{n}</span></button>)}</div>
            <p className={cn("mt-2 text-center text-sm font-semibold", rating ? "text-emerald-800" : "text-stone-500")}>{rating ? `${rating} / 5 · ${SCORE_LABEL[rating]}` : "Tap a sprout"}</p>
          </div>
          <Field label="Your notes" htmlFor="ev-obs" required hint={`${obs.length}/500 · what did you notice about colour, length, smell and crunch?`}><Textarea id="ev-obs" value={obs} maxLength={500} onChange={(x) => setObs(x.target.value)} placeholder="e.g. Crisp white stems, even length, fresh smell. A few brown tips at the tray edge."/></Field>
          <Field label="Anything that didn't match the grower's record?" htmlFor="ev-disc" optional hint={b?.harvest ? `Grower recorded ${b.harvest.marketableKg} kg good, ${b.harvest.rejectedKg} kg thrown out (${b.harvest.reason.toLowerCase()}).` : "For example the harvest weight, thrown-out reason or notes."}><Textarea id="ev-disc" value={disc} maxLength={300} onChange={(x) => setDisc(x.target.value)} placeholder="e.g. Record says edge stems were trimmed, but the sample still had short stems mixed in." className="min-h-[70px]"/></Field>
          {touched && errs[2] && <p className="text-xs text-red-600">{errs[2]}</p>}
        </div>)}
      {step === 3 && (<div className="space-y-4">
          <div className="flex items-center justify-between rounded-2xl bg-forest-900 p-5 text-white"><div><p className="text-xs text-forest-200">Overall</p><p className="text-3xl font-bold">{rating} / 5</p><p className="text-sm text-sprout-300">{SCORE_LABEL[rating]}</p></div><SproutRating value={rating} showValue={false} size={22}/></div>
          <div className="grid gap-2 sm:grid-cols-2">{RATING_CRITERIA.map((c) => <div key={c} className="flex items-center justify-between rounded-2xl bg-white px-3.5 py-2.5 text-sm ring-1 ring-line"><span className="text-stone-600">{c}</span><b className="text-forest-900">{crit[c]}/5</b></div>)}</div>
          <p className="rounded-2xl bg-canvas p-3 text-sm text-stone-700">“{obs}”</p>
          {disc.trim() && <Callout tone="amber" icon={AlertTriangle} title="Discrepancy note">{disc.trim()}</Callout>}
          <Callout tone="amber" title="Check before you submit">Ratings can't be changed afterwards. The grower can view the result and their store rating updates.</Callout>
        </div>)}
    </Modal>);
}
/* ---------------- Growers ---------------- */
export function ProducersPage() {
    const { guide, go } = useWorkspace();
    const { db } = useStore();
    const tel = useTelemetry();
    const [q, setQ] = useState("");
    const [open, setOpen] = useState<string | null>(null);
    const ops = db.users.filter((u) => u.role === "operator" && u.status === "active").filter((u) => `${u.org} ${u.serialId} ${u.city} ${u.name}`.toLowerCase().includes(q.toLowerCase()));
    const sel = db.users.find((u) => u.id === open);
    const ch = sel ? chamberFor(db, sel.id) : undefined;
    const snap = ch ? tel.snapshotFor(ch.id) : null;
    return (<div className="space-y-6">
      <PageHeader title="Growers" guide={guide} description="Every verified grower, how their chamber is doing and their quality history." actions={<SearchInput value={q} onChange={setQ} placeholder="Farm, city, or name" className="w-full sm:w-64"/>}/>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {ops.map((u) => {
            const r = operatorRating(db, u.id);
            const c = chamberFor(db, u.id);
            const s = c ? tel.snapshotFor(c.id) : null;
            const l = db.listings.find((x) => x.operatorId === u.id);
            const active = db.batches.filter((b) => b.operatorId === u.id && ["soaking", "growing", "scheduled"].includes(b.stage)).length;
            const cardTitle = u.org || u.name || u.serialId;
            const cardSub = [u.org ? u.name : "", u.city, !u.org && !u.city ? u.serialId : ""].filter(Boolean).join(" · ");
            return (<Card key={u.id} onClick={() => setOpen(u.id)} className="overflow-hidden p-0">
              <div className="relative h-28"><img src={PHOTOS[l?.photo ?? "growing"]} alt="" className="h-full w-full object-cover"/><div className="absolute left-3 top-3"><Badge tone={s?.state === "live" ? "green" : s?.state === "stale" ? "amber" : "gray"} dot className="bg-white/95">{s?.state === "live" ? "Chamber online" : s?.state === "stale" ? "Signal delayed" : "Chamber offline"}</Badge></div></div>
              <div className="p-4">
                <p className="truncate font-bold text-forest-900">{cardTitle}</p>
                {cardSub && <p className="mt-0.5 truncate text-xs text-stone-500">{cardSub}</p>}
                <div className="mt-3 flex items-center justify-between gap-2 border-t border-line pt-3"><SproutRating value={r.avg} count={r.count} size={13}/><span className="shrink-0 text-xs text-stone-500">{active} growing</span></div>
              </div>
            </Card>);
        })}
      </div>
      {!ops.length && <EmptyState compact title="No growers match"/>}
      <Drawer open={!!sel} onClose={() => setOpen(null)} title={sel?.org || sel?.name || ""} subtitle={sel && [sel.org ? sel.name : "", sel.city, sel.serialId].filter(Boolean).join(" · ")}>
        {sel && (<div className="space-y-4">
            <div className="flex items-center gap-3 rounded-[22px] bg-white p-4 ring-1 ring-line"><Avatar name={sel.org || sel.name} size={48}/><div><SproutRating value={operatorRating(db, sel.id).avg} count={operatorRating(db, sel.id).count} size={17}/><p className="mt-1 text-xs text-stone-500">Average of finished quality checks</p></div></div>
            {ch && snap && (<div className="rounded-[22px] bg-white p-4 ring-1 ring-line">
                <div className="flex items-center justify-between"><p className="text-sm font-bold text-forest-900">{ch.name}</p><Badge tone={snap.state === "live" ? "green" : snap.state === "stale" ? "amber" : "gray"} dot>{snap.state === "live" ? "Online" : snap.state === "stale" ? "Delayed" : "Offline"}</Badge></div>
                <div className="mt-3 grid grid-cols-3 gap-2">{(["airTemp", "humidity", "freshTank"] as SensorKey[]).map((k) => <div key={k} className="rounded-xl bg-canvas p-2.5 text-center"><p className="tabular text-sm font-bold text-forest-900">{snap.reading[k] ?? "—"}<span className="text-[10px] text-stone-500">{SENSOR_META[k].unit}</span></p><p className="text-[10px] text-stone-500">{PLAIN[k].name}</p></div>)}</div>
                <p className="mt-2 text-[11px] text-stone-500">Last reading {snap.lastAt ? timeAgo(new Date(snap.lastAt).toISOString()) : "—"}</p>
              </div>)}
            <div><p className="mb-2 text-sm font-bold text-forest-900">Batches</p><div className="space-y-1.5">{db.batches.filter((b) => b.operatorId === sel.id).slice(0, 6).map((b) => <button key={b.id} onClick={() => go(`batches/${b.id}`)} className="flex w-full items-center justify-between rounded-2xl bg-white px-3 py-2.5 text-left text-xs ring-1 ring-line transition hover:ring-emerald-200"><span className="font-semibold text-forest-900">Tray {b.tray} · {b.id}</span><StageBadge b={b} p={profileById(db, b.profileId)}/></button>)}</div></div>
            <div><p className="mb-2 text-sm font-bold text-forest-900">Quality checks</p><div className="space-y-2">{db.evaluations.filter((e) => e.operatorId === sel.id && e.status === "completed").map((e) => <div key={e.id} className="rounded-2xl bg-white p-3 text-xs ring-1 ring-line"><div className="flex items-center justify-between"><span className="font-semibold text-forest-900">Batch {e.batchId}</span><SproutRating value={e.rating ?? null} size={11} showValue={false}/></div><p className="mt-1 text-stone-500">{e.observations}</p></div>)}</div></div>
          </div>)}
      </Drawer>
    </div>);
}
