import { Fragment, useState, type ReactNode } from "react";
import { ArrowRight, BadgeCheck, Bell, Boxes, Check, ChevronRight, ClipboardCheck, Cpu, Database, Droplets, GitBranch, Layers, Lightbulb, Minus, Network, Palette, Rocket, ShieldCheck, Smartphone, Sprout, Store, Target, Users, Workflow, type LucideIcon, } from "lucide-react";
import { PERMISSION_MATRIX, ROLE_LABEL, can, type Role } from "../lib/core";
import { navigate } from "../lib/hooks";
import { Avatar, Badge, Button, CHAMBER_IMG, Callout, Card, CardHeader, Checkbox, EmptyState, Field, Input, Metric, OtpInput, PasswordInput, Pipeline, Progress, Segmented, Select, Skeleton, SproutRating, StatusDot, Switch, Table, Tabs, ToneIcon, cn, type Tone, } from "../components/kit";
import { WaterChart } from "../components/charts";
import { PublicLayout } from "./PublicChrome";
import { Ecosystem } from "./Ecosystem";
import { AccountFlowchart, ArchitectureDiagram, BatchFlowchart, DFDContext, DFDLevel1, ERDiagram, RELATIONSHIPS } from "./Diagrams";
import chamberViews from "../../assets/prototype/chamber-views.png";
type Tab = "overview" | "architecture" | "erd" | "dfd" | "flowcharts" | "flows" | "mvp" | "design";
const TABS: {
    id: Tab;
    label: string;
    icon: LucideIcon;
}[] = [
    { id: "overview", label: "Concept", icon: Lightbulb },
    { id: "flows", label: "Roles & flows", icon: Users },
    { id: "architecture", label: "Architecture", icon: Network },
    { id: "erd", label: "Data model", icon: Database },
    { id: "dfd", label: "Data flow", icon: GitBranch },
    { id: "flowcharts", label: "Flowcharts", icon: Workflow },
    { id: "mvp", label: "MVP & outputs", icon: Rocket },
    { id: "design", label: "Design system", icon: Palette },
];
function Section({ title, text, children, eyebrow }: {
    title: string;
    text?: ReactNode;
    children: ReactNode;
    eyebrow?: string;
}) {
    return (<section className="space-y-5">
      <div>
        {eyebrow && <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-emerald-700">{eyebrow}</p>}
        <h2 className="mt-1 font-display text-[26px] font-semibold leading-tight text-forest-900">{title}</h2>
        {text && <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-stone-600">{text}</p>}
      </div>
      {children}
    </section>);
}
export function BlueprintPage() {
    const [tab, setTab] = useState<Tab>("overview");
    const pick = (t: Tab) => { setTab(t); window.scrollTo({ top: 0, behavior: "smooth" }); };
    return (<PublicLayout>
      <section className="relative overflow-hidden bg-forest-900 text-white ss-grain">
        <div aria-hidden="true" className="pointer-events-none absolute -left-24 top-10 h-80 w-80 rounded-full bg-emerald-500/20 blur-3xl"/>
        <div className="relative mx-auto grid max-w-7xl gap-8 px-4 pt-14 sm:px-6 lg:grid-cols-[1.25fr_1fr] lg:items-end">
          <div className="pb-12">
            <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-sprout-300 ring-1 ring-white/10"><Layers className="h-3.5 w-3.5"/>System design · proof of concept</p>
            <h1 className="mt-4 font-display text-[40px] font-semibold leading-[1.04] tracking-tight sm:text-[52px]">How SproutSync works, <em className="font-medium text-sprout-300">end to end</em></h1>
            <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-forest-100">The thinking behind this prototype — scope, hardware, data, process logic and roles — and an honest view of what's built and what still needs real-world testing.</p>
            <div className="mt-6 flex flex-wrap gap-2">
              {["3 trays · 1 batch each", "25 L clean + 25 L used water", "ESP32 + Raspberry Pi", "Growers · evaluators · buyers · admin"].map((x) => <span key={x} className="rounded-full bg-white/[0.07] px-3 py-1.5 text-xs font-medium text-forest-50 ring-1 ring-white/10">{x}</span>)}
            </div>
          </div>
          <div className="relative hidden self-end lg:block">
            <div aria-hidden="true" className="absolute inset-x-10 bottom-0 h-24 rounded-[50%] bg-black/30 blur-2xl"/>
            <img src={CHAMBER_IMG} alt="Concept render of the SproutSync chamber" className="relative mx-auto max-h-[380px] object-contain"/>
          </div>
        </div>
      </section>
      <div className="sticky top-16 z-30 border-b border-line bg-canvas/90 backdrop-blur">
        <div className="mx-auto max-w-7xl px-4 py-3 sm:px-6"><Tabs value={tab} onChange={pick} items={TABS}/></div>
      </div>
      <div className="mx-auto max-w-7xl space-y-14 px-4 py-12 sm:px-6">
        {tab === "overview" && <Overview go={pick}/>}
        {tab === "flows" && <FlowsAndRoles />}
        {tab === "architecture" && <Architecture />}
        {tab === "erd" && (<Section eyebrow="Data model" title="Entity relationship diagram" text="One shared model for web, mobile and every role. PK = primary key, FK = foreign key. Every measurement carries its unit, source and quality; every action carries who did it and when.">
            <ERDiagram />
            <Card className="overflow-hidden p-0"><Table head={["Entity", "Related entity", "Cardinality", "Rule"]} minWidth={680}>{RELATIONSHIPS.map((r) => <tr key={r[0] + r[1]}><td className="px-4 py-2.5 font-mono font-semibold text-forest-900">{r[0]}</td><td className="px-4 py-2.5 font-mono">{r[1]}</td><td className="px-4 py-2.5"><Badge tone="green">{r[2]}</Badge></td><td className="px-4 py-2.5">{r[3]}</td></tr>)}</Table></Card>
          </Section>)}
        {tab === "dfd" && (<>
            <Section eyebrow="Data flow · level 0" title="Context diagram" text="SproutSync as a single process, and the people and devices that exchange data with it."><DFDContext /></Section>
            <Section eyebrow="Data flow · level 1" title="Processes and data stores" text="Rectangles are external entities, rounded boxes are processes and open boxes are data stores. Green arrows read or write stores; vertical arrows pass data between processes."><DFDLevel1 /></Section>
          </>)}
        {tab === "flowcharts" && (<div className="grid gap-10 xl:grid-cols-2">
            <Section eyebrow="Process logic" title="Batch production & watering" text="Decision points mirror the controller's safety stops and the grower's manual steps."><BatchFlowchart /></Section>
            <Section eyebrow="Process logic" title="Sign-up & approval" text="Signing up never grants access by itself — an administrator checks every grower and evaluator."><AccountFlowchart /></Section>
          </div>)}
        {tab === "mvp" && <Mvp />}
        {tab === "design" && <DesignSystem />}
      </div>
    </PublicLayout>);
}
/* ---------------- Concept ---------------- */
function Overview({ go }: {
    go: (t: Tab) => void;
}) {
    return (<>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <ToneIcon icon={Target} tone="amber" size="lg"/>
          <h3 className="mt-4 text-lg font-bold text-forest-900">The problem</h3>
          <p className="mt-1.5 text-sm leading-relaxed text-stone-600">Mung bean sprouts need rinsing every few hours for several days. By hand, rinses get missed, water use goes unrecorded, and buyers struggle to find consistent local growers.</p>
        </Card>
        <Card>
          <ToneIcon icon={Sprout} size="lg"/>
          <h3 className="mt-4 text-lg font-bold text-forest-900">The idea</h3>
          <p className="mt-1.5 text-sm leading-relaxed text-stone-600">A three-tray chamber that waters each tray in turn and checks it drains, a small local computer that keeps records, and web and mobile apps that connect growers, evaluators, an administrator and public buyers.</p>
        </Card>
        <Card className="bg-forest-900 text-white">
          <span className="grid h-12 w-12 place-items-center rounded-2xl bg-white/10 text-sprout-300"><BadgeCheck className="h-[22px] w-[22px]"/></span>
          <h3 className="mt-4 text-lg font-bold">What this prototype shows</h3>
          <ul className="mt-2 space-y-1.5 text-sm text-forest-100">{["Sign-up → approval → batches → quality check → public store", "Role-based access from one permission map", "Joined-up tray, batch, water and rating records", "Honest live, delayed, offline and missing-data states", "One design language across web and mobile"].map((x) => <li key={x} className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-sprout-300"/>{x}</li>)}</ul>
        </Card>
      </div>
      <Section eyebrow="Scope" title="What's automatic, what's manual, what's out" text="A clear line between what the chamber is designed to do by itself, what the grower still does, and what SproutSync doesn't try to do.">
        <div className="grid gap-4 md:grid-cols-3">
          <ScopeCard tone="green" title="Automatic (designed)" items={["Scheduled watering of Tray 1, 2 then 3", "Drain check before the next tray", "Safety stops for low clean water and full used water", "Sensor readings every 2.5 s, saved locally", "Catch-up sync after a connection drop"]}/>
          <ScopeCard tone="gray" title="Manual (grower)" items={["Soaking and loading seeds, entering the seed pack", "Refilling clean water, emptying used water", "Cleaning trays and ticking the checklist", "Inspecting and harvesting (good / thrown-out kg)", "Repairs and maintenance"]}/>
          <ScopeCard tone="red" title="Out of scope" items={["Heating or cooling (monitoring only)", "Food-safety or lab certification", "Online ordering, cart or payments", "Delivery tracking", "Guaranteed water savings or yield claims"]}/>
        </div>
      </Section>
      <div className="grid gap-5 lg:grid-cols-[1.2fr_1fr]">
        <Card className="overflow-hidden p-0">
          <div className="p-5 pb-4"><CardHeader className="mb-0" icon={Cpu} title="Key specifications (proposed)" description="Values come from the shared configuration — not hard-coded per screen."/></div>
          <Table head={["Item", "Specification"]} minWidth={420}>
            {[["Trays", "Exactly three: Tray 1, Tray 2, Tray 3 (one batch per tray)"], ["Water path", "25 L clean-water tank → spray nozzles → 25 L used-water tank · no recirculation"], ["Recipe", "Provisional: 4 growing days + 1 cleaning day · water every 4 h (v1.2)"], ["Controller", "ESP32 — sensing, schedule, valves and pump, safety stops"], ["Gateway", "Raspberry Pi — local records, dashboard, sync"], ["Sensors", "Air temperature & humidity, water temperature, light, tank levels, flow, tray weight, drainage"], ["Good ranges", "21–27 °C air · 80–90 %RH · 18–22 °C water (provisional)"]].map(([k, val]) => <tr key={k}><td className="px-4 py-2.5 font-semibold text-forest-900">{k}</td><td className="px-4 py-2.5">{val}</td></tr>)}
          </Table>
        </Card>
        <Card>
          <CardHeader icon={Boxes} title="Concept model views"/>
          <img src={chamberViews} alt="Multi-view drawings of the proposed SproutSync chamber" className="w-full rounded-2xl border border-line bg-canvas object-contain"/>
          <p className="mt-2 text-[11px] text-stone-500">Concept model — building and testing still to come. The drawing doesn't set final dimensions.</p>
        </Card>
      </div>
      <Section eyebrow="Open questions" title="Decisions still being researched" text="Tracked openly so the prototype never presents them as settled.">
        <div className="grid gap-2 sm:grid-cols-2">{["Final tested soaking, growing and cleaning times", "Real tray size, loading, yield and usable tank volume", "Which sensors measure water delivered and drainage", "Where the good ranges come from, and who approves them", "Local database setup and optional cloud service", "Production sign-in, sync, backup and notification services", "Physical trial results and an updated cost model", "Exact wording of some role limits in the thesis table"].map((x) => <div key={x} className="flex items-start gap-2.5 rounded-2xl bg-amber-50/70 px-3.5 py-3 text-xs leading-relaxed text-amber-900 ring-1 ring-inset ring-amber-200"><Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0"/>{x}</div>)}</div>
      </Section>
      <div className="flex flex-col items-start justify-between gap-4 rounded-[28px] bg-white p-6 ring-1 ring-line sm:flex-row sm:items-center">
        <div><p className="font-display text-xl font-semibold text-forest-900">Next: see how the roles connect</p><p className="mt-1 text-sm text-stone-500">Follow work from the chamber to the grower, the evaluator, buyers and the administrator.</p></div>
        <Button iconRight={ArrowRight} onClick={() => go("flows")}>Roles & flows</Button>
      </div>
    </>);
}
function ScopeCard({ tone, title, items }: {
    tone: "green" | "gray" | "red";
    title: string;
    items: string[];
}) {
    const c = { green: "bg-emerald-50/70 ring-emerald-200", gray: "bg-white ring-line", red: "bg-red-50/50 ring-red-200" }[tone];
    return (<div className={cn("rounded-[22px] p-5 ring-1 ring-inset", c)}>
      <p className="text-sm font-bold text-forest-900">{title}</p>
      <ul className="mt-3 space-y-2 text-sm text-stone-600">{items.map((i) => <li key={i} className="flex gap-2">{tone === "red" ? <Minus className="mt-0.5 h-4 w-4 shrink-0 text-red-500"/> : <Check className={cn("mt-0.5 h-4 w-4 shrink-0", tone === "green" ? "text-emerald-600" : "text-stone-500")}/>}{i}</li>)}</ul>
    </div>);
}
/* ---------------- Architecture ---------------- */
function Architecture() {
    return (<>
      <Section eyebrow="Architecture" title="How the parts connect" text="Sensing and control stay inside the chamber's own network. Cloud services are optional — where they'll run is still being decided.">
        <ArchitectureDiagram />
      </Section>
      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="overflow-hidden p-0">
          <div className="p-5 pb-4"><CardHeader className="mb-0" icon={Network} title="When something goes offline" description="Design intent, still to be proven on real hardware."/></div>
          <Table head={["If…", "The chamber should…"]} minWidth={420}>
            {[["Internet drops, local network OK", "Keep watering and local services; queue records for sync"], ["Router or Wi-Fi drops", "Keep running approved routines; dashboards may be unavailable"], ["Raspberry Pi stops", "Keep watering; record-keeping pauses"], ["Power is lost", "Stop, unless backup power is fitted"], ["An old manual command arrives late", "Never replay it after reconnecting"]].map(([a, b]) => <tr key={a}><td className="px-4 py-2.5 font-semibold text-forest-900">{a}</td><td className="px-4 py-2.5">{b}</td></tr>)}
          </Table>
        </Card>
        <Card className="overflow-hidden p-0">
          <div className="p-5 pb-4"><CardHeader className="mb-0" icon={Cpu} title="Interfaces" description="How each link talks."/></div>
          <Table head={["Link", "Protocol", "Data"]} minWidth={420}>
            {[["Sensors → ESP32", "I²C · 1-Wire · GPIO", "Raw readings"], ["ESP32 → pump & valves", "Relay / MOSFET", "On / off states"], ["ESP32 ↔ Raspberry Pi", "UART / MQTT (LAN)", "Readings, schedule, commands"], ["Pi ↔ Cloud API", "HTTPS (queued offline)", "Records & sync"], ["Web / mobile ↔ API", "HTTPS · WebSocket", "Role-scoped data"], ["API → people", "Email (codes, alerts)", "Simulated in demo"]].map(([a, b, c]) => <tr key={a}><td className="px-4 py-2.5 font-semibold text-forest-900">{a}</td><td className="px-4 py-2.5 font-mono text-[11px]">{b}</td><td className="px-4 py-2.5">{c}</td></tr>)}
          </Table>
        </Card>
      </div>
    </>);
}
/* ---------------- Roles & flows ---------------- */
const JOURNEYS: {
    role: string;
    icon: LucideIcon;
    tone: Tone;
    who: string;
    steps: string[];
}[] = [
    { role: "Grower", who: "Operator", icon: Sprout, tone: "green", steps: ["Sign up + confirm email", "Admin approves", "Sign in · pair chamber", "Start a batch on an empty tray", "Watch conditions & alerts", "Record the harvest", "Ask for a quality check", "Update the store page"] },
    { role: "Quality checker", who: "Evaluator", icon: ClipboardCheck, tone: "blue", steps: ["Sign up + credential", "Admin approves", "Open check requests", "Take a request", "Score 4 qualities 1–5", "Rating appears on the store"] },
    { role: "Buyer", who: "Public · no account", icon: Store, tone: "violet", steps: ["Website or app (guest)", "Search nearby growers", "Compare price, stock & rating", "Contact the grower directly", "Report a listing (optional)"] },
    { role: "Administrator", who: "Admin console", icon: ShieldCheck, tone: "amber", steps: ["Sign in at /admin", "Enter the 6-digit code", "Approve new people", "Manage accounts & roles", "Handle buyer reports", "Approve growing recipes", "Review the audit trail"] },
];
function FlowsAndRoles() {
    const roles: Role[] = ["operator", "evaluator", "admin"];
    const groups = Array.from(new Set(PERMISSION_MATRIX.map((p) => p.group)));
    return (<>
      <Section eyebrow="Roles" title="How the roles connect" text="Five parts, one loop: the chamber reports to its grower, the grower asks an evaluator for a rating, buyers see the rating on the grower's store, and the administrator keeps the whole network honest. Tap any part to follow its connections.">
        <Ecosystem initial="operator"/>
      </Section>
      <Section eyebrow="Journeys" title="Each role, step by step" text="The main path for each audience, from first contact to their core task.">
        <div className="space-y-3">
          {JOURNEYS.map((j) => (<Card key={j.role} className="p-4">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-center">
                <div className="flex w-48 shrink-0 items-center gap-3"><ToneIcon icon={j.icon} tone={j.tone}/><span><span className="block text-sm font-bold text-forest-900">{j.role}</span><span className="block text-[11px] text-stone-500">{j.who}</span></span></div>
                <ol className="flex flex-wrap items-center gap-1.5">
                  {j.steps.map((s, i) => (<li key={s} className="flex items-center gap-1.5">
                      <span className="rounded-full bg-canvas px-3 py-1.5 text-xs font-medium text-forest-800 ring-1 ring-line"><span className="mr-1.5 font-mono text-[10px] text-stone-500">{i + 1}</span>{s}</span>
                      {i < j.steps.length - 1 && <ChevronRight className="h-3.5 w-3.5 text-stone-300"/>}
                    </li>))}
                </ol>
              </div>
            </Card>))}
        </div>
      </Section>
      <Section eyebrow="Access" title="Permission map" text="One map controls the menus, the pages and every action button. A real deployment must also enforce it on the server.">
        <Card className="overflow-hidden p-0">
          <Table head={["What they can do", ...roles.map((r) => ROLE_LABEL[r])]} minWidth={720}>
            {groups.map((g) => (<Fragment key={g}>
                <tr className="bg-canvas/60"><td colSpan={roles.length + 1} className="px-4 py-2 text-[10px] font-bold uppercase tracking-[0.1em] text-stone-500">{g}</td></tr>
                {PERMISSION_MATRIX.filter((p) => p.group === g).map((p) => (<tr key={p.perm}>
                    <td className="px-4 py-2.5"><span className="block text-[13px] font-medium text-forest-900">{p.label}</span>{p.note && <span className="block text-[11px] text-stone-500">{p.note}</span>}</td>
                    {roles.map((r) => <td key={r} className="px-4 py-2.5">{can(r, p.perm) ? <span className="inline-grid h-6 w-6 place-items-center rounded-full bg-emerald-100 text-emerald-700" aria-label="Allowed"><Check className="h-3.5 w-3.5"/></span> : <span className="inline-grid h-6 w-6 place-items-center rounded-full bg-stone-100 text-stone-500" aria-label="Not allowed"><Minus className="h-3.5 w-3.5"/></span>}</td>)}
                  </tr>))}
              </Fragment>))}
          </Table>
        </Card>
        <div className="grid gap-3 md:grid-cols-3">
          <Callout tone="amber" title="Nobody overrides the safety stops">The controller enforces them. Administrators can adjust limits within a set range but can't run batches or force watering.</Callout>
          <Callout tone="blue" title="Evaluators rate, they don't edit">They submit their own ratings but can't change batch records, settings or test results.</Callout>
          <Callout tone="green" title="Buyers stay anonymous">Buyers browse without an account. Public sign-up can only request grower or evaluator access.</Callout>
        </div>
      </Section>
    </>);
}
/* ---------------- MVP & outputs ---------------- */
const STATUS = { ready: { label: "In prototype", tone: "green" as const }, hw: { label: "Needs hardware test", tone: "amber" as const }, sim: { label: "Simulated", tone: "blue" as const }, later: { label: "After MVP", tone: "gray" as const } };
const MVP: {
    module: string;
    icon: LucideIcon;
    items: [
        string,
        keyof typeof STATUS
    ][];
}[] = [
    { module: "Accounts & access", icon: ShieldCheck, items: [["Sign-up with emailed code", "ready"], ["Separate grower and evaluator approvals with ID issuing", "ready"], ["Role-based menus, pages and actions", "ready"], ["Admin 2-step sign-in, auto sign-out, lockout", "ready"], ["Support inbox and moderation appeals", "ready"], ["Production sign-in backend", "later"]] },
    { module: "Monitoring & control", icon: Cpu, items: [["Live readings with delayed / offline / missing states", "sim"], ["Scheduled tray-by-tray watering with drain checks", "hw"], ["Safety stops: low clean water, full used water, bad sensor", "hw"], ["Command states: requested → running → done", "sim"], ["Offline saving and catch-up sync", "sim"]] },
    { module: "Production records", icon: Boxes, items: [["Tray allocation & batch lifecycle", "ready"], ["Batch page: day 1–4 progress, notes, watering history", "ready"], ["Harvest and cleaning (UV-C) records", "ready"], ["Water per tray and per batch", "ready"], ["Alerts: read vs handling vs fixed", "ready"], ["Repair requests and records", "ready"]] },
    { module: "Quality & marketplace", icon: BadgeCheck, items: [["Quality-check requests: queued → claimed → rated", "ready"], ["Growers' evaluation history with discrepancy notes", "ready"], ["Public grower directory and shareable store links", "ready"], ["Buyer reports and moderation", "ready"], ["Verified-purchase customer reviews", "later"], ["Online ordering or payments", "later"]] },
    { module: "Records & platform", icon: Database, items: [["Spreadsheet exports labelled as sample data", "ready"], ["Activity history and audit trail", "ready"], ["Trend summaries for every role", "ready"], ["Versioned growing recipes", "ready"], ["Mobile app: buyers + growers/evaluators", "ready"], ["Push notifications and remote firmware updates", "later"]] },
];
function Mvp() {
    return (<>
      <Section eyebrow="Deliverables" title="Expected software outputs" text="The pieces that make up the complete product, and where each one stands in this proof of concept.">
        <Card className="overflow-hidden p-0">
          <Table head={["Output", "What it does", "Status"]} minWidth={680}>
            {([["ESP32 firmware", "Reads sensors, runs the watering schedule, switches pump and valves, safety stops, SD-card saving", "hw"], ["Raspberry Pi gateway", "Local API and database, dashboard host, sync queue, logs", "sim"], ["Web portal", "Public site, grower directory, admin console, grower and evaluator workspaces", "ready"], ["Mobile app", "Guest browsing for buyers; companion for growers and evaluators", "ready"], ["Database schema", "16 entities with keys, relationships and audit fields (see Data model)", "ready"], ["Email & code service", "Email confirmation, password reset, alerts", "sim"]] as [
        string,
        string,
        keyof typeof STATUS
    ][]).map(([o, r, s]) => <tr key={o}><td className="px-4 py-2.5 font-semibold text-forest-900">{o}</td><td className="px-4 py-2.5">{r}</td><td className="px-4 py-2.5"><Badge tone={STATUS[s].tone}>{STATUS[s].label}</Badge></td></tr>)}
          </Table>
        </Card>
      </Section>
      <Section eyebrow="MVP" title="Minimum viable product" text="What must work for the first release, grouped by module.">
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {MVP.map((m) => (<Card key={m.module}>
              <CardHeader icon={m.icon} title={m.module}/>
              <ul className="space-y-2.5">{m.items.map(([t, s]) => <li key={t} className="flex items-start justify-between gap-3 text-sm text-stone-700"><span>{t}</span><Badge tone={STATUS[s].tone} className="shrink-0">{STATUS[s].label}</Badge></li>)}</ul>
            </Card>))}
        </div>
      </Section>
      <Section eyebrow="Testing" title="Acceptance criteria" text="Results are recorded only from real tests. Sample readings never mark a test as passed.">
        <Card className="overflow-hidden p-0">
          <Table head={["Test", "How it's checked", "Pass rule", "Result"]} minWidth={760}>
            {[["Watering runs tray by tray", "Timed run + valve log", "All active trays water in order"], ["Drain checked before next tray", "Drainage sensor / safety log", "Next tray waits for the check"], ["Low clean water pauses watering", "Drain-down test to the limit", "Watering blocked below 15%"], ["Water can be traced to each tray", "Flow sensor with valve sequence", "Assumptions documented; gaps shown"], ["Records survive a disconnection", "Disconnect + reconnect check", "Queue recovers; no command replay"], ["Roles stay separate", "Direct page and action attempts", "Unauthorized actions refused"]].map(([a, b, c]) => <tr key={a}><td className="px-4 py-2.5 font-semibold text-forest-900">{a}</td><td className="px-4 py-2.5">{b}</td><td className="px-4 py-2.5">{c}</td><td className="px-4 py-2.5"><Badge tone="amber">Not yet tested</Badge></td></tr>)}
          </Table>
        </Card>
      </Section>
      <div className="flex flex-wrap gap-3"><Button iconRight={ArrowRight} onClick={() => navigate("/login")}>Try a workspace</Button><Button variant="outline" onClick={() => navigate("/app")} icon={Smartphone}>Preview the mobile app</Button></div>
    </>);
}
/* ---------------- Design system ---------------- */
const PALETTE: [
    string,
    string,
    string,
    boolean?
][] = [
    ["Forest", "#0E2A20", "Sidebar, dark panels, display text", true], ["Emerald", "#047857", "Primary buttons and links", true], ["Brand", "#10B981", "Highlights, focus ring, charts", true], ["Sprout", "#D4F27A", "Active states on dark surfaces"],
    ["Canvas", "#F3F5EF", "Page background"], ["Line", "#E3E8E0", "Dividers and inputs"], ["Ink", "#10241A", "Body text", true], ["Water", "#3B82F6", "Anything about water", true],
    ["Take a look", "#F59E0B", "Watch states — always with a word"], ["Act now", "#DC2626", "Critical and destructive", true], ["Evaluator", "#2563EB", "Evaluator accent", true], ["Buyer", "#7C3AED", "Public buyer accent", true],
];
function DesignSystem() {
    const [seg, setSeg] = useState<"day" | "week">("week");
    const [sw, setSw] = useState(true);
    const [cb, setCb] = useState(true);
    const [otp, setOtp] = useState("4829");
    return (<>
      <Section eyebrow="Fresh field" title="Color" text="A deep forest base with a fresh sprout-lime accent, warm sage surfaces and blue reserved for water. Status colors are always paired with a plain word or an icon — never color alone.">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
          {PALETTE.map(([n, hex, use, dark]) => (<div key={n} className="overflow-hidden rounded-[22px] border border-line bg-white">
              <div className="flex h-20 items-end p-2.5" style={{ background: hex }}><span className={cn("font-mono text-[10px] font-semibold", dark ? "text-white/80" : "text-forest-900/70")}>{hex}</span></div>
              <div className="p-3"><p className="text-xs font-bold text-forest-900">{n}</p><p className="mt-0.5 text-[11px] leading-snug text-stone-500">{use}</p></div>
            </div>))}
        </div>
      </Section>
      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader title="Typography" description="Fraunces for storytelling headings, Figtree for every interface label, JetBrains Mono for IDs."/>
          <div className="space-y-2.5">
            <p className="font-display text-[34px] font-semibold leading-tight text-forest-900">Fresh sprouts, <em className="font-medium text-emerald-700">grown right</em></p>
            <p className="text-2xl font-bold tracking-tight text-forest-900">Page title 28/700</p>
            <p className="text-[15px] font-bold text-forest-900">Card title 15/700</p>
            <p className="text-sm text-stone-600">Body 14/400 — short sentences in everyday words.</p>
            <p className="text-xs text-stone-500">Caption 12/400 — hints and timestamps.</p>
            <p className="font-mono text-sm text-forest-800">OP-2026-084 · CH-084 · 26.4 °C</p>
          </div>
        </Card>
        <Card>
          <CardHeader title="Buttons" description="Pill shapes, one primary action per area, 44 px touch targets, visible focus."/>
          <div className="flex flex-wrap gap-2"><Button>Primary</Button><Button variant="dark">Dark</Button><Button variant="accent">Accent</Button><Button variant="outline">Outline</Button><Button variant="soft">Soft</Button><Button variant="ghost">Ghost</Button><Button variant="danger">Danger</Button></div>
          <div className="mt-3 flex flex-wrap items-center gap-2"><Button size="sm" loading>Saving</Button><Button size="sm" disabled>Disabled</Button><Button size="xs" variant="outline">Extra small</Button><Button size="lg" iconRight={ArrowRight}>Large</Button></div>
        </Card>
        <Card>
          <CardHeader title="Status in plain words" info="Every status shows a word a grower would use, plus a color and dot. Technical values live in the details panel."/>
          <div className="flex flex-wrap gap-2"><Badge tone="green" dot>Good</Badge><Badge tone="amber" dot>Take a look</Badge><Badge tone="red" dot>Act now</Badge><Badge tone="gray" dot>No signal</Badge><Badge tone="blue">Evaluator</Badge><Badge tone="violet">Harvested</Badge><Badge tone="lime">You</Badge></div>
          <div className="mt-4 flex flex-wrap items-center gap-4 text-xs text-stone-600"><span className="flex items-center gap-1.5"><StatusDot pulse/> Live</span><span className="flex items-center gap-1.5"><StatusDot tone="amber"/> Delayed</span><span className="flex items-center gap-1.5"><StatusDot tone="gray"/> Offline</span><SproutRating value={4.7} count={3}/></div>
        </Card>
        <Card>
          <CardHeader title="Form controls" description="Labels tied to inputs, friendly inline errors, clear disabled states."/>
          <div className="grid gap-3 sm:grid-cols-2"><Field label="Default" htmlFor="ds-a"><Input id="ds-a" placeholder="Seed pack code"/></Field><Field label="Error" htmlFor="ds-b" error="Use between 0.5 and 3.0 kg."><Input id="ds-b" defaultValue="7" error="x"/></Field><Field label="Select" htmlFor="ds-c"><Select id="ds-c"><option>Tray 3</option></Select></Field><Field label="Password" htmlFor="ds-d"><PasswordInput id="ds-d" placeholder="Example password"/></Field></div>
          <div className="mt-4 space-y-3"><Switch checked={sw} onChange={setSw} label="Harvest reminders" description="Saves straight away"/><Checkbox checked={cb} onChange={setCb} label="Tray cleaned before use"/><Segmented value={seg} onChange={setSeg} items={[{ id: "day", label: "24 h" }, { id: "week", label: "7 days" }]}/></div>
        </Card>
        <Card>
          <CardHeader title="Feedback"/>
          <div className="space-y-2"><Callout tone="green" title="Saved">Your store page is updated for buyers.</Callout><Callout tone="amber" title="Take a look">Valve 2 is slower than usual.</Callout><Callout tone="red" title="Watering paused">Clean water is low (13%). Refill to continue.</Callout><Callout tone="blue" title="Good to know">Readings are simulated in this prototype.</Callout></div>
        </Card>
        <Card>
          <CardHeader title="Data & flow"/>
          <div className="grid gap-3 sm:grid-cols-2"><Metric label="Water today" value="2.14" unit="L" icon={Droplets} tone="blue" hint="6 waterings · simulated"/><Metric label="Alerts" value="2" icon={Bell} tone="amber" hint="1 needs a look"/></div>
          <Pipeline className="mt-3" steps={[{ label: "New", value: 3, icon: ClipboardCheck, tone: "amber" }, { label: "Checking", value: 1, icon: Users, tone: "blue" }, { label: "Rated", value: 12, icon: BadgeCheck }]}/>
          <Progress value={64} className="mt-4"/><div className="mt-4 flex items-center gap-3"><Avatar name="Juan Dela Cruz"/><Avatar name="Maria Clara Santos"/><Skeleton className="h-8 flex-1"/></div>
          <div className="mt-4"><OtpInput value={otp} onChange={setOtp} autoFocus={false}/></div>
        </Card>
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <Card><CardHeader title="Charts" description="Labelled units, tooltips and a table view for every chart."/><WaterChart data={[{ label: "Mon", liters: 4.1, cycles: 6 }, { label: "Tue", liters: 4.4, cycles: 6 }, { label: "Wed", liters: 4.0, cycles: 6 }, { label: "Thu", liters: 4.6, cycles: 6 }, { label: "Fri", liters: 4.3, cycles: 6 }, { label: "Sat", liters: 4.5, cycles: 6 }, { label: "Sun", liters: 4.2, cycles: 6 }]} height={200} caption="Sample week · 30.1 L total"/></Card>
        <Card><CardHeader title="Empty state"/><EmptyState icon={Boxes} title="Tray 3 is empty" description="Start a batch once the tray is clean." action={<Button size="sm">Start a batch</Button>}/></Card>
      </div>
      <Section eyebrow="Principles" title="UX principles applied">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{[["Plain words first", "Growers see 'Water left' and 'Take a look'; sensor names and thresholds wait in the details panel."], ["Show what's happening", "Connection pill, live/delayed badges, watering steps and last-update times."], ["Prevent mistakes", "Safety stops, tray checks and confirmation for anything that matters."], ["Details on demand", "Cards open drawers, (i) icons explain terms, and every page has a 'How this page works' guide."], ["Same everywhere", "One component kit and one color meaning on web and mobile."], ["Honest by default", "Simulated data, untested features and missing readings are always labelled."]].map(([t, d]) => <div key={t} className="rounded-[22px] border border-line bg-white p-4"><p className="text-sm font-bold text-forest-900">{t}</p><p className="mt-1 text-xs leading-relaxed text-stone-600">{d}</p></div>)}</div>
      </Section>
    </>);
}
