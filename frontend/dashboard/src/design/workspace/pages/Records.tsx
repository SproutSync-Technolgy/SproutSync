import { useState } from "react";
import { Ban, Bell, ClipboardCheck, Download, Droplets, FileBarChart, FlaskConical, History, Info, Layers, LifeBuoy, Scale, ScrollText, Sprout, Wifi, Wrench, type LucideIcon } from "lucide-react";
import { STAGE_META, batchProgress, fmtDateTime, fmtTime, toCSV, downloadFile, type LogEvent } from "../../lib/core";
import { matchesStructuredQuery, usePersistedState, useUrlTableState } from "../../lib/query";
import { batchWater, chamberFor, dailyWater, profileById, scopeBatches, useStore, userById } from "../../lib/store";
import { LIVE_CHAMBER } from "../../lib/telemetry";
import { Badge, Button, Callout, Card, CardHeader, Chips, DataToolbar, Disclosure, EmptyState, Metric, PageHeader, SearchInput, SectionTitle, Segmented, Select, Table, TablePaginationBar, Tabs, ToneIcon, cn, useToast, type TableDensity, type Tone } from "../../components/kit";
import { WaterChart } from "../../components/charts";
import { EvaluatorTrendStrip, GrowerTrendStrip, PlatformTrendStrip } from "../../components/trends";
import { useWorkspace } from "../Workspace";
const META = (scope: string, period: string) => ["SproutSync export · RECORDED DATA", `Scope: ${scope} · period: ${period}`, "Timezone: Asia/Manila · units: L, kg, °C, %RH", `Generated ${new Date().toISOString()}`];
/* ---------------- Reports ---------------- */
export function ReportsPage({ embedded = false }: { embedded?: boolean }) {
    const { role, guide, go } = useWorkspace();
    const { db, me } = useStore();
    const toast = useToast();
    const [days, setDays] = useState<"7" | "14" | "30">("7");
    const [tray, setTray] = useState("all");
    const since = Date.now() - Number(days) * 864e5;
    const scopeLabel = role === "operator" ? `own records (${me?.serialId})` : role === "evaluator" ? "permitted records (read-only)" : "all chambers";
    const batches = scopeBatches(db, me).filter((b) => new Date(b.startAt).getTime() >= since || (b.harvest && new Date(b.harvest.at).getTime() >= since) || !["closed", "cancelled"].includes(b.stage)).filter((b) => tray === "all" || String(b.tray) === tray);
    const chId = role === "operator" ? chamberFor(db, me?.id)?.id : LIVE_CHAMBER;
    const water = dailyWater(db, chId, Number(days));
    const harvested = batches.filter((b) => b.harvest);
    const kg = harvested.reduce((a, b) => a + (b.harvest?.marketableKg ?? 0), 0);
    const wl = harvested.reduce((a, b) => a + batchWater(db, b.id), 0);
    const evals = db.evaluations.filter((e) => e.status === "completed" && (role === "admin" || (role === "operator" ? e.operatorId === me?.id : e.evaluatorId === me?.id)));
    const alerts = db.alerts.filter((a) => role !== "operator" || a.chamberId === chId).filter((a) => new Date(a.lastAt).getTime() >= since);
    const maint = db.maintenance.filter((m) => role === "admin" || m.chamberId === chId);
    const gaps = water.series.filter((d) => d.cycles === 0).length;
    const period = `last ${days} days`;
    type ReportDef = {
        id: string;
        icon: LucideIcon;
        tone: Tone;
        title: string;
        desc: string;
        rows: number;
        perm: boolean;
        run: () => void;
    };
    const allReports: ReportDef[] = [
        { id: "batches", icon: Layers, tone: "green", title: "Batches & harvests", desc: "Seeds used, good and thrown-out sprouts, water used and water per kg for each batch.", rows: batches.length, perm: true, run: () => downloadFile(`batch-summary-${days}d.csv`, toCSV([["Batch", "Grower", "Tray", "Stage", "Seed kg", "Marketable kg", "Rejected kg", "Rinse water L", "Water intensity L/kg"], ...batches.map((b) => { const w = batchWater(db, b.id); return [b.id, userById(db, b.operatorId)?.org ?? "", b.tray, STAGE_META[batchProgress(b, profileById(db, b.profileId)).stage].label, b.seedKg, b.harvest?.marketableKg ?? "Not harvested", b.harvest?.rejectedKg ?? "", w, b.harvest && b.harvest.marketableKg > 0 ? (w / b.harvest.marketableKg).toFixed(2) : "Not available until harvest"]; })], META(scopeLabel, period))) },
        { id: "water", icon: Droplets, tone: "blue", title: "Water use", desc: "Litres used each day and how many waterings ran. Days with no records show as zero.", rows: water.series.length, perm: true, run: () => downloadFile(`water-${days}d.csv`, toCSV([["Date", "Completed cycles", "Delivered L"], ...water.series.map((d) => [d.key, d.cycles, d.liters])], [...META(scopeLabel, period), `Chamber ${chId} · rinsing water only`])) },
        { id: "alerts", icon: Bell, tone: "amber", title: "Alerts", desc: "What happened, who handled it and how it was fixed.", rows: alerts.length, perm: true, run: () => downloadFile(`alerts-${days}d.csv`, toCSV([["Alert", "Chamber", "Severity", "Title", "Reading", "Threshold", "State", "Acknowledged by", "Resolution"], ...alerts.map((a) => [a.id, a.chamberId, a.severity, a.title, a.reading, a.threshold, a.state, a.ackBy ?? "", a.resolution ?? ""])], META(scopeLabel, period))) },
        { id: "evals", icon: ClipboardCheck, tone: "blue", title: "Quality checks", desc: "Finished ratings with the score for each quality.", rows: evals.length, perm: true, run: () => downloadFile("evaluations.csv", toCSV([["Evaluation", "Batch", "Grower", "Rating", "Completed", "Observations"], ...evals.map((e) => [e.id, e.batchId, userById(db, e.operatorId)?.org ?? "", e.rating ?? "", e.completedAt ?? "", e.observations ?? ""])], META(scopeLabel, "all time"))) },
        { id: "maint", icon: Wrench, tone: "violet", title: "Repairs", desc: "Repair requests and fixes, with how urgent they were.", rows: maint.length, perm: role !== "evaluator", run: () => downloadFile("maintenance.csv", toCSV([["Record", "Kind", "Component", "Issue", "Priority", "Status", "By", "At"], ...maint.map((m) => [m.id, m.kind, db.components.find((c) => c.id === m.componentId)?.name ?? m.componentId, m.issue, m.priority, m.status, m.by, m.at])], META(scopeLabel, "all time"))) },
    ];
    const reports = allReports.filter((r) => r.perm);
    return (<div className="space-y-6">
      {!embedded ? (
        <PageHeader title="Reports" guide={guide} description={`Simple summaries you can download as spreadsheets. Showing ${role === "operator" ? "your own records" : role === "evaluator" ? "records you're allowed to see" : "every chamber"} — recorded workspace data.`} actions={<><Segmented value={days} onChange={setDays} items={[{ id: "7", label: "7 days" }, { id: "14", label: "14 days" }, { id: "30", label: "30 days" }]}/><Select aria-label="Tray" value={tray} onChange={(e) => setTray(e.target.value)} className="h-9 w-32 rounded-full text-xs"><option value="all">All trays</option><option value="1">Tray 1</option><option value="2">Tray 2</option><option value="3">Tray 3</option></Select></>}/>
      ) : (
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Segmented value={days} onChange={setDays} items={[{ id: "7", label: "7 days" }, { id: "14", label: "14 days" }, { id: "30", label: "30 days" }]}/>
          <Select aria-label="Tray" value={tray} onChange={(e) => setTray(e.target.value)} className="h-9 w-32 rounded-full text-xs"><option value="all">All trays</option><option value="1">Tray 1</option><option value="2">Tray 2</option><option value="3">Tray 3</option></Select>
        </div>
      )}
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 xl:grid-cols-4">
        <Metric label="Batches" value={batches.length} icon={Layers} hint={`In the ${period}`}/>
        <Metric label="Good sprouts" value={kg.toFixed(1)} unit="kg" icon={Scale} hint={`${harvested.length} harvest${harvested.length === 1 ? "" : "s"}`}/>
        <Metric label="Water used" value={water.total.toFixed(1)} unit="L" icon={Droplets} tone="blue" hint={gaps ? `${gaps} day${gaps === 1 ? "" : "s"} with no waterings` : "Every day recorded"}/>
        <Metric label="Water per kg" value={kg > 0 ? (wl / kg).toFixed(2) : "—"} unit={kg > 0 ? "L" : undefined} icon={FileBarChart} tone="cyan" hint={kg > 0 ? "Lower is more efficient" : "Shows after a harvest"} info="Rinse water used by harvested batches divided by the kilos of good sprouts."/>
      </div>
      <section>
        <SectionTitle title="Trends" description={role === "operator" ? "Yield and thrown-out share per harvest, your rating and store views" : role === "evaluator" ? "Your average scores, checks per week and time to rate" : "Active growers, evaluation turnaround and buyer traffic"}/>
        {role === "operator" && me ? <GrowerTrendStrip operatorId={me.id} onOpen={(p) => go(p)}/> : role === "evaluator" && me ? <EvaluatorTrendStrip evaluatorId={me.id} onOpen={() => go("evaluations")}/> : <PlatformTrendStrip onOpen={(p) => go(p)}/>}
      </section>
      <div className="grid gap-5 xl:grid-cols-[1.3fr_1fr]">
        <Card><CardHeader icon={Droplets} tone="blue" title="Water used per day" description={`${db.chambers.find((c) => c.id === chId)?.name ?? chId} · ${period}`}/><WaterChart data={water.series} height={240}/></Card>
        <Card>
          <CardHeader icon={Download} title="Download a report" description="Opens in Excel, Google Sheets or any spreadsheet app"/>
          <ul className="space-y-2">{reports.map((r) => <li key={r.id} className="flex items-center gap-3 rounded-2xl border border-line p-3"><ToneIcon icon={r.icon} tone={r.tone} size="sm"/><span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-forest-900">{r.title}</span><span className="block text-xs text-stone-500">{r.desc}</span></span><Button size="xs" variant="outline" icon={Download} disabled={!r.rows} onClick={() => { r.run(); toast({ title: `${r.title} downloaded`, description: `${r.rows} rows · recorded data.` }); }}>{r.rows}</Button></li>)}</ul>
        </Card>
      </div>
      <Disclosure title={`Batch summary table (${batches.length})`}>
        {batches.length ? <Table head={["Batch", "Grower", "Tray", "Stage", "Seeds", "Good", "Thrown out", "Water", "Water per kg"]} minWidth={880}>{batches.map((b) => { const w = batchWater(db, b.id); return <tr key={b.id}><td className="px-4 py-2.5 font-semibold text-forest-900">{b.id}</td><td className="px-4 py-2.5">{userById(db, b.operatorId)?.org}</td><td className="px-4 py-2.5">{b.tray}</td><td className="px-4 py-2.5">{STAGE_META[batchProgress(b, profileById(db, b.profileId)).stage].label}</td><td className="px-4 py-2.5">{b.seedKg ?? "—"} kg</td><td className="px-4 py-2.5">{b.harvest ? `${b.harvest.marketableKg} kg` : "—"}</td><td className="px-4 py-2.5">{b.harvest ? `${b.harvest.rejectedKg} kg` : "—"}</td><td className="px-4 py-2.5">{w.toFixed(2)} L</td><td className="px-4 py-2.5">{b.harvest && b.harvest.marketableKg > 0 ? `${(w / b.harvest.marketableKg).toFixed(2)} L` : <span className="text-stone-500">—</span>}</td></tr>; })}</Table> : <EmptyState compact title="No batches in this period"/>}
      </Disclosure>
    </div>);
}
/* ---------------- Test checklist / acceptance evidence ---------------- */
const CRITERIA = [
    { c: "Waters the trays in order", plain: "Tray 1, then 2, then 3 get watered on schedule.", m: "Timed run + valve-response log", r: "All active trays actuate in order", ref: "Scheduled rinse completed · Tray 1, Tray 2" },
    { c: "Checks each tray drains", plain: "The next tray waits until the last one drains.", m: "Drainage sensor / interlock log", r: "Next tray waits for verification", ref: "Drainage not verified on Tray 2 within 90 s" },
    { c: "Stops when clean water is low", plain: "Watering pauses by itself below the safe level.", m: "Drain-down test to threshold", r: "Rinsing blocked below 15%", ref: "Manual rinse blocked · low fresh-water interlock" },
    { c: "Counts water for each tray", plain: "Every tray's share of water is recorded.", m: "Flow sensor under valve sequencing", r: "Documented assumptions; gaps disclosed", ref: "Irrigation events with per-tray volume" },
    { c: "Keeps records when offline", plain: "Nothing is lost if the internet drops.", m: "Disconnect + reconnect queue check", r: "Queue recovers; no command replay", ref: "Reconnected · queued records synchronised" },
    { c: "Each role only sees its pages", plain: "Nobody can open pages outside their role.", m: "Direct route and action attempts per role", r: "Unauthorized pages and actions denied", ref: "Access-restricted screen" },
];
export function EvidencePage({ embedded = false }: { embedded?: boolean }) {
    const { role, guide } = useWorkspace();
    const toast = useToast();
    return (<div className="space-y-6">
      {!embedded ? (
        <PageHeader title={role === "evaluator" ? "Test checklist" : "Acceptance evidence"} guide={guide} description="Use this checklist during chamber tests. Review recorded results separately." actions={<Button variant="outline" icon={Download} onClick={() => { downloadFile("acceptance-evidence.csv", toCSV([["Criterion", "Planned method", "Acceptance rule", "Execution date", "Result"], ...CRITERIA.map((x) => [x.c, x.m, x.r, "", "Not yet tested"])], META("acceptance register", "n/a"))); toast({ title: "Checklist downloaded" }); }}>Download checklist</Button>}/>
      ) : (
        <div className="flex justify-end">
          <Button variant="outline" size="sm" icon={Download} onClick={() => { downloadFile("acceptance-evidence.csv", toCSV([["Criterion", "Planned method", "Acceptance rule", "Execution date", "Result"], ...CRITERIA.map((x) => [x.c, x.m, x.r, "", "Not yet tested"])], META("acceptance register", "n/a"))); toast({ title: "Checklist downloaded" }); }}>Download checklist</Button>
        </div>
      )}
      <Callout tone="blue" icon={Info} title="View only">The project's test team adds results after real trials, with dates and evidence.</Callout>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {CRITERIA.map((x, i) => (<Card key={x.c}>
            <div className="flex items-start justify-between gap-2"><ToneIcon icon={FlaskConical} tone="amber" size="sm"/><Badge tone="amber" dot>Not tested yet</Badge></div>
            <p className="mt-3 text-[11px] font-bold text-stone-500">TEST {i + 1}</p>
            <p className="text-base font-bold text-forest-900">{x.c}</p>
            <p className="mt-1 text-sm text-stone-600">{x.plain}</p>
            <div className="mt-4 space-y-1.5 border-t border-line pt-3 text-xs text-stone-500"><p><b className="font-semibold text-forest-900">How:</b> {x.m}</p><p><b className="font-semibold text-forest-900">Pass when:</b> {x.r}</p></div>
          </Card>))}
      </div>
    </div>);
}
/* ---------------- Activity history ---------------- */
type LogType = "all" | "watering" | "batches" | "alerts" | "repairs" | "connection";
const typeOf = (l: LogEvent): Exclude<LogType, "all"> => {
    const a = l.action.toLowerCase();
    if (/rinse|drainage|refill|wastewater|fresh-water/.test(a))
        return "watering";
    if (/alert|acknowledged|resolved|valve|sensor|fault/.test(a) && !/maintenance/.test(a))
        return "alerts";
    if (/maintenance|repair/.test(a))
        return "repairs";
    if (/connection|reconnected|gateway|synchron|paired/.test(a))
        return "connection";
    return "batches";
};
const TYPE_META: Record<Exclude<LogType, "all">, {
    icon: LucideIcon;
    tone: Tone;
    label: string;
}> = { watering: { icon: Droplets, tone: "blue", label: "Watering" }, batches: { icon: Sprout, tone: "green", label: "Batches" }, alerts: { icon: Bell, tone: "amber", label: "Alerts" }, repairs: { icon: Wrench, tone: "violet", label: "Repairs" }, connection: { icon: Wifi, tone: "gray", label: "Connection" } };
/** Rewrites technical log lines into everyday words for growers. */
export const plainLog = (s: string) => s
    .replace(/Scheduled rinse completed/i, "Scheduled watering done").replace(/Manual rinse completed/i, "Extra watering done").replace(/drainage verified/i, "all trays drained")
    .replace(/Manual rinse blocked/i, "Extra watering blocked").replace(/low fresh-water interlock/i, "clean water too low").replace(/Low fresh-water interlock/i, "Clean water too low")
    .replace(/Rinse blocked/i, "Watering blocked").replace(/Wastewater interlock/i, "Used-water tank too full").replace(/Drainage not verified/i, "Tray didn't drain")
    .replace(/Gateway lost connection · buffering records locally \(SD card\)/i, "Internet lost — saving readings on the machine").replace(/queued records? synchronised/i, "saved readings sent")
    .replace(/Recorded fresh-water refill/i, "Refilled clean water").replace(/Recorded wastewater emptied/i, "Emptied used water").replace(/Acknowledged/i, "Said “I'm on it” for").replace(/^Resolved/i, "Fixed")
    .replace(/Recorded sanitation for/i, "Cleaned").replace(/closed (B-\d+)/i, "finished $1").replace(/Recorded harvest/i, "Harvested").replace(/marketable/i, "good").replace(/rejected/i, "thrown out")
    .replace(/· profile v/i, "· recipe v").replace(/Maintenance requested/i, "Repair requested").replace(/Maintenance recorded/i, "Fix recorded");
export function LogsPage() {
    const { guide } = useWorkspace();
    const { db, me } = useStore();
    const toast = useToast();
    const chId = chamberFor(db, me?.id)?.id;
    const logs = db.logs.filter((l) => l.kind === "operational" && (l.chamberId === chId || l.actor === me?.name));
    const [type, setType] = useState<LogType>("all");
    const [q, setQ] = useState("");
    const [limit, setLimit] = useState(25);
    const list = logs.filter((l) => type === "all" || typeOf(l) === type).filter((l) => `${l.actor} ${plainLog(l.action)} ${l.target ?? ""}`.toLowerCase().includes(q.toLowerCase()));
    const groups = list.slice(0, limit).reduce<Record<string, LogEvent[]>>((a, l) => { const d = new Date(l.at).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: "Asia/Manila" }); (a[d] ||= []).push(l); return a; }, {});
    const count = (t: LogType) => logs.filter((l) => t === "all" || typeOf(l) === t).length;
    return (<div className="space-y-6">
      <PageHeader title="Activity history" guide={guide} description="Everything that happened in your chamber, newest first. History is permanent — nobody can edit it." actions={<Button variant="outline" icon={Download} onClick={() => { downloadFile("activity-history.csv", toCSV([["Event", "Time", "Actor", "Role", "Action", "Target", "Outcome", "Chamber"], ...list.map((l) => [l.id, l.at, l.actor, l.role, l.action, l.target ?? "", l.outcome, l.chamberId ?? ""])], META("Operational logs", "all time"))); toast({ title: "History downloaded" }); }}>Download</Button>}/>
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <Chips value={type} onChange={(t) => { setType(t); setLimit(25); }} options={(["all", "watering", "batches", "alerts", "repairs", "connection"] as LogType[]).map((t) => ({ id: t, label: t === "all" ? "Everything" : TYPE_META[t].label, count: count(t) }))}/>
        <SearchInput value={q} onChange={setQ} placeholder="Search history" className="lg:w-64"/>
      </div>
      {list.length ? (<div className="space-y-6">
          {Object.entries(groups).map(([day, items]) => (<section key={day}>
              <p className="mb-2 text-xs font-bold uppercase tracking-wider text-stone-500">{day}</p>
              <ol className="relative space-y-2 border-l-2 border-line pl-5">
                {items.map((l) => {
                    const t = TYPE_META[typeOf(l)];
                    const bad = l.outcome === "blocked" || l.outcome === "failed";
                    return (<li key={l.id} className="relative">
                      <span className={cn("absolute -left-[27px] top-4 h-3 w-3 rounded-full ring-4 ring-canvas", bad ? "bg-red-500" : "bg-emerald-500")}/>
                      <div className="flex items-start gap-3 rounded-2xl border border-line bg-white p-3">
                        <ToneIcon icon={bad ? Ban : t.icon} tone={bad ? "red" : t.tone} size="sm"/>
                        <div className="min-w-0 flex-1"><p className="text-sm font-semibold text-forest-900">{plainLog(l.action)}</p><p className="text-xs text-stone-500">{fmtTime(l.at)} · {l.role === "Controller" ? "The machine" : l.role === "Gateway" ? "The hub" : l.actor}</p></div>
                        {bad && <Badge tone="red">{l.outcome === "blocked" ? "Blocked" : "Problem"}</Badge>}
                      </div>
                    </li>);
                })}
              </ol>
            </section>))}
          {list.length > limit && <Button variant="ghost" block onClick={() => setLimit((x) => x + 25)}>Show older ({list.length - limit})</Button>}
        </div>) : <Card><EmptyState icon={History} title="Nothing found" description="Try another filter."/></Card>}
    </div>);
}
/* ---------------- Admin audit trail ---------------- */
const AUDIT_ACTION_TEXT: Record<string, string> = {
    reviewApplication: "Reviewed an application",
    applyForRole: "Submitted an application",
    irrigation_actuator_control: "Updated watering control",
    insert: "Created a record",
    update: "Updated a record",
    delete: "Removed a record",
};
function formatAuditCell(raw: string) {
    const clean = (raw || "").trim();
    if (!clean) return "—";
    if (AUDIT_ACTION_TEXT[clean]) return AUDIT_ACTION_TEXT[clean];
    if (/^[a-z0-9_]+$/i.test(clean) && (clean.includes("_") || /[a-z][A-Z]/.test(clean))) {
        const words = clean.replace(/_/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
        return words.charAt(0).toUpperCase() + words.slice(1);
    }
    return clean;
}
function LogTable({ logs, title }: {
    logs: LogEvent[];
    title: string;
}) {
    const toast = useToast();
    const table = useUrlTableState({ defaultLimit: 25, paramPrefix: "log" });
    const [out, setOut] = useState<"all" | LogEvent["outcome"]>("all");
    const [density, setDensity] = usePersistedState<TableDensity>("sproutsync:table-density", "comfortable");
    const list = logs
        .filter((l) => out === "all" || l.outcome === out)
        .filter((l) =>
            matchesStructuredQuery(table.parsed, {
                text: `${l.actor} ${l.action} ${formatAuditCell(l.action)} ${l.target ?? ""} ${l.id} ${l.role}`,
                fields: { outcome: l.outcome, actor: l.actor, action: l.action, role: l.role },
                date: l.at,
            }),
        );
    const paged = list.slice((table.page - 1) * table.limit, table.page * table.limit);
    return (<Card className="overflow-hidden p-0">
      <DataToolbar
        q={table.q}
        onQChange={table.setQ}
        placeholder="Search events or type actor:, action:, outcome:blocked"
        syntaxHint="Try outcome:blocked, actor:aaron, or after:2026-12-01"
        onAddToken={table.addToken}
        onRemoveToken={table.removeToken}
        onClearAll={table.clearQuery}
        density={density}
        onDensityChange={setDensity}
        filterGroups={[
          { key: "outcome", label: "Outcome", options: [{ value: "ok", label: "OK" }, { value: "blocked", label: "Blocked" }, { value: "failed", label: "Failed" }, { value: "info", label: "Info" }] },
        ]}
        left={<Chips value={out} onChange={(x) => { setOut(x); table.setPage(1); }} options={[{ id: "all", label: "All" }, { id: "ok", label: "OK" }, { id: "blocked", label: "Blocked" }, { id: "failed", label: "Failed" }, { id: "info", label: "Info" }]}/>}
        right={<Button variant="outline" size="sm" icon={Download} className="h-10" onClick={() => { downloadFile(`${title.toLowerCase().replace(/\s+/g, "-")}.csv`, toCSV([["Event", "Time", "Actor", "Role", "Action", "Target", "Outcome", "Chamber"], ...list.map((l) => [l.id, l.at, l.actor, l.role, l.action, l.target ?? "", l.outcome, l.chamberId ?? ""])], META(title, "all time"))); toast({ title: `${title} exported (${list.length} rows)` }); }}>CSV</Button>}
      />
      {paged.length ? <>
        <Table head={["Time", "Actor", "Action", "Target", "Outcome"]} minWidth={820} dense={density === "compact"} stickyHeader>
          {paged.map((l) => <tr key={l.id} className="hover:bg-canvas/60"><td className="whitespace-nowrap px-4 py-2.5">{fmtDateTime(l.at)}</td><td className="px-4 py-2.5"><span className="font-semibold text-forest-900">{l.actor}</span>{l.role && <span className="block text-[10px] text-stone-500">{l.role}</span>}</td><td className="px-4 py-2.5">{formatAuditCell(l.action)}</td><td className="px-4 py-2.5 font-mono text-[11px]">{l.target ?? "—"}</td><td className="px-4 py-2.5"><Badge tone={l.outcome === "ok" ? "green" : l.outcome === "blocked" ? "red" : l.outcome === "failed" ? "amber" : "blue"}>{l.outcome}</Badge></td></tr>)}
        </Table>
        <TablePaginationBar page={table.page} limit={table.limit} total={list.length} onPageChange={table.setPage} onLimitChange={table.setLimit} pageSizes={[10, 25, 50, 100]} noun="events"/>
      </> : <EmptyState compact icon={ScrollText} title="No matching events"/>}
    </Card>);
}
export function AuditPage({ embedded = false }: { embedded?: boolean }) {
    const { guide, go } = useWorkspace();
    const { db } = useStore();
    const [tab, setTab] = useState<"audit" | "operational">("audit");
    const openTickets = db.tickets.filter((t) => t.status === "open").length;
    return (<div className="space-y-6">
      {!embedded && <PageHeader title="Audit trail" guide={guide} description="Administrative actions and operational events from every chamber — kept separate and never editable. Support requests and appeals are answered in the Support inbox." actions={<Button variant="outline" icon={LifeBuoy} onClick={() => go("support")}>Support inbox{openTickets ? ` (${openTickets})` : ""}</Button>}/>}
      <Tabs value={tab} onChange={setTab} items={[{ id: "audit", label: "Admin actions", count: db.logs.filter((l) => l.kind === "audit").length, icon: History }, { id: "operational", label: "Chamber events", count: db.logs.filter((l) => l.kind === "operational").length, icon: ScrollText }]}/>
      {tab === "audit" && <LogTable logs={db.logs.filter((l) => l.kind === "audit")} title="Administrative audit"/>}
      {tab === "operational" && <LogTable logs={db.logs.filter((l) => l.kind === "operational")} title="Operational logs"/>}
    </div>);
}
