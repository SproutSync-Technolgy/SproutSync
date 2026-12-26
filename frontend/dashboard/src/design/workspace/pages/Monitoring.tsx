import { ConnectDeviceCard } from "../ConnectedMachine";
import { useEffect, useState } from "react";
import { AlertTriangle, Bell, Camera, CheckCircle2, Cpu, Download, Droplet, Droplets, FileBarChart, FlaskConical, Gauge, HardDrive, Hand, Info, Printer, RotateCcw, Scale, Server, Waves, Wrench, type LucideIcon, } from "lucide-react";
import { PLAIN, READING_KEYS, SENSOR_META, can, fmtDate, fmtDateTime, fmtNum, fmtTime, pageLabel, plainRange, plainStatus, rangeFor, timeAgo, toCSV, downloadFile, v, type Alert, type Component, type IrrigationCycle, type Maintenance, type SensorKey, } from "../../lib/core";
import { useNow, useSearchParam } from "../../lib/hooks";
import { matchesStructuredQuery, useUrlTableState } from "../../lib/query";
import { approvedProfile, batchWater, chamberFor, dailyWater, useStore } from "../../lib/store";
import { LIVE_CHAMBER, useTelemetry } from "../../lib/telemetry";
import { bulkAcknowledgeAlerts } from "../../../data/workspace";
import { Badge, BulkActionBar, Button, Callout, Card, CardHeader, Chips, DataToolbar, Disclosure, Drawer, EmptyState, Field, InfoTip, Metric, Modal, PageHeader, Pagination, Rows, Segmented, Select, StatusDot, Table, TablePaginationBar, Tabs, Textarea, ToneIcon, cn, levelTone, useConfirm, useToast, type Tone, } from "../../components/kit";
import { BarsMini, Ring, TankBar, TrendChart, WaterChart } from "../../components/charts";
import { useWorkspace } from "../Workspace";
import { AlertActionModal, AlertCard, COLORS, ConditionCard, ConditionDrawer, WateringControl, plainReason } from "../parts";
/* ---------------- Conditions (readings) ---------------- */
export function ReadingsPage({ embedded = false }: { embedded?: boolean }) {
    const { role, page, guide } = useWorkspace();
    const { db, me } = useStore();
    const tel = useTelemetry();
    const toast = useToast();
    const p = approvedProfile(db);
    const own = chamberFor(db, me?.id);
    const options = role === "operator" ? db.chambers.filter(c=>c.operatorId === me?.id) : db.chambers;
    const [chamberId, setChamberId] = useState(role === "operator" ? own?.id ?? "" : LIVE_CHAMBER);
    const [sensor, setSensor] = useState<SensorKey>("airTemp");
    const [range, setRange] = useState<"live" | "24h">("24h");
    const [page2, setPage2] = useState(1);
    const [report, setReport] = useState(false);
    const [open, setOpen] = useState<SensorKey | null>(null);
    const snap = tel.snapshotFor(chamberId);
    const live = !!chamberId;
    const ch = db.chambers.find((c) => c.id === chamberId);
    const rows = [...tel.historyFor(chamberId)].reverse();
    const issues = READING_KEYS.map((k) => ({ k, st: plainStatus(p, k, snap.reading[k]) })).filter((x) => x.st.level !== "good");
    const csv = () => {
        const data = [["Chamber", "Aggregation", "Air °C", "Humidity %", "Fresh water %", "Water °C", "Light lux", "Wastewater %", "Recorded (Asia/Manila)"], ...rows.map((r, i) => [ch?.esp32Serial ?? chamberId, r.aggregation ?? "Recorded sample", r.airTemp ?? "", r.humidity ?? "", r.freshTank ?? "", r.waterTemp ?? "", r.light ?? "", r.wasteTank ?? "", fmtDateTime(new Date(r.t).toISOString())])];
        downloadFile(`sproutsync-conditions-${chamberId}.csv`, toCSV(data, ["SproutSync conditions export", "Recorded chamber readings; missing values remain blank", `Chamber ${chamberId} · exported ${new Date().toISOString()}`, "Units: °C, %RH, %, lux"]));
        toast({ title: "Spreadsheet downloaded", description: `${rows.length} recorded rows.` });
    };
    return (<div className="space-y-6">
      {!embedded ? (
        <PageHeader title={pageLabel(role, page)} guide={guide} description="What the sensors inside the chamber are feeling right now. Green is good, amber means take a look." actions={options.length > 1 && (<Select aria-label="Chamber" value={chamberId} onChange={(e) => setChamberId(e.target.value)} className="h-9 w-56 rounded-full text-xs font-semibold">{options.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>)}/>
      ) : options.length > 1 ? (
        <div className="flex items-center justify-end">
          <Select aria-label="Chamber" value={chamberId} onChange={(e) => setChamberId(e.target.value)} className="h-9 w-full rounded-full text-xs font-semibold sm:w-56">{options.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
        </div>
      ) : null}

      <div className={cn("flex flex-col gap-3 rounded-[24px] p-4 sm:flex-row sm:items-center sm:gap-4 sm:p-5", snap.state !== "live" ? "bg-stone-100" : issues.length ? "bg-gradient-to-r from-amber-50 to-white ring-1 ring-amber-200" : "bg-gradient-to-r from-emerald-50 to-white ring-1 ring-emerald-200")}>
        <div className="flex min-w-0 flex-1 items-start gap-3.5 sm:items-center">
          <ToneIcon icon={snap.state !== "live" ? Info : issues.length ? AlertTriangle : CheckCircle2} tone={snap.state !== "live" ? "gray" : issues.length ? "amber" : "green"} size="lg"/>
          <div className="min-w-0 flex-1">
            <p className="text-base font-bold text-forest-900 sm:text-lg">{snap.state === "offline" ? "This chamber is offline" : snap.state === "stale" ? "Readings are delayed" : issues.length ? `${issues.length} thing${issues.length === 1 ? "" : "s"} to look at` : "All conditions look good"}</p>
            <p className="mt-0.5 text-sm leading-snug text-stone-600">{snap.state === "offline" ? "No readings are arriving. They'll appear again when it reconnects." : issues.length ? issues.map((x) => `${PLAIN[x.k].name}: ${x.st.word.toLowerCase()}`).join(" · ") : "Warmth, moisture, water and darkness are all in their good range."}</p>
          </div>
        </div>
        <span className="inline-flex w-fit shrink-0 items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-stone-600 ring-1 ring-line"><StatusDot tone={snap.state === "live" ? "green" : snap.state === "stale" ? "amber" : "gray"} pulse={snap.state === "live"}/>{snap.state === "live" ? "Live · refreshed every 2 s" : snap.lastAt ? `Last reading ${timeAgo(new Date(snap.lastAt).toISOString())}` : "No data"}</span>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {READING_KEYS.map((k) => <ConditionCard key={k} k={k} value={snap.reading[k]} profile={p} lastAt={snap.lastAt} stale={snap.state !== "live"} onOpen={() => setOpen(k)}/>)}
      </div>

      <Card>
        <CardHeader icon={Gauge} title={`${PLAIN[sensor].name} over time`} description={live ? "The green band is the good range · gaps mean no reading came in" : "History is available for the selected chamber"} action={<Segmented size="sm" value={range} onChange={setRange} items={[{ id: "live", label: "Last 2 min" }, { id: "24h", label: "24 hours" }]}/>}/>
        <Chips className="mb-4" value={sensor} onChange={setSensor} options={READING_KEYS.map((k) => ({ id: k, label: PLAIN[k].name }))}/>
        {live ? <TrendChart data={range === "live" ? tel.trailFor(chamberId) : tel.historyFor(chamberId)} series={[{ key: sensor, label: PLAIN[sensor].name, color: COLORS[sensor], unit: ` ${SENSOR_META[sensor].unit}` }]} band={rangeFor(p, sensor)} xFormat={(t) => (range === "live" ? new Date(Number(t)).toLocaleTimeString("en-US", { minute: "2-digit", second: "2-digit" }) : fmtTime(new Date(Number(t)).toISOString()))} height={260}/> : <EmptyState compact icon={Gauge} title="No history for this chamber" description="Choose a chamber with recorded readings."/>}
        <p className="mt-3 text-xs text-stone-500">{plainRange(p, sensor)}.</p>
      </Card>

      {live && (<Disclosure title="More readings · water flow and tray weight">
          <div className="grid gap-3 sm:grid-cols-4">
            <div className="rounded-2xl bg-white p-3 ring-1 ring-line"><p className="flex items-center gap-1 text-[11px] text-stone-500">Water flow<InfoTip>Only measured while a tray is being watered.</InfoTip></p><p className="tabular text-lg font-bold text-forest-900">{tel.reading.flow ?? "—"} <span className="text-xs font-medium text-stone-500">L/min</span></p></div>
            {tel.mass.map((m, i) => <div key={i} className="rounded-2xl bg-white p-3 ring-1 ring-line"><p className="flex items-center gap-1 text-[11px] text-stone-500">Tray {i + 1} weight<InfoTip>Wet weight measured by the machine, including water held in the tray. Harvest weight is measured separately.</InfoTip></p><p className="tabular text-lg font-bold text-forest-900">{(m?.toFixed(2) ?? "—")} <span className="text-xs font-medium text-stone-500">kg</span></p></div>)}
          </div>
        </Disclosure>)}

      <Card className="p-0">
        <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div><h2 className="text-base font-bold text-forest-900">Recorded readings</h2><p className="text-xs text-stone-500">Recorded samples and labelled averages. Missing values remain blank.</p></div>
          <div className="flex gap-2"><Button variant="outline" size="sm" icon={Download} onClick={csv} disabled={!live}>Spreadsheet</Button><Button variant="outline" size="sm" icon={FileBarChart} onClick={() => setReport(true)} disabled={!live}>Summary</Button></div>
        </div>
        {live ? <>
          <Table head={["Recorded", "Air warmth", "Air moisture", "Clean water", "Water coolness", "Light", "Used water"]} minWidth={760}>
            {rows.slice((page2 - 1) * 8, page2 * 8).map((r, i) => (<tr key={r.t} className="hover:bg-canvas/60">
                <td className={cn("whitespace-nowrap px-4 py-2.5 font-semibold", page2 === 1 && i === 0 ? "text-emerald-700" : "text-forest-900")}>{fmtTime(new Date(r.t).toISOString())}<span className="ml-1 text-[10px] font-medium">· {r.aggregation}</span></td>
                {(["airTemp", "humidity", "freshTank", "waterTemp", "light", "wasteTank"] as const).map((k) => <td key={k} className="tabular whitespace-nowrap px-4 py-2.5">{r[k] ?? "—"}<span className="text-stone-500"> {SENSOR_META[k].unit}</span></td>)}
              </tr>))}
          </Table>
          <Pagination page={page2} pages={Math.ceil(rows.length / 8)} onChange={setPage2}/>
        </> : <EmptyState compact title="No saved readings to show" description={snap.state === "offline" ? "This chamber is offline. Readings appear after it reconnects." : "No readings were recorded in this period."}/>}
      </Card>

      <ConditionDrawer k={open} chamberId={chamberId} onClose={() => setOpen(null)}/>
      <TelemetryReport open={report} onClose={() => setReport(false)} chamberId={chamberId} chamberName={ch?.name ?? chamberId}/>
    </div>);
}
function TelemetryReport({ open, onClose, chamberName, chamberId }: {
    chamberId: string;
    open: boolean;
    onClose: () => void;
    chamberName: string;
}) {
    const tel = useTelemetry();
    const { db } = useStore();
    const p = approvedProfile(db);
    const stats = READING_KEYS.map((k) => {
        const vals = tel.historyFor(chamberId).map((h) => h[k as keyof typeof h] as number | null).filter((x): x is number => x !== null);
        const r = rangeFor(p, k);
        const inRange = r ? vals.filter((x) => x >= r[0] && x <= r[1]).length : vals.length;
        return { k, min: Math.min(...vals), max: Math.max(...vals), avg: vals.reduce((a, x) => a + x, 0) / (vals.length || 1), cov: vals.length, inRange };
    });
    return (<Modal open={open} onClose={onClose} size="lg" icon={FileBarChart} title="24-hour summary" description={`${chamberName} · last 24 hours · Asia/Manila time`} footer={<><Button variant="outline" size="sm" onClick={onClose}>Close</Button><Button size="sm" icon={Printer} onClick={() => window.print()}>Print or save as PDF</Button></>}>
      <div className="rounded-2xl border border-line p-4">
        <div className="flex items-center justify-between"><p className="text-sm font-extrabold text-emerald-800">SproutSync</p><Badge tone="amber">Recorded data</Badge></div>
        <Table head={["Condition", "Lowest", "Average", "Highest", "Records in reference range"]} minWidth={520} className="mt-3">
          {stats.map((s) => <tr key={s.k}><td className="px-4 py-2 font-semibold text-forest-900">{PLAIN[s.k].name}</td><td className="px-4 py-2">{s.cov ? fmtNum(s.min, 1) : "—"}</td><td className="px-4 py-2">{s.cov ? fmtNum(s.avg, 1) : "—"}</td><td className="px-4 py-2">{s.cov ? fmtNum(s.max, 1) : "—"} {SENSOR_META[s.k].unit}</td><td className="px-4 py-2">{s.inRange} of {s.cov}</td></tr>)}
        </Table>
        <p className="mt-3 text-[11px] text-stone-500">"Good range" uses the approved recipe (still being tested). It doesn't prove crop health or food safety.</p>
      </div>
    </Modal>);
}
/* ---------------- Watering ---------------- */
export function IrrigationPage() {
    const { role, guide } = useWorkspace();
    const { db, me, actions } = useStore();
    const tel = useTelemetry();
    const toast = useToast();
    const confirm = useConfirm();
    const now = useNow(30000);
    const p = approvedProfile(db);
    const chId = role === "operator" ? chamberFor(db, me?.id)?.id : LIVE_CHAMBER;
    const water = dailyWater(db, chId);
    const [batch, setBatch] = useState("all");
    const [limit, setLimit] = useState(8);
    const cycles = db.cycles.filter((c) => c.chamberId === chId && (batch === "all" || c.trays.some((t) => t.batchId === batch)));
    const batches = Array.from(new Set(db.cycles.filter((c) => c.chamberId === chId).flatMap((c) => c.trays.map((t) => t.batchId)).filter(Boolean))) as string[];
    const todayTrays = ([1, 2, 3] as const).map((tray) => ({ label: `Tray ${tray}`, value: Math.round(db.cycles.filter((c) => c.chamberId === chId && c.state === "completed" && new Date(c.at).toDateString() === new Date(now).toDateString()).reduce((a, c) => a + (c.trays.find((t) => t.tray === tray)?.deliveredL ?? 0), 0) * 100) / 100, color: ["#3B82F6", "#60A5FA", "#93C5FD"][tray - 1] }));
    const totalCycles = water.series.reduce((a, d) => a + d.cycles, 0);
    const avgCycle = totalCycles ? water.total / totalCycles : 0;
    const operator = can(role, "irrigation.control");
    const fresh = tel.reading.freshTank, waste = tel.reading.wasteTank;
    const fs = plainStatus(p, "freshTank", fresh), ws = plainStatus(p, "wasteTank", waste);
    const harvested = db.batches.filter((b) => b.chamberId === chId && b.harvest);
    const harvestKg = harvested.reduce((a, b) => a + (b.harvest?.marketableKg ?? 0), 0);
    const perKg = harvestKg > 0 ? harvested.reduce((a, b) => a + batchWater(db, b.id), 0) / harvestKg : null;
    const tank = async (key: "freshTank" | "wasteTank", pct: number, label: string, title: string, note: string) => {
        if (await confirm({ title, description: note, confirmLabel: "Yes, save it" })) {
            const saved = await actions.recordTankEvent(key,label);
            if(saved.ok) toast({ title: "Recorded", description: "Your note is saved; measured tank levels still come from the controller." });
        }
    };
    return (<div className="space-y-6">
      <PageHeader title="Watering" guide={guide} description={`Review recorded watering and control your chamber’s pump and valve. Clean water and used water stay separate.`}/>
      <div className="grid gap-5 xl:grid-cols-[1.25fr_1fr]">
        <WateringControl />
        <Card>
          <CardHeader icon={Waves} tone="blue" title="Water tanks" description="Reported levels · tank capacity is not configured" info="Check both tanks before watering. A dashed line shows the configured threshold when available."/>
          <div className="grid gap-6 sm:grid-cols-2">
            <div><TankBar pct={fresh} label="Clean water"  tone={fs.level === "act" ? "red" : fs.level === "watch" ? "amber" : "cyan"} limit={p?.lowFreshPct} limitLabel={`Pauses below ${p?.lowFreshPct}%`}/><Badge tone={levelTone(fs.level)} dot className="mt-3">{fs.word}</Badge></div>
            <div><TankBar pct={waste} label="Used water"  tone={ws.level === "act" ? "red" : ws.level === "watch" ? "amber" : "slate"} limit={p?.highWastePct} limitLabel={`Pauses above ${p?.highWastePct}%`}/><Badge tone={levelTone(ws.level)} dot className="mt-3">{ws.word}</Badge></div>
          </div>
          {operator && (<div className="mt-5 flex flex-wrap gap-2 border-t border-line pt-4">
              <Button size="sm" variant="soft" icon={Droplets} onClick={() => tank("freshTank", 96, "Recorded fresh-water refill", "Did you refill the clean water?", "We'll note the refill in your activity history.")}>I refilled clean water</Button>
              <Button size="sm" variant="soft" icon={Waves} onClick={() => tank("wasteTank", 5, "Recorded wastewater emptied", "Did you empty the used water?", "Pour it down a drain — it's never reused on sprouts.")}>I emptied used water</Button>
              <></>
            </div>)}
        </Card>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="Used today" value={water.today.toFixed(2)} unit="L" icon={Droplets} tone="blue" hint={`${water.todayCycles} waterings so far`}/>
        <Metric label="Used this week" value={water.total.toFixed(1)} unit="L" icon={Droplet} tone="blue" hint="Last 7 full days" info="Only water used for rinsing the trays. Recorded watering events only."/>
        <Metric label="Per watering" value={avgCycle.toFixed(2)} unit="L" icon={Gauge} tone="cyan" hint="Average across all trays"/>
        <Metric label="Water per kg harvested" value={perKg === null ? "—" : perKg.toFixed(2)} unit={perKg === null ? undefined : "L"} icon={Scale} tone="green" hint={perKg === null ? "Shows after your first harvest" : "Lower means more efficient"} info="Rinse water used by finished batches divided by the kilos of good sprouts you harvested from them."/>
      </div>
      <div className="grid gap-5 xl:grid-cols-[1.4fr_1fr]">
        <Card><CardHeader icon={Droplets} tone="blue" title="Water used per day" description="The same records feed your batches and reports"/><WaterChart data={water.series} height={240}/></Card>
        <Card>
          <CardHeader title="Today by tray" description="Litres used by each tray today" info="One shared flow sensor measures the water. Each tray's share is counted while its own valve is open."/>
          <BarsMini data={todayTrays} height={170}/>
          <p className="mt-3 text-[11px] text-stone-500">Empty trays aren't watered, so they use no water.</p>
        </Card>
      </div>
      <Card className="p-0">
        <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div><h2 className="text-base font-bold text-forest-900">Watering history</h2><p className="text-xs text-stone-500">Every watering, how much water each tray got and whether it drained</p></div>
          <Select aria-label="Filter by batch" value={batch} onChange={(e) => { setBatch(e.target.value); setLimit(8); }} className="h-9 w-48 rounded-full text-xs"><option value="all">All batches</option>{batches.map((b) => <option key={b} value={b}>Batch {b}</option>)}</Select>
        </div>
        <div className="space-y-2 px-5 pb-5">
          {cycles.length ? cycles.slice(0, limit).map((c) => <CycleRow key={c.id} c={c}/>) : <EmptyState compact icon={Droplets} title="No waterings yet" description="They appear after the first scheduled or extra watering."/>}
          {cycles.length > limit && <Button variant="ghost" size="sm" block onClick={() => setLimit((l) => l + 10)}>Show more ({cycles.length - limit})</Button>}
        </div>
      </Card>
    </div>);
}
function CycleRow({ c }: {
    c: IrrigationCycle;
}) {
    const [open, setOpen] = useState(false);
    const total = c.trays.reduce((a, t) => a + t.deliveredL, 0);
    const drainIssue = c.trays.some((t) => t.drainage === "failed");
    const tone: Tone = c.state !== "completed" ? "red" : drainIssue ? "amber" : "blue";
    return (<div className="rounded-2xl border border-line bg-white">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-center gap-3 p-3 text-left">
        <ToneIcon icon={c.state === "completed" ? Droplets : AlertTriangle} tone={tone} size="sm"/>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold text-forest-900">{c.state === "completed" ? `${c.source === "manual" ? "Extra watering" : "Scheduled watering"} · ${total.toFixed(2)} L` : c.state === "rejected" ? "Watering didn't run" : "Watering took too long"}</span>
          <span className="block truncate text-xs text-stone-500">{fmtDateTime(c.at)} · {c.state === "completed" ? `${c.trays.map((t) => `Tray ${t.tray}`).join(", ")}` : plainReason(c.reason ?? "")}</span>
        </span>
        <Badge tone={tone === "blue" ? "green" : tone}>{c.state === "completed" ? (drainIssue ? "A tray didn't drain" : "Recorded") : c.state === "rejected" ? "Blocked for safety" : "Timed out"}</Badge>
      </button>
      {open && c.trays.length > 0 && (<div className="grid gap-2 border-t border-line p-3 sm:grid-cols-3">
          {c.trays.map((t) => <div key={t.tray} className="rounded-xl bg-canvas px-3 py-2 text-xs"><p className="font-semibold text-forest-900">Tray {t.tray}{t.batchId ? ` · ${t.batchId}` : ""}</p><p className="text-stone-500">{t.deliveredL.toFixed(2)} L in {t.durationS} s · {t.drainage === "verified" ? "drained" : t.drainage === "failed" ? "didn't drain" : "skipped"}</p></div>)}
        </div>)}
    </div>);
}
/* ---------------- Alerts ---------------- */
export function AlertsPage() {
    const { role, guide } = useWorkspace();
    const { db, me, actions, refresh } = useStore();
    const toast = useToast();
    const confirm = useConfirm();
    const p = approvedProfile(db);
    const chId = chamberFor(db, me?.id)?.id;
    const scope = role === "operator" ? db.alerts.filter((a) => a.chamberId === chId) : db.alerts;
    const [tab, setTab] = useState<"active" | "acknowledged" | "resolved" | "all">("active");
    const [sev, setSev] = useState<"all" | "critical" | "warning">("all");
    const [selectedIds, setSelectedIds] = useState<string[]>([]);
    const [bulkBusy, setBulkBusy] = useState(false);
    const table = useUrlTableState({ defaultLimit: 20, paramPrefix: "al" });
    const [action, setAction] = useState<{
        a: Alert;
        mode: "ack" | "resolve";
    } | null>(null);
    const list = scope
        .filter((a) => tab === "all" || a.state === tab)
        .filter((a) => sev === "all" || a.severity === sev)
        .filter((a) => {
            const place = db.chambers.find((c) => c.id === a.chamberId)?.name ?? "";
            return matchesStructuredQuery(table.parsed, {
                text: `${a.id} ${a.title} ${a.source} ${a.recommendation} ${place}`,
                fields: { severity: a.severity, status: a.state },
                date: a.lastAt,
            });
        })
        .sort((a, b) => {
            if (a.severity !== b.severity) return a.severity === "critical" ? -1 : 1;
            return b.lastAt.localeCompare(a.lastAt);
        });
    const paged = list.slice((table.page - 1) * table.limit, table.page * table.limit);
    const canAck = can(role, "alert.acknowledge");
    const isAdmin = role === "admin";
    const activeSelectable = paged.filter((a) => a.state === "active");
    const toggleSelect = (id: string) => setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
    const runBulkAck = async () => {
        if (!selectedIds.length) return;
        const ok = await confirm({
            title: `Acknowledge ${selectedIds.length} alert${selectedIds.length === 1 ? "" : "s"}?`,
            description: "Selected active alerts will be marked as being handled and recorded in the audit trail.",
            confirmLabel: "Acknowledge selected",
        });
        if (!ok) return;
        setBulkBusy(true);
        try {
            const numericIds = selectedIds.map((id) => Number(id.replace(/\D/g, ""))).filter((n) => Number.isFinite(n) && n > 0);
            if (isAdmin && numericIds.length === selectedIds.length) {
                try {
                    const res = await bulkAcknowledgeAlerts(numericIds);
                    toast({ title: `${res.updated_count} alert${res.updated_count === 1 ? "" : "s"} acknowledged` });
                    setSelectedIds([]);
                    await refresh();
                    return;
                } catch {
                    /* fall back to per-alert workflow action if synthetic IDs */
                }
            }
            let done = 0;
            for (const id of selectedIds) {
                const r = await actions.ackAlert(id);
                if (r.ok) done += 1;
            }
            toast({ title: `${done} alert${done === 1 ? "" : "s"} acknowledged` });
            setSelectedIds([]);
        } finally {
            setBulkBusy(false);
        }
    };
    const count = (s: Alert["state"]) => scope.filter((a) => a.state === s).length;
    const rules: [
        string,
        string,
        string
    ][] = p ? [
        ["Air warmth outside", `${p.ranges.airTemp[0]}–${p.ranges.airTemp[1]} °C`, "Heads-up"],
        ["Air moisture outside", `${p.ranges.humidity[0]}–${p.ranges.humidity[1]} %`, "Heads-up"],
        ["Water coolness outside", `${p.ranges.waterTemp[0]}–${p.ranges.waterTemp[1]} °C`, "Heads-up"],
        ["Clean water below", `${p.lowFreshPct}% — watering pauses`, "Urgent"],
        ["Used water above", `${p.highWastePct}% — watering pauses`, "Urgent"],
        ["A tray doesn't drain", "within 90 seconds", "Heads-up"],
        ["A sensor stops sending", "no reading arrives", "Heads-up or urgent"],
    ] : [];
    return (<div className="space-y-6">
      <PageHeader title="Alerts" guide={guide} description="When something in the chamber needs a look, it shows up here with what happened and what to do."/>
      {!canAck && !isAdmin && <Callout tone="blue">You can see alerts. Only the chamber's grower can say "I'm on it" or mark them fixed.</Callout>}
      <Card className="overflow-hidden p-0">
        <DataToolbar
          q={table.q}
          onQChange={table.setQ}
          placeholder="Search alerts or type severity:critical"
          syntaxHint="Try severity:critical, severity:warning, or after:2026-12-01"
          onAddToken={table.addToken}
          onRemoveToken={table.removeToken}
          onClearAll={table.clearQuery}
          filterGroups={[
            { key: "severity", label: "Severity", options: [{ value: "critical", label: "Urgent" }, { value: "warning", label: "Heads-up" }] },
          ]}
          left={<Tabs value={tab} onChange={(next) => { setTab(next); table.setPage(1); setSelectedIds([]); }} items={[{ id: "active", label: "Needs action", count: count("active") }, { id: "acknowledged", label: "Being handled", count: count("acknowledged") }, { id: "resolved", label: "Fixed", count: count("resolved") }, { id: "all", label: "All", count: scope.length }]}/>}
          right={<Chips value={sev} onChange={(next) => { setSev(next); table.setPage(1); }} options={[{ id: "all", label: "Any level" }, { id: "critical", label: "Urgent" }, { id: "warning", label: "Heads-up" }]}/>}
        />
        {(isAdmin || canAck) && (
          <BulkActionBar count={selectedIds.length} onClear={() => setSelectedIds([])}>
            <Button size="xs" loading={bulkBusy} icon={CheckCircle2} onClick={runBulkAck}>Acknowledge selected</Button>
          </BulkActionBar>
        )}
        <div className="p-4">
          {(isAdmin || canAck) && activeSelectable.length > 0 && (
            <div className="mb-3 flex items-center justify-between text-xs text-stone-500">
              <label className="inline-flex cursor-pointer items-center gap-2 font-semibold text-forest-800">
                <input
                  type="checkbox"
                  checked={activeSelectable.every((a) => selectedIds.includes(a.id))}
                  onChange={(e) => setSelectedIds(e.target.checked ? activeSelectable.map((a) => a.id) : [])}
                  className="h-4 w-4 rounded accent-emerald-600"
                />
                Select all active alerts on this page ({activeSelectable.length})
              </label>
              <span>Urgent alerts pinned first</span>
            </div>
          )}
          <div className="grid gap-3 lg:grid-cols-2">
            {paged.length ? paged.map((a) => (
              <div key={a.id} className="relative">
                {(isAdmin || canAck) && a.state === "active" && (
                  <label className="absolute right-3.5 top-3.5 z-10 grid h-6 w-6 cursor-pointer place-items-center rounded-md bg-white/90 shadow-xs ring-1 ring-line">
                    <input
                      type="checkbox"
                      aria-label={`Select alert ${a.title}`}
                      checked={selectedIds.includes(a.id)}
                      onChange={() => toggleSelect(a.id)}
                      className="h-4 w-4 rounded accent-emerald-600"
                    />
                  </label>
                )}
                <AlertCard a={a} place={role !== "operator" ? db.chambers.find((c) => c.id === a.chamberId)?.name : undefined} onAck={canAck ? () => setAction({ a, mode: "ack" }) : undefined} onResolve={canAck ? () => setAction({ a, mode: "resolve" }) : undefined}/>
              </div>
            ))
                : <div className="lg:col-span-2"><EmptyState icon={CheckCircle2} title={tab === "active" ? "Nothing needs action" : "No alerts here"} description="If a sensor is offline it can't raise alerts, so keep an eye on the connection too."/></div>}
          </div>
        </div>
        <TablePaginationBar page={table.page} limit={table.limit} total={list.length} onPageChange={table.setPage} onLimitChange={table.setLimit} pageSizes={[10, 20, 50]} noun="alerts"/>
      </Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <Disclosure title="How alerts work">
          <ol className="space-y-2.5 text-sm text-stone-600">{[[Bell, "An alert appears when a reading leaves its good range or a part acts up."], [Hand, "Press “I'm on it” so everyone knows someone is handling it."], [CheckCircle2, "Fix the problem, then press “Mark as fixed” and say what you did."]].map(([I, t], i) => { const Icon = I as LucideIcon; return <li key={i} className="flex gap-2.5"><Icon className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600"/>{t as string}</li>; })}</ol>
          <p className="mt-3 text-[11px] text-stone-500">Opening a notification only marks it as read — it doesn't handle the alert. Urgent alerts stay until they're fixed.</p>
        </Disclosure>
        <Disclosure title="What triggers an alert">
          <ul className="divide-y divide-line">{rules.map(([w, t, s]) => <li key={w} className="flex items-center justify-between gap-3 py-2 text-xs"><span className="text-forest-900"><b className="font-semibold">{w}</b> {t}</span><Badge tone={s.startsWith("Urgent") ? "red" : "amber"}>{s}</Badge></li>)}</ul>
          <p className="mt-2 text-[11px] text-stone-500">From the approved growing recipe v{p?.version ?? "—"} (still being tested).</p>
        </Disclosure>
      </div>
      <AlertActionModal alert={action?.a ?? null} mode={action?.mode ?? "ack"} onClose={() => setAction(null)}/>
    </div>);
}
/* ---------------- Machine & repairs ---------------- */
const KIND_ICON: Record<Component["kind"], LucideIcon> = { controller: Cpu, gateway: Server, pump: Droplets, valve: Droplet, sensor: Gauge, storage: HardDrive };
export const partName = (c: Component) => {
    const n = c.name;
    if (/ESP32/i.test(n))
        return "Controller";
    if (/Raspberry/i.test(n))
        return "Hub";
    if (/pump/i.test(n))
        return "Water pump";
    const valve = n.match(/Tray (\d)/);
    if (/valve/i.test(n) && valve)
        return `Tray ${valve[1]} water valve`;
    if (/Flow/i.test(n))
        return "Water flow sensor";
    if (/Air temperature/i.test(n))
        return "Air warmth & moisture sensor";
    if (/Water temperature/i.test(n))
        return "Water coolness sensor";
    if (/Light/i.test(n))
        return "Darkness sensor";
    if (/Fresh-water/i.test(n))
        return "Clean-water level sensor";
    if (/Wastewater/i.test(n))
        return "Used-water level sensor";
    if (/load cells/i.test(n))
        return "Tray weight sensors";
    if (/Drainage/i.test(n))
        return "Drain check sensors";
    if (/SD card/i.test(n))
        return "Memory card";
    return n;
};
const partWhat = (c: Component) => ({ controller: "The machine's brain: it reads the sensors, runs the watering schedule and applies the safety stops.", gateway: "Saves all records and connects the chamber to the internet and this app.", pump: "Pushes clean water from the top tank to the spray nozzles.", valve: "Opens to let water spray onto its tray, one tray at a time.", sensor: "Measures something inside the chamber and reports it every few seconds.", storage: "Keeps readings safe when the internet is down, until they can be sent." })[c.kind];
const STATUS: Record<Component["status"], {
    label: string;
    tone: Tone;
}> = { ok: { label: "Working", tone: "green" }, fault: { label: "Problem", tone: "red" }, maintenance: { label: "Repair asked", tone: "amber" }, offline: { label: "No signal", tone: "gray" } };
export function DevicesPage() {
    const { role, guide } = useWorkspace();
    const { db, me, actions } = useStore();
    const tel = useTelemetry();
    const toast = useToast();
    const ch = role === "operator" ? chamberFor(db, me?.id) : db.chambers.find((c) => c.id === LIVE_CHAMBER);
    const comps = db.components.filter((c) => c.chamberId === ch?.id);
    const records = db.maintenance.filter((m) => m.chamberId === ch?.id);
    const [modal, setModal] = useState<{
        componentId?: string;
    } | null>(null);
    const [part, setPart] = useState<string | null>(null);
    const focus = useSearchParam("component");
    useEffect(() => {
        if (focus)
            setModal({ componentId: focus });
    }, [focus]);
    const statusOf = (c: Component): Component["status"] => (c.sensorKey && tel.faults[c.sensorKey] ? "offline" : c.status);
    const ok = comps.filter((c) => statusOf(c) === "ok").length;
    const canFix = can(role, "maintenance.record");
    const groups: {
        label: string;
        kinds: Component["kind"][];
    }[] = [{ label: "Brain & records", kinds: ["controller", "gateway", "storage"] }, { label: "Watering parts", kinds: ["pump", "valve"] }, { label: "Sensors", kinds: ["sensor"] }];
    const sel = comps.find((c) => c.id === part);
    return (<div className="space-y-6">
      <PageHeader title={role === "operator" ? "Machine & repairs" : "Machine"} guide={guide} description="Every part of the chamber and whether it's working. Something broken? Ask for a repair in a few taps." actions={canFix && <Button icon={Wrench} onClick={() => setModal({})}>Ask for a repair</Button>}/>
      {role === "operator" && <ConnectDeviceCard/>}
      {ch && (<div className="grid gap-5 lg:grid-cols-[1fr_1.4fr]">
          <div className="flex items-center gap-5 rounded-[24px] bg-forest-900 ss-grain p-6 text-white">
            <Ring pct={comps.length ? ok / comps.length : 0} size={96} stroke={9} color="#D4F27A" track="rgba(255,255,255,0.12)"><span className="block text-2xl font-bold">{ok}</span><span className="block text-[10px] text-forest-200">of {comps.length}</span></Ring>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-sprout-300">Machine health</p>
              <p className="mt-1 text-xl font-bold">{comps.length - ok === 0 ? "Every part is working" : `${comps.length - ok} part${comps.length - ok === 1 ? "" : "s"} need${comps.length - ok === 1 ? "s" : ""} a look`}</p>
              <p className="mt-1 text-sm text-forest-100">{ch.name}</p>
            </div>
          </div>
          <Card className="grid gap-3 sm:grid-cols-3">
            {[[Cpu, "Controller", ch.paired ? "Connected" : "Not connected", ch.paired ? "green" : "gray", `Serial ${ch.esp32Serial} · software ${ch.firmware}`], [Server, "Hub", tel.link === "offline" ? "Offline" : "Online", tel.link === "offline" ? "red" : "green", `Address ${ch.gateway}`], [HardDrive, "Saved offline", `${tel.queued} reading${tel.queued === 1 ? "" : "s"}`, tel.queued ? "amber" : "green", "Waiting to be sent when the internet is back"]].map(([I, k, val, tone, tip]) => { const Icon = I as LucideIcon; return <div key={k as string} className="rounded-2xl bg-canvas p-3.5"><div className="flex items-center justify-between"><ToneIcon icon={Icon} tone={tone as Tone} size="sm"/><InfoTip>{tip as string}</InfoTip></div><p className="mt-2 text-[11px] text-stone-500">{k as string}</p><p className="text-sm font-bold text-forest-900">{val as string}</p></div>; })}
          </Card>
        </div>)}
      {groups.map((g) => {
            const list = comps.filter((c) => g.kinds.includes(c.kind));
            if (!list.length)
                return null;
            return (<section key={g.label}>
            <h2 className="mb-3 text-base font-bold text-forest-900">{g.label}</h2>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {list.map((c) => {
                    const s = STATUS[statusOf(c)];
                    const due = c.calibrationDue ? Math.ceil((new Date(c.calibrationDue).getTime() - Date.now()) / 864e5) : null;
                    return (<Card key={c.id} onClick={() => setPart(c.id)} className={cn("p-4", s.tone === "red" && "border-red-200", s.tone === "amber" && "border-amber-200")}>
                    <div className="flex items-start justify-between gap-2"><ToneIcon icon={KIND_ICON[c.kind]} tone={s.tone === "green" ? "green" : s.tone} size="sm"/><Badge tone={s.tone} dot>{s.label}</Badge></div>
                    <p className="mt-3 text-sm font-bold text-forest-900">{partName(c)}</p>
                    <p className="mt-0.5 line-clamp-2 text-xs text-stone-500">{c.note ?? partWhat(c)}</p>
                    {due !== null && due <= 14 && <p className="mt-2 text-[11px] font-semibold text-amber-700">Check-up due in {due} days</p>}
                  </Card>);
                })}
            </div>
          </section>);
        })}
      {!comps.length && <Card><EmptyState icon={Cpu} title="No parts listed yet" description="The parts list appears when the controller reports its capabilities."/></Card>}
      <Card>
        <CardHeader icon={Wrench} title="Repairs" description="Repair requests and fixes you recorded"/>
        {records.length ? <ul className="space-y-2">{records.map((m) => <RepairItem key={m.id} m={m} canClose={canFix} onClose={async () => {
                    const r = await actions.closeMaintenance(m.id);
                    if (r.ok)
                        toast({ title: "Repair marked as done", description: "Your repair record is closed. Equipment status still comes from controller packets." });
                }}/>)}</ul> : <EmptyState compact icon={Wrench} title="No repairs yet"/>}
      </Card>
      <PartDrawer c={sel ?? null} status={sel ? statusOf(sel) : "ok"} onClose={() => setPart(null)} onRepair={() => { const id = sel?.id; setPart(null); setModal({ componentId: id }); }}/>
      <MaintenanceModal open={!!modal} componentId={modal?.componentId} onClose={() => setModal(null)}/>
    </div>);
}
function PartDrawer({ c, status, onClose, onRepair }: {
    c: Component | null;
    status: Component["status"];
    onClose: () => void;
    onRepair: () => void;
}) {
    const { db, role, actions } = useStore();
    const tel = useTelemetry();
    const toast = useToast();
    const confirm = useConfirm();
    const s = STATUS[status];
    const tickets = c ? db.maintenance.filter((m) => m.componentId === c.id) : [];
    const canFix = can(role ?? undefined, "maintenance.record");
    
    return (<Drawer open={!!c} onClose={onClose} title={c ? partName(c) : ""} subtitle={c && <Badge tone={s.tone} dot>{s.label}</Badge>} footer={c && canFix ? <><Button size="sm" icon={Wrench} onClick={onRepair}>Ask for a repair</Button></> : undefined}>
      {c && (<div className="space-y-4">
          <Callout tone="blue" icon={Info} title="What this part does">{partWhat(c)}</Callout>
          {c.note && <Callout tone={status === "fault" ? "red" : "amber"} title="Latest note">{c.note}</Callout>}
          <Rows rows={[["Last checked", timeAgo(c.lastCheckAt)], ...(c.calibrationDue ? [["Next check-up", fmtDate(c.calibrationDue)] as [
                        string,
                        string
                    ]] : []), ...(c.sensorKey ? [["Measures", PLAIN[c.sensorKey].name] as [
                        string,
                        string
                    ]] : [])]}/>
          {tickets.length > 0 && <div><p className="mb-2 text-sm font-bold text-forest-900">Repairs for this part</p><div className="space-y-2">{tickets.map((t) => <div key={t.id} className="flex items-center justify-between gap-2 rounded-2xl bg-white p-3 text-xs ring-1 ring-line"><span className="min-w-0 truncate text-stone-600">{t.issue}</span><Badge tone={t.status === "closed" ? "green" : "amber"}>{t.status === "closed" ? "Done" : "Open"}</Badge></div>)}</div></div>}
          <Disclosure><Rows rows={[["Technical name", c.name], ["Part code", c.id], ["Type", c.kind], ["Details", c.detail]]}/></Disclosure>
        </div>)}
    </Drawer>);
}
function RepairItem({ m, canClose, onClose }: {
    m: Maintenance;
    canClose: boolean;
    onClose: () => void;
}) {
    const { db } = useStore();
    const c = db.components.find((x) => x.id === m.componentId);
    const done = m.status === "closed";
    return (<li className="flex flex-col gap-3 rounded-2xl border border-line p-3.5 sm:flex-row sm:items-center">
      <ToneIcon icon={done ? CheckCircle2 : Wrench} tone={done ? "green" : m.priority === "high" ? "red" : "amber"} size="sm"/>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5"><p className="text-sm font-semibold text-forest-900">{c ? partName(c) : m.componentId}</p><Badge tone={m.kind === "request" ? "blue" : "gray"}>{m.kind === "request" ? "Repair request" : "Fix recorded"}</Badge>{!done && <Badge tone={m.priority === "high" ? "red" : m.priority === "medium" ? "amber" : "gray"}>{m.priority === "high" ? "Urgent" : m.priority === "medium" ? "Soon" : "Whenever"}</Badge>}{m.photo && <Badge tone="violet" icon={Camera}>Photo</Badge>}</div>
        <p className="mt-1 text-xs text-stone-600">{m.issue}</p>
        <p className="mt-0.5 text-[11px] text-stone-500">{m.by} · {fmtDateTime(m.at)}</p>
      </div>
      {canClose && !done ? <Button size="xs" variant="soft" icon={CheckCircle2} onClick={onClose}>Mark done</Button> : <Badge tone={done ? "green" : "amber"} dot>{done ? "Done" : "Open"}</Badge>}
    </li>);
}
export function MaintenanceModal({ open, componentId, onClose }: {
    open: boolean;
    componentId?: string;
    onClose: () => void;
}) {
    const { db, me, actions } = useStore();
    const toast = useToast();
    const ch = chamberFor(db, me?.id);
    const comps = db.components.filter((c) => c.chamberId === ch?.id);
    const [f, setF] = useState({ componentId: componentId ?? comps[0]?.id ?? "", kind: "request" as Maintenance["kind"], issue: "", priority: "medium" as Maintenance["priority"], photo: null as File | null });
    const [touched, setTouched] = useState(false);
    const [photoErr, setPhotoErr] = useState("");
    useEffect(() => {
        if (open) {
            setF({ componentId: componentId ?? comps[0]?.id ?? "", kind: "request", issue: "", priority: comps.find((c) => c.id === componentId)?.status === "fault" ? "high" : "medium", photo: null });
            setTouched(false);
            setPhotoErr("");
        }
    }, [open, componentId]); // eslint-disable-line react-hooks/exhaustive-deps
    const err = v.minLen(f.issue, 10, "Description");
    const pickPhoto = (file?: File) => {
        if (!file)
            return;
        if (!/^image\/(png|jpe?g|webp)$/.test(file.type))
            return setPhotoErr("Use a PNG, JPG or WEBP picture.");
        if (file.size > 5 * 1024 * 1024)
            return setPhotoErr("Pictures must be 5 MB or smaller.");
        setPhotoErr("");
        setF((s) => ({ ...s, photo: file }));
    };
    const submit = async () => {
        setTouched(true);
        if (err)
            return;
        const r = await actions.addMaintenance({ componentId: f.componentId, kind: f.kind, issue: f.issue, priority: f.priority, photo: !!f.photo });
        if (r.ok)
            toast({ title: f.kind === "request" ? "Repair request sent" : "Fix recorded", description: f.kind === "request" ? "The part shows 'Repair asked' until it's done." : "Added to the repair history." });
        onClose();
    };
    return (<Modal open={open} onClose={onClose} icon={Wrench} title={f.kind === "request" ? "Ask for a repair" : "Record a fix"} description="Tell us which part and what's going on." footer={<><Button variant="outline" size="sm" onClick={onClose}>Cancel</Button><Button size="sm" onClick={submit}>{f.kind === "request" ? "Send request" : "Save fix"}</Button></>}>
      <div className="space-y-4">
        <Segmented value={f.kind} onChange={(k) => setF({ ...f, kind: k })} items={[{ id: "request", label: "Something's wrong" }, { id: "record", label: "I already fixed it" }]} className="w-full"/>
        <Field label="Which part?" htmlFor="mt-c" required><Select id="mt-c" value={f.componentId} onChange={(e) => setF({ ...f, componentId: e.target.value })}>{comps.map((c) => <option key={c.id} value={c.id}>{partName(c)}{c.status !== "ok" ? ` (${STATUS[c.status].label.toLowerCase()})` : ""}</option>)}</Select></Field>
        <Field label={f.kind === "request" ? "What's wrong?" : "What did you do?"} htmlFor="mt-i" required error={touched ? err : ""}><Textarea id="mt-i" value={f.issue} maxLength={400} onChange={(e) => setF({ ...f, issue: e.target.value })} placeholder={f.kind === "request" ? "e.g. Tray 2 valve opens slowly; maybe dirt in the filter." : "e.g. Cleaned the valve filter and tested it."} error={touched ? err : ""}/></Field>
        <Field label="How soon?"><Segmented value={f.priority} onChange={(x) => setF({ ...f, priority: x })} items={[{ id: "low", label: "Whenever" }, { id: "medium", label: "Soon" }, { id: "high", label: "Urgent" }]}/></Field>
        <Field label="Photo" optional error={photoErr} hint={f.photo ? `${f.photo.name} · ${(f.photo.size / 1024).toFixed(0)} KB` : "PNG, JPG or WEBP up to 5 MB"}>
          <label className="flex cursor-pointer items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-line px-3 py-4 text-xs font-semibold text-stone-600 hover:border-emerald-300 hover:bg-emerald-50/40"><Camera className="h-4 w-4"/>{f.photo ? "Change photo" : "Add a photo"}<input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => pickPhoto(e.target.files?.[0])}/></label>
        </Field>
        <p className="text-[11px] text-stone-500">Logged by {me?.name ?? "—"} for {ch?.name ?? "your chamber"}.</p>
      </div>
    </Modal>);
}
